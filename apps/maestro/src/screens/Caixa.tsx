import type { ProviderApprovalDecision } from "@t3tools/contracts/providerPolicy";
import * as DateTime from "effect/DateTime";
import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { ApprovalCard } from "~/components/ApprovalCard";
import { QuestionCard } from "~/components/QuestionCard";
import { ItemStepper } from "~/components/ItemStepper";
import { MilestoneList } from "~/components/caixa/MilestoneCard";
import { ProjectsPane } from "~/components/caixa/ProjectsPane";
import { StatusGlyph } from "~/components/parts";
import { useShortcuts } from "~/lib/keys";
import { cn } from "~/lib/utils";
import { respondToApproval, respondToUserInput, type CommandResult } from "~/state/commands";
import { groupInbox, useHeldKeys, useInbox, type InboxEntry, type InboxItem } from "~/state/inbox";
import { useMilestones } from "~/state/milestones";
import { buildHash, navigate } from "~/router";
import type { ThreadRef } from "~/state/thread";

const SHORTCUTS = [
  { key: "j", label: "Próximo pedido" },
  { key: "k", label: "Pedido anterior" },
];

const NOT_RESUMABLE = "Não pode mais ser respondido";

const isDead = (entry: InboxEntry) =>
  entry.request.kind === "approval"
    ? entry.request.approval.responseCapability === "not_resumable"
    : entry.request.kind === "input" && entry.request.input.responseCapability === "not_resumable";

const isDeadItem = (item: InboxItem) => item.members.every(isDead);

const createdAt = (entry: InboxEntry) =>
  entry.request.kind === "approval"
    ? entry.request.approval.createdAt
    : entry.request.kind === "input"
      ? entry.request.input.createdAt
      : null;

function summary(entry: InboxEntry): { text: string; kind: string } {
  const { request } = entry;
  if (request.kind === "approval") {
    const { detail, reason } = request.approval;
    return { text: (detail ?? reason ?? "Pedido de aprovação").split("\n")[0]!, kind: "Aprovação" };
  }
  if (request.kind === "input") {
    return { text: request.input.questions[0]?.question ?? "Pergunta", kind: "Pergunta" };
  }
  return { text: "Esperando você", kind: "Abrir conversa" };
}

function itemSummary(item: InboxItem) {
  const base = summary(item.members[0]!);
  return item.members.length > 1
    ? { text: base.text, kind: `${base.kind} · ${item.members.length} tarefas` }
    : base;
}

function age(iso: string | null): string {
  if (!iso) return "";
  const minutes = Math.max(
    0,
    Math.round(
      (DateTime.toEpochMillis(DateTime.nowUnsafe()) -
        DateTime.toEpochMillis(DateTime.makeUnsafe(iso))) /
        60_000,
    ),
  );
  return minutes < 60 ? `há ${minutes} min` : `há ${Math.floor(minutes / 60)} h`;
}

const conversaHref = (entry: InboxEntry) =>
  buildHash({
    name: "project",
    environmentId: entry.environmentId,
    projectId: entry.projectId,
    tab: "conversa",
    threadId: entry.threadId,
  });

type Track = <R extends { readonly ok: boolean }>(answer: Promise<R>) => Promise<R>;

function Card({ entry, track }: { entry: InboxEntry; track: Track }) {
  const ref = { environmentId: entry.environmentId, threadId: entry.threadId };
  const { request } = entry;
  if (request.kind === "approval") {
    return (
      <ApprovalCard
        variant="page"
        approval={request.approval}
        onRespond={(decision) =>
          track(respondToApproval(ref, request.approval.requestId, decision))
        }
      />
    );
  }
  if (request.kind === "open" || request.input.responseMode === "message") {
    return (
      <div className="flex flex-col gap-2 rounded-xl px-4 py-3 ring-1 ring-amber/40">
        <p className="m-0 text-[13px]">
          {request.kind === "open"
            ? "Esperando: abra a conversa"
            : request.input.questions[0]?.question}
        </p>
        <a href={conversaHref(entry)} className="self-start text-[13px] text-accent-ink underline">
          {request.kind === "open" ? "Abrir a conversa" : "Responder na conversa"}
        </a>
      </div>
    );
  }
  const { input } = request;
  return (
    <fieldset
      disabled={input.responseCapability === "not_resumable"}
      className="m-0 min-w-0 border-0 p-0"
    >
      <QuestionCard
        variant="page"
        request={input}
        onSubmit={(answers) => track(respondToUserInput(ref, input.requestId, answers))}
      />
    </fieldset>
  );
}

