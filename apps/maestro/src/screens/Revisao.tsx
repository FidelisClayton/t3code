import { Dialog } from "@base-ui/react/dialog";
import { Menu } from "@base-ui/react/menu";
import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { VcsStatusResult } from "@t3tools/contracts/git";
import { useMemo, useState } from "react";

import { Segmented } from "~/components/orquestracao/Segmented";
import { Hint } from "~/components/revisao/Hint";
import { HunkReview } from "~/components/revisao/HunkReview";
import { parsePatch } from "~/lib/hunks";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { needsDefaultBranchConfirmation, runGitAction, type ThreadRef } from "~/state/commands";
import { defaultBranchConfirmCopy, gitDisabledReason, type GitActionName } from "~/state/gitCopy";
import {
  buildReviewActions,
  useCheckouts,
  useCheckpointDiff,
  useCheckpoints,
  useGitBusy,
  useGitStatus,
  useWorkingTreeDiff,
  type CheckoutGroup,
} from "~/state/review";

function WorkingTreeFiles(props: {
  environmentId: EnvironmentId;
  cwd: string;
  status: VcsStatusResult;
  target: ThreadRef | null;
  active: boolean;
}) {
  const { patch, error } = useWorkingTreeDiff(props.environmentId, props.cwd, true);
  const scope = `${props.environmentId}:${props.cwd}`;
  const statusFiles = props.status.workingTree.files;
  const files = useMemo(() => {
    if (patch === null) {
      return statusFiles.map((f) => ({ path: f.path, add: f.insertions, del: f.deletions }));
    }
    // The patch is the truth: git status counts nothing for untracked files and lists a new folder as one entry.
    const parsed = parsePatch(patch);
    const known = new Set(parsed.map((f) => f.path));
    const extra = statusFiles
      .filter((f) => !f.path.endsWith("/") && !known.has(f.path))
      .map((f) => ({ path: f.path, add: f.insertions, del: f.deletions }));
    return [...parsed.map(({ path, add, del }) => ({ path, add, del })), ...extra];
  }, [patch, statusFiles]);
  return (
    <HunkReview
      key={scope}
      scope={scope}
      files={files}
      patch={patch}
      error={error}
      target={props.target}
      active={props.active}
      checkout={{ environmentId: props.environmentId, cwd: props.cwd }}
    />
  );
}

/** One agent's changes: every turn's checkpoint, read as one diff from the start. */
function AgentFiles(props: { environmentId: EnvironmentId; agentId: ThreadId; active: boolean }) {
  const ref = { environmentId: props.environmentId, threadId: props.agentId };
  const summaries = useCheckpoints(ref);
  const last = summaries.filter((s) => s.status === "ready").at(-1);
  const { diff, error } = useCheckpointDiff(
    ref,
    last === undefined ? null : { from: 0, to: last.checkpointTurnCount },
  );
  const patch = diff?.diff ?? null;
  const scope = `${props.environmentId}:agent:${props.agentId}`;
  const files = useMemo(() => (patch === null ? [] : parsePatch(patch)), [patch]);
  if (last === undefined)
    return <p className="m-0 text-fg-3">Este agente ainda não alterou arquivos.</p>;
  if (error) return <p className="m-0 text-fg-3">{error}</p>;
  if (patch === null) return <p className="m-0 text-fg-3">Carregando…</p>;
  if (files.length === 0)
    return <p className="m-0 text-fg-3">Este agente ainda não alterou arquivos.</p>;
  return (
    <HunkReview
      key={scope}
      scope={scope}
      files={files}
      patch={patch}
      error={null}
      target={ref}
      active={props.active}
    />
  );
}

const COMMITS: ReadonlyArray<GitActionName> = ["commit", "commit_push", "commit_push_pr"];

