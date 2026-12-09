import { Dialog } from "@base-ui/react/dialog";
import type { EnvironmentId, ProjectId, ThreadId, VcsStatusResult } from "@t3tools/contracts";
import { ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";

import { DiffView, diffFiles } from "~/components/DiffView";
import { DiffStat } from "~/components/parts";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { needsDefaultBranchConfirmation, runGitAction } from "~/state/commands";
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

interface FileRow {
  readonly path: string;
  readonly add: number;
  readonly del: number;
}

/** Changed files; a row expands into that file's diff. `onExpand` fires on the first expansion. */
function FileList(props: {
  files: ReadonlyArray<FileRow>;
  patch: string | null;
  error: string | null;
  onExpand?: () => void;
}) {
  const { files, patch, error } = props;
  const [open, setOpen] = useState<string | null>(null);
  const max = Math.max(1, ...files.map((f) => f.add + f.del));
  return (
    <ul className="m-0 list-none divide-y divide-line border-y border-line p-0">
      {files.map((file) => {
        const on = open === file.path;
        return (
          <li key={file.path}>
            <button
              type="button"
              aria-expanded={on}
              onClick={() => {
                setOpen(on ? null : file.path);
                if (!on) props.onExpand?.();
              }}
              className="flex w-full cursor-default items-center gap-3 py-2.5 text-left [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover"
            >
              <ChevronRight
                className={cn("size-3.5 shrink-0 text-fg-3", on && "rotate-90")}
                aria-hidden
              />
              <span className="flex-1 font-mono text-xs">{file.path}</span>
              <DiffStat add={file.add} del={file.del} max={max} />
            </button>
            {on && (
              <div className="border-t border-line">
                {error ? (
                  <p className="m-0 px-3 py-2 text-fg-3">{error}</p>
                ) : patch === null ? (
                  <p className="m-0 px-3 py-2 text-fg-3">Carregando…</p>
                ) : (
                  <DiffView patch={patch} path={file.path} />
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function WorkingTreeFiles(props: {
  environmentId: EnvironmentId;
  cwd: string;
  status: VcsStatusResult;
}) {
  const [wanted, setWanted] = useState(false);
  const { patch, error } = useWorkingTreeDiff(props.environmentId, props.cwd, wanted);
  const files = props.status.workingTree.files.map((f) => ({
    path: f.path,
    add: f.insertions,
    del: f.deletions,
  }));
  return <FileList files={files} patch={patch} error={error} onExpand={() => setWanted(true)} />;
}

/** One agent's changes: every turn's checkpoint, read as one diff from the start. */
function AgentFiles(props: { environmentId: EnvironmentId; agentId: ThreadId }) {
  const ref = { environmentId: props.environmentId, threadId: props.agentId };
  const summaries = useCheckpoints(ref);
  const last = summaries.filter((s) => s.status === "ready").at(-1);
  const { diff, error } = useCheckpointDiff(
    ref,
    last === undefined ? null : { from: 0, to: last.checkpointTurnCount },
  );
  const patch = diff?.diff ?? null;
  const files = useMemo(() => (patch === null ? [] : diffFiles(patch)), [patch]);
  if (last === undefined)
    return <p className="m-0 text-fg-3">Este agente ainda não alterou arquivos.</p>;
  if (error) return <p className="m-0 text-fg-3">{error}</p>;
  if (patch === null) return <p className="m-0 text-fg-3">Carregando…</p>;
  if (files.length === 0)
    return <p className="m-0 text-fg-3">Este agente ainda não alterou arquivos.</p>;
  return <FileList files={files} patch={patch} error={null} />;
}

const COMMITS: ReadonlyArray<GitActionName> = ["commit", "commit_push", "commit_push_pr"];

function ActionBar(props: {
  environmentId: EnvironmentId;
  group: CheckoutGroup;
  status: VcsStatusResult;
}) {
  const { environmentId, group, status } = props;
  const scope = { environmentId, cwd: group.cwd };
  const busy = useGitBusy(scope);
  const blocked = busy || group.anyAgentRunning;
  const actions = buildReviewActions({ status, busy, agentRunning: group.anyAgentRunning });
  const [message, setMessage] = useState("");
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState<GitActionName | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const run = async (action: GitActionName, confirmed = false) => {
    if (blocked) {
      // The confirm dialog can outlive the moment the buttons were enabled.
      setConfirm(null);
      setMenu(false);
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
    setMenu(false);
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
  const copy = confirm && status.refName ? defaultBranchConfirmCopy(confirm, status.refName) : null;

  return (
    <div className="space-y-2">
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
          {quick.label}
        </Button>
        <Button
          variant="outline"
          className="h-8 px-3"
          aria-expanded={menu}
          onClick={() => setMenu(!menu)}
        >
          Mais ações
        </Button>
        {quick.reason && <span className="text-fg-2">{quick.reason}</span>}
      </div>
      {menu && (
        <ul className="m-0 list-none space-y-1 p-0">
          {actions.items.map((item) => (
            <li key={item.id} className="flex items-center gap-2">
              <Button
                variant="outline"
                className="h-7 px-2.5"
                disabled={item.disabled}
                onClick={() => (item.dialogAction ? void run(item.dialogAction) : openPr())}
              >
                {item.label}
              </Button>
              {item.reason && <span className="text-fg-3">{item.reason}</span>}
            </li>
          ))}
        </ul>
      )}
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
          <Dialog.Popup className="fixed top-1/3 left-1/2 z-50 w-[26rem] max-w-[calc(100vw-2rem)] -translate-x-1/2 space-y-3 rounded-lg bg-popover p-4 shadow-[var(--shadow-pop)] ring-1 ring-line-strong">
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
}) {
  const { environmentId, group, agentId } = props;
  const status = useGitStatus(environmentId, group.cwd);
  const selected = group.agents.find((a) => a.id === agentId);
  const [perAgent, setPerAgent] = useState(false);
  const title = <h3 className="m-0 font-mono text-xs font-semibold break-all">{group.cwd}</h3>;

  if (status === null) {
    return (
      <section className="space-y-2">
        {title}
        <p className="m-0 text-fg-3">Carregando o status do git…</p>
      </section>
    );
  }
  if (!status.isRepo) {
    return (
      <section className="space-y-2">
        {title}
        <p className="m-0 text-fg-2">Esta pasta não usa git</p>
      </section>
    );
  }

  const names = group.agents.map((a) => a.title).join(", ");
  return (
    <section className="space-y-3" aria-label={`Checkout ${group.cwd}`}>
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
        {names && <span className="text-fg-3">{names}</span>}
      </div>
      {group.agents.length > 1 && (
        <p className="m-0 text-fg-3">
          Mudanças misturadas: {names} trabalham neste mesmo checkout.
        </p>
      )}
      {selected && (
        <div role="group" aria-label="Ver mudanças de" className="flex gap-1.5">
          {[
            [false, "Checkout inteiro"],
            [true, selected.title],
          ].map(([value, label]) => (
            <button
              key={String(value)}
              type="button"
              aria-pressed={perAgent === value}
              onClick={() => setPerAgent(value as boolean)}
              className={cn(
                "cursor-default rounded-md px-2 py-0.5 text-xs ring-1",
                perAgent === value
                  ? "bg-accent-wash text-accent-ink ring-accent/40"
                  : "text-fg-2 ring-line",
              )}
            >
              {label as string}
            </button>
          ))}
        </div>
      )}
      {selected && perAgent ? (
        <AgentFiles environmentId={environmentId} agentId={selected.id} />
      ) : status.workingTree.files.length === 0 ? (
        <p className="m-0 text-fg-3">Sem mudanças para revisar.</p>
      ) : (
        <WorkingTreeFiles environmentId={environmentId} cwd={group.cwd} status={status} />
      )}
      <ActionBar environmentId={environmentId} group={group} status={status} />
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
  if (groups.length === 0) {
    return <p className="m-0 p-6 text-fg-3">Nenhum agente em andamento nesta tarefa.</p>;
  }
  return (
    <div className="space-y-8 overflow-y-auto p-6">
      {groups.map((group) => (
        <Checkout
          key={group.cwd}
          environmentId={props.environmentId}
          group={group}
          agentId={props.agentId}
        />
      ))}
    </div>
  );
}