type Outcome = "sending" | "done" | "notSent";

const OUTCOME_TEXT: Record<Outcome, string> = {
  sending: "Enviando…",
  done: "Respondido",
  notSent: "Não enviado",
};

/** A group offers only the plain answers; session-wide ones stay on single cards. */
const GROUP_DECISIONS = new Set(["accept", "decline"]);

function GroupCard({
  item,
  outcomes,
  respond,
}: {
  item: InboxItem;
  outcomes: Record<string, Outcome>;
  respond: (item: InboxItem, decision: ProviderApprovalDecision) => Promise<CommandResult>;
}) {
  const approvals = item.members.map((member) =>
    member.request.kind === "approval" ? member.request.approval : null,
  );
  const head = approvals[0]!;
  return (
    <ApprovalCard
      variant="page"
      approval={{
        ...head!,
        options: (head!.options ?? []).filter((option) => GROUP_DECISIONS.has(option.decision)),
        responseCapability: item.members.some((member) => !isDead(member))
          ? "live"
          : "not_resumable",
      }}
      onRespond={(decision) => respond(item, decision)}
      agents={
        <ul aria-label="Tarefas do grupo" className="m-0 flex list-none flex-col gap-1 p-0 text-xs">
          {item.members.map((member) => {
            const outcome = outcomes[member.key];
            return (
              <li key={member.key} className="flex flex-wrap items-center gap-x-2">
                <span className="font-medium">{member.threadTitle}</span>
                <span className="text-fg-3">{member.projectTitle}</span>
                {(outcome ? OUTCOME_TEXT[outcome] : null) && (
                  <span className="text-fg-3">{OUTCOME_TEXT[outcome!]}</span>
                )}
                {(outcome === "notSent" || (!outcome && isDead(member))) && (
                  <a href={conversaHref(member)} className="text-accent-ink underline">
                    abrir conversa
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      }
    />
  );
}

export function Caixa({ selected }: { selected: ThreadRef | null }) {
  const all = useInbox();
  const milestones = useMilestones();
  const heldKeys = useHeldKeys();
  // KTD11: held requests leave the list and the groups; "N guardados" opens them on demand.
  const inbox = all.filter((entry) => !heldKeys.has(entry.key));
  const held = all.filter((entry) => heldKeys.has(entry.key));
  const heldItems: InboxItem[] = held.map((entry) => ({ key: entry.key, members: [entry] }));
  const [heldToggled, setHeldToggled] = useState(false);
  // Group members already sent, so a later identical request stays a card of its own.
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({});
  const grouped = groupInbox(inbox, new Set(Object.keys(outcomes)));
  const onThread = (ref: Pick<InboxEntry, "environmentId" | "threadId">) => (item: InboxItem) =>
    item.members.some((e) => e.environmentId === ref.environmentId && e.threadId === ref.threadId);
  // A route naming a held request (and no visible one) opens "N guardados" on it.
  const heldOpen =
    heldToggled ||
    (selected !== null && !grouped.some(onThread(selected)) && heldItems.some(onThread(selected)));
  // Live requests first, the dead ones in their own group; j/k walk the list as shown.
  const entries = [
    ...grouped.filter((e) => !isDeadItem(e)),
    ...grouped.filter(isDeadItem),
    ...(heldOpen ? heldItems : []),
  ];
  // The pending requests at the moment a send reports back (KTD12 reads results from them).
  const latest = useRef(inbox);
  useEffect(() => {
    latest.current = inbox;
  });
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [resolvedElsewhere, setResolvedElsewhere] = useState(false);
  const previous = useRef<InboxItem[]>([]);
  // Requests answered here, so their disappearance is not reported as "elsewhere".
  const answeredHere = useRef(new Set<string>());

  const forThread = (ref: Pick<InboxEntry, "environmentId" | "threadId">) =>
    entries.find(onThread(ref));
  const current =
    entries.find((e) => e.key === selectedKey) ?? (selected && forThread(selected)) ?? entries[0];

  // The route's agent (a link from Painel or the toolbar) selects that agent's oldest request.
  const routeId = selected ? `${selected.environmentId}:${selected.threadId}` : null;
  const [seenRoute, setSeenRoute] = useState(routeId);
  if (seenRoute !== routeId) {
    setSeenRoute(routeId);
    const target = selected && forThread(selected);
    if (target && target !== current) setSelectedKey(target.key);
  }

  // R14: the selected request left the inbox; move to the next one and say so.
  const lastKey = useRef<string | null>(null);
  useEffect(() => {
    const keys = entries.map((e) => e.key);
    if (lastKey.current !== null && !keys.includes(lastKey.current)) {
      const gone = previous.current.find((e) => e.key === lastKey.current);
      const sameThread =
        gone?.members[0]!.request.kind === "open" ? forThread(gone.members[0]!) : undefined;
      if (sameThread) {
        // The thread's placeholder became its real request: keep it selected, say nothing.
        setSelectedKey(sameThread.key);
        lastKey.current = sameThread.key;
        previous.current = entries;
        return;
      }
      const next =
        entries[
          Math.min(
            previous.current.findIndex((e) => e.key === lastKey.current),
            entries.length - 1,
          )
        ];
      setSelectedKey(next?.key ?? null);
      setResolvedElsewhere(!answeredHere.current.delete(lastKey.current));
      navigate(
        {
          name: "caixa",
          ref: next
            ? { environmentId: next.members[0]!.environmentId, threadId: next.members[0]!.threadId }
            : null,
        },
        { replace: true },
      );
      lastKey.current = next?.key ?? null;
    } else {
      lastKey.current = current?.key ?? null;
    }
    previous.current = entries;
  });

  /** One `respondToApproval` per member shown now; each result is read from the live requests. */
  async function answerGroup(
    item: InboxItem,
    decision: ProviderApprovalDecision,
  ): Promise<CommandResult> {
    const sendable = item.members.filter((member) => !isDead(member));
    // Members leave one at a time, so each key a card may carry on the way counts as answered here.
    const marks = [item.key, ...sendable.flatMap((m) => [m.key, `group:${m.key}`])];
    for (const mark of marks) answeredHere.current.add(mark);
    setOutcomes((all) => ({
      ...all,
      ...Object.fromEntries(
        item.members.map((m) => [m.key, isDead(m) ? "notSent" : "sending"] as const),
      ),
    }));
    const sent = await Promise.all(
      sendable.map(async (member) => {
        const approval = member.request.kind === "approval" ? member.request.approval : null;
        const ref = { environmentId: member.environmentId, threadId: member.threadId };
        return { member, result: await respondToApproval(ref, approval!.requestId, decision) };
      }),
    );
    const stillPending = new Set(latest.current.map((entry) => entry.key));
    // A failed member that is no longer pending was answered elsewhere: done. Otherwise it
    // leaves the group and shows as a card of its own.
    const returned = sent.filter(
      ({ result, member }) => !result.ok && stillPending.has(member.key),
    );
    setOutcomes((all) => {
      const next = { ...all };
      for (const { member, result } of sent) {
        if (!result.ok && stillPending.has(member.key)) delete next[member.key];
        else next[member.key] = "done";
      }
      return next;
    });
    // Members that came back as cards of their own are no longer answered here.
    for (const { member } of returned) {
      answeredHere.current.delete(member.key);
      answeredHere.current.delete(`group:${member.key}`);
    }
    if (returned.length === sendable.length && sendable.length > 0) {
      for (const mark of marks) answeredHere.current.delete(mark);
      const failed = returned[0]!.result;
      return failed.ok ? failed : { ok: false, error: failed.error };
    }
    return { ok: true, value: undefined };
  }

  const projectOf = (item: InboxItem) => {
    const { environmentId, projectId } = item.members[0]!;
    return `${environmentId}:${projectId}`;
  };
  const [projectFilter, setProjectFilter] = useState<string | null>(null);
  // The filter yields to the selection: a request from another project shows everything again.
  const scope =
    projectFilter && (!current || projectOf(current) === projectFilter) ? projectFilter : null;
  const shown = scope ? entries.filter((e) => projectOf(e) === scope) : entries;

  function move(step: number) {
    if (shown.length === 0) return;
    const at = current ? Math.max(0, shown.indexOf(current)) : 0;
    setSelectedKey(shown[(at + step + shown.length) % shown.length]!.key);
    setResolvedElsewhere(false);
  }

  useShortcuts(
    (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "j" || event.key === "ArrowDown") move(1);
      else if (event.key === "k" || event.key === "ArrowUp") move(-1);
      else return;
      event.preventDefault();
    },
    entries.length > 1 ? SHORTCUTS : undefined,
  );

  const heldToggle = held.length > 0 && (
    <button
      type="button"
      aria-expanded={heldOpen}
      onClick={() => setHeldToggled(!heldOpen)}
      className="cursor-default px-4 py-3 text-start text-xs font-medium text-fg-3 active:text-fg [@media(hover:hover)_and_(pointer:fine)]:hover:text-fg"
    >
      {held.length} {held.length === 1 ? "guardado" : "guardados"}
    </button>
  );

  if (entries.length === 0) {
    return (
      <div className="grid h-full place-items-center px-8">
        <div className="flex flex-col items-center gap-2 text-center">
          <span className="mbe-1 grid size-10 place-items-center rounded-full bg-hover text-fg-2">
            <Check className="size-5" aria-hidden />
          </span>
          <h2 className="m-0 text-[15px] font-semibold">Nada esperando por você</h2>
          <p role="status" aria-live="polite" className="m-0 max-w-[40ch] text-fg-2">
            {resolvedElsewhere ? "Respondido em outro lugar. " : ""}
            Os agentes avisam aqui quando precisarem de você.
          </p>
          <a
            href={buildHash({ name: "home" })}
            className="rounded text-accent-ink underline decoration-accent/40 underline-offset-4"
          >
            Ver Painel
          </a>
          {heldToggle}
          <div className="w-full max-w-[40rem]">
            <MilestoneList milestones={milestones} />
          </div>
        </div>
      </div>
    );
  }

  const groups = (list: InboxItem[]) =>
    [...new Set(list.map(projectOf))].map((id) => ({
      id,
      title: list.find((item) => projectOf(item) === id)!.members[0]!.projectTitle,
      items: list.filter((item) => projectOf(item) === id),
    }));

  const live = shown.filter((e) => !isDeadItem(e) && !heldKeys.has(e.members[0]!.key));
  const dead = shown.filter((e) => isDeadItem(e) && !heldKeys.has(e.members[0]!.key));
  const projects = groups(entries).map((g) => ({
    id: g.id,
    title: g.title,
    count: g.items.length,
  }));
  const optionId = (item: InboxItem) => `caixa-${item.key}`;

  const pickProject = (id: string | null) => {
    setProjectFilter(id);
    const first = id ? entries.find((e) => projectOf(e) === id) : undefined;
    if (first) setSelectedKey(first.key);
    setResolvedElsewhere(false);
  };

  const renderGroup = (id: string, title: string, items: InboxItem[]) => (
    <div key={id} role="group" aria-labelledby={`caixa-g-${id}`}>
      <h3 id={`caixa-g-${id}`} className="m-0 px-4 pt-4 pb-1 text-xs font-medium text-fg-3">
        {title}
      </h3>
      {items.map((item) => {
        const { text, kind } = itemSummary(item);
        const entry = item.members[0]!;
        return (
          <div
            key={item.key}
            id={optionId(item)}
            role="option"
            aria-selected={item === current}
            onClick={() => {
              setSelectedKey(item.key);
              setResolvedElsewhere(false);
            }}
            className={cn(
              "flex cursor-default items-start gap-2.5 border-b border-line px-4 py-2.5",
              item === current
                ? "bg-accent-wash"
                : "[@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover",
            )}
          >
            <span className="mt-1">
              <StatusGlyph status="waiting" decorative />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{text}</span>
              <span className="mt-0.5 block text-xs text-fg-3">
                {kind}
                {heldKeys.has(entry.key) && " · guardado"} ·{" "}
                {item.members.map((member) => member.threadTitle).join(", ")}
                {age(createdAt(entry)) && ` · ${age(createdAt(entry))}`}
              </span>
            </span>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="@container h-full">
      <div className="flex h-full flex-col @min-[40rem]:flex-row">
        <ProjectsPane
          projects={projects}
          total={entries.length}
          active={scope}
          onPick={pickProject}
        />
        <div className="max-h-[45%] w-full shrink-0 overflow-y-auto border-be border-line @min-[40rem]:max-h-none @min-[40rem]:w-[260px] @min-[40rem]:border-be-0 @min-[40rem]:border-e @min-[56rem]:w-[300px]">
          <div
            role="listbox"
            aria-label="Pedidos"
            tabIndex={0}
            aria-activedescendant={current ? optionId(current) : undefined}
            className="outline-offset-[-2px]"
          >
            {groups(live).map((g) => renderGroup(g.id, g.title, g.items))}
            {dead.length > 0 && renderGroup("dead", NOT_RESUMABLE, dead)}
            {heldOpen && renderGroup("held", "Guardados", heldItems)}
          </div>
          {heldToggle}
          <MilestoneList milestones={milestones} />
        </div>
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4 scrollbar-gutter-both @min-[40rem]:p-6">
          <p role="status" aria-live="polite" className="m-0 mb-3 text-xs text-fg-3">
            {resolvedElsewhere ? "Respondido em outro lugar" : ""}
          </p>
          {current && (
            <div className="mx-auto flex max-w-[640px] flex-col gap-3">
              <div className="flex items-start justify-between gap-3">
                <h2 className="m-0 text-[15px] font-semibold">
                  {current.members.length > 1
                    ? `${current.members.length} tarefas pedem a mesma ação`
                    : current.members[0]!.threadTitle}
                </h2>
                <ItemStepper
                  index={Math.max(0, shown.indexOf(current))}
                  count={shown.length}
                  label="pedidos"
                  onStep={move}
                />
              </div>
              <p className="m-0 text-xs text-fg-3">
                {current.members[0]!.projectTitle}
                {current.members.length === 1 && ` · ${current.members[0]!.model}`}
                {heldKeys.has(current.key) && " · guardado"}
              </p>
              {current.members.length > 1 ? (
                <GroupCard
                  key={current.key}
                  item={current}
                  outcomes={outcomes}
                  respond={answerGroup}
                />
              ) : (
                <Card
                  key={current.key}
                  entry={current.members[0]!}
                  track={async (answer) => {
                    const { key } = current;
                    answeredHere.current.add(key);
                    const result = await answer;
                    if (!result.ok) answeredHere.current.delete(key);
                    return result;
                  }}
                />
              )}
              {current.members.some((member) => member.context) && (
                <section aria-label="Resumo do supervisor" className="flex flex-col gap-1">
                  <h3 className="m-0 text-xs font-medium text-fg-3">Resumo do supervisor</h3>
                  {current.members
                    .filter((member) => member.context)
                    .map((member) => (
                      <p key={member.key} className="m-0 text-fg-2">
                        {current.members.length > 1 && (
                          <span className="font-medium">{member.threadTitle}: </span>
                        )}
                        {member.context}
                      </p>
                    ))}
                </section>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