function ActionBar(props: {
  environmentId: EnvironmentId;
  group: CheckoutGroup;
  status: VcsStatusResult;
  /** The diff shows one agent, but the git actions still act on the whole checkout. */
  perAgent: boolean;
}) {
  const { environmentId, group, status, perAgent } = props;
  const scope = { environmentId, cwd: group.cwd };
  const busy = useGitBusy(scope);
  const blocked = busy || group.anyAgentRunning;
  const actions = buildReviewActions({ status, busy, agentRunning: group.anyAgentRunning });
  const [message, setMessage] = useState("");
  const [confirm, setConfirm] = useState<GitActionName | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const run = async (action: GitActionName, confirmed = false) => {
    if (blocked) {
      // The confirm dialog can outlive the moment the buttons were enabled.
      setConfirm(null);
      setFeedback({
        ok: false,
        text: gitDisabledReason("quick", {
          status,
          busy,
          agentRunning: group.anyAgentRunning,
          hasOriginRemote: status.hasPrimaryRemote,
        }),
      });
      return;
    }
    if (!confirmed && needsDefaultBranchConfirmation(action, actions.isDefaultBranch)) {
      setConfirm(action);
      return;
    }
    setConfirm(null);
    setFeedback(null);
    const text = message.trim();
    const result = await runGitAction(scope, {
      action,
      isDefaultBranch: actions.isDefaultBranch,
      ...(confirmed ? { confirmedDefaultBranch: true } : {}),
      // Empty lets the server write the message.
      ...(text !== "" && COMMITS.includes(action) ? { commitMessage: text } : {}),
    });
    if (result.ok) {
      setMessage("");
      setFeedback({ ok: true, text: "Pronto." });
    } else setFeedback({ ok: false, text: result.error });
  };

  const openPr = () => status.pr && window.open(status.pr.url, "_blank", "noopener");
  const { quick } = actions;
  const onQuick = () => {
    if (quick.kind === "open_pr") openPr();
    else if (quick.kind === "run_action" && quick.action) void run(quick.action);
  };
  // shortcut: pull has no Maestro command yet, so the quick "Pull" stays disabled; add one when asked.
  const quickDisabled = quick.disabled || quick.kind === "run_pull";
  const wholeCheckout = perAgent && quick.action !== undefined && COMMITS.includes(quick.action);
  const menuItems = actions.items.filter((item) =>
    quick.kind === "open_pr" ? item.dialogAction : item.dialogAction !== quick.action,
  );
  const menuReasons = [
    ...new Set(menuItems.flatMap((i) => (i.disabled && i.reason ? [i.reason] : []))),
  ];
  const copy = confirm && status.refName ? defaultBranchConfirmCopy(confirm, status.refName) : null;

  return (
    <div className="sticky inset-be-0 z-10 -mx-4 flex flex-col gap-2 border-t border-line bg-surface px-4 py-3 shell:-mx-8 shell:px-8">
      {wholeCheckout && (
        <p className="m-0 text-amber-ink">
          O commit inclui todas as mudanças do checkout, de {group.agents.length}{" "}
          {group.agents.length === 1 ? "agente" : "agentes"}.
        </p>
      )}
      {status.hasWorkingTreeChanges && (
        <label className="block text-xs font-medium text-fg-3">
          Mensagem do commit (opcional)
          <input
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Vazio: o servidor escreve a mensagem"
            className="mt-1 block h-8 w-full rounded-md border border-line-strong bg-transparent px-2.5 text-[13px] font-normal text-fg outline-offset-0 focus-visible:outline-2 focus-visible:outline-ring"
          />
        </label>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" className="h-8 px-3" disabled={quickDisabled} onClick={onQuick}>
          {wholeCheckout ? `${quick.label} do checkout inteiro` : quick.label}
        </Button>
        <Menu.Root>
          <Menu.Trigger
            render={<Button variant="outline" className="h-8 px-3" />}
            aria-label="Mais ações"
          >
            Mais ações
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner
              side="top"
              align="start"
              sideOffset={6}
              collisionPadding={8}
              className="z-50"
            >
              <Menu.Popup className="flex min-w-48 max-w-[calc(100vw-16px)] flex-col gap-0.5 rounded-lg bg-popover p-1 shadow-[var(--shadow-pop)] ring-1 ring-line-strong outline-none">
                {menuItems.map((item) => (
                  <Menu.Item
                    key={item.id}
                    disabled={item.disabled}
                    onClick={() => (item.dialogAction ? void run(item.dialogAction) : openPr())}
                    className="flex cursor-default items-center rounded-md px-2 py-1.5 text-[13px] text-fg outline-none select-none data-disabled:opacity-50 data-highlighted:bg-hover"
                  >
                    {item.label}
                  </Menu.Item>
                ))}
                {menuReasons.map((reason) => (
                  <p key={reason} className="m-0 max-w-64 px-2 py-1 text-xs text-fg-3">
                    {reason}
                  </p>
                ))}
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
        {quick.reason && <span className="text-fg-2">{quick.reason}</span>}
      </div>
      {feedback && (
        <p
          role={feedback.ok ? "status" : "alert"}
          className={cn("m-0", !feedback.ok && "text-del")}
        >
          {feedback.text}
        </p>
      )}
      <Dialog.Root open={copy !== null} onOpenChange={(next) => !next && setConfirm(null)}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-40" />
          <Dialog.Popup className="fixed top-1/3 left-1/2 z-50 flex w-[26rem] max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-col gap-3 rounded-lg bg-popover p-4 shadow-[var(--shadow-pop)] ring-1 ring-line-strong">
            <Dialog.Title className="text-sm font-semibold">{copy?.title}</Dialog.Title>
            <Dialog.Description className="m-0 text-fg-2">{copy?.description}</Dialog.Description>
            <div className="flex justify-end gap-2">
              <Button className="h-8 px-3" onClick={() => setConfirm(null)}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                className="h-8 px-3"
                disabled={blocked}
                onClick={() => confirm && void run(confirm, true)}
              >
                {copy?.continueLabel}
              </Button>
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

const PR_STATE = { open: "aberto", closed: "fechado", merged: "mesclado" } as const;

function Checkout(props: {
  environmentId: EnvironmentId;
  group: CheckoutGroup;
  agentId: ThreadId | null;
  active: boolean;
  onActivate: () => void;
}) {
  const { environmentId, group, agentId, active } = props;
  const status = useGitStatus(environmentId, group.cwd);
  const selected = group.agents.find((a) => a.id === agentId);
  const asked = selected ?? group.agents[0];
  const askTarget = asked ? { environmentId, threadId: asked.id } : null;
  const [perAgent, setPerAgent] = useState(false);
  const folder = group.cwd.split("/").filter(Boolean).at(-1) ?? group.cwd;
  const title = (
    <h2 className="m-0 text-sm font-semibold">
      <Hint
        text={group.cwd}
        className="rounded-sm outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
      >
        {folder}
      </Hint>
    </h2>
  );

  if (status === null) {
    return (
      <section className="flex flex-col gap-2">
        {title}
        <p className="m-0 text-fg-3">Carregando o status do git…</p>
      </section>
    );
  }
  if (!status.isRepo) {
    return (
      <section className="flex flex-col gap-2">
        {title}
        <p className="m-0 text-fg-2">Esta pasta não usa git</p>
      </section>
    );
  }

  const names = group.agents.map((a) => a.title).join(", ");
  return (
    <section
      className="flex flex-col gap-3"
      aria-label={`Checkout ${group.cwd}`}
      onPointerDownCapture={props.onActivate}
      onFocusCapture={props.onActivate}
    >
      {title}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-fg-2">
        <span>{status.refName ?? "sem branch"}</span>
        {(status.aheadCount > 0 || status.behindCount > 0) && (
          <span>
            {status.aheadCount} à frente · {status.behindCount} atrás
          </span>
        )}
        {status.pr && (
          <a
            href={status.pr.url}
            target="_blank"
            rel="noreferrer"
            className="text-accent-ink underline"
          >
            PR #{status.pr.number} · {PR_STATE[status.pr.state]}
          </a>
        )}
        {names && (
          <Hint
            text={names}
            className="rounded-sm text-fg-3 outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
          >
            {group.agents.length} {group.agents.length === 1 ? "agente" : "agentes"}
          </Hint>
        )}
      </div>
      {group.agents.length > 1 && (
        <p className="m-0 text-amber-ink">
          Mudanças de {group.agents.length} agentes misturadas neste checkout.
        </p>
      )}
      {selected && (
        <Segmented
          label="Ver mudanças de"
          value={perAgent ? "agente" : "tudo"}
          options={[
            { value: "tudo", label: "Checkout inteiro" },
            { value: "agente", label: selected.title },
          ]}
          onChange={(next) => setPerAgent(next === "agente")}
        />
      )}
      {selected && perAgent ? (
        <AgentFiles environmentId={environmentId} agentId={selected.id} active={active} />
      ) : status.workingTree.files.length === 0 ? (
        <p className="m-0 text-fg-3">Sem mudanças para revisar.</p>
      ) : (
        <WorkingTreeFiles
          environmentId={environmentId}
          cwd={group.cwd}
          status={status}
          target={askTarget}
          active={active}
        />
      )}
      <ActionBar
        environmentId={environmentId}
        group={group}
        status={status}
        perAgent={perAgent && selected !== undefined}
      />
    </section>
  );
}

/** The Revisão tab: one section per checkout of the tarefa, with its changes and git actions. */
export function Revisao(props: {
  environmentId: EnvironmentId;
  projectId: ProjectId;
  /** The selected agent chip; its checkout offers a per-agent view. */
  agentId: ThreadId | null;
}) {
  const groups = useCheckouts(props);
  const [activeCwd, setActiveCwd] = useState<string | null>(null);
  if (groups.length === 0) {
    return (
      <p className="m-0 px-4 py-6 text-fg-3 shell:px-8">Nenhum agente em andamento nesta tarefa.</p>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-4 py-6 shell:px-8">
      {groups.map((group) => (
        <Checkout
          key={group.cwd}
          environmentId={props.environmentId}
          group={group}
          agentId={props.agentId}
          active={(activeCwd ?? groups[0]?.cwd) === group.cwd}
          onActivate={() => setActiveCwd(group.cwd)}
        />
      ))}
    </div>
  );
}
