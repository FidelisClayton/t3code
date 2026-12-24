// oxlint-disable effecttsgo/global-date, effecttsgo/global-timers -- UI code runs in React handlers and hooks, outside an Effect runtime.
import { useAtomValue } from "@effect/atom-react";
import { parseThreadKey, threadKey } from "@t3tools/client-runtime/state/entities";
import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { isProviderNativeSubagentThread } from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";
import * as Option from "effect/Option";
import * as Atom from "effect/reactivity/Atom";
import { useEffect, useMemo, useState } from "react";

import type { Transition } from "../../supervisor/contract.ts";
import { environmentThreadDetails, environmentThreadShells, threadFamilies } from "./atoms";
import { agentLine, rollupStatus, type AgentShell } from "./projects";
import { appAtomRegistry } from "./registry";
import { resolveThreadStatus, type ThreadStatus } from "./status";
import { historyUnavailableReason, useSupervisor, type SupervisorState } from "./supervisor";

/** Set by `startThread` in commands.ts when Clayton starts an orchestrator (KTD9). */
export const ORCHESTRATOR_TAG = "maestro-orquestrador";
/** Orchestrator is depth 0, its children depth 1; anything below depth 3 is left out. */
const MAX_DEPTH = 3;

export type NodeState = "done" | "working" | "waiting" | "failed" | "queued";
export type NodeKind = "orchestrator" | "delegated" | "native-group" | "archived";

export interface OrchNode {
  /** The thread id, or a synthetic one for a native group. */
  readonly id: string;
  readonly threadId: string | null;
  readonly parentId: string | null;
  readonly depth: number;
  /** The orchestrator's column is -1. */
  readonly column: number;
  readonly kind: NodeKind;
  readonly title: string;
  readonly state: NodeState;
  readonly line: string;
  readonly model: string | null;
  /** Epoch ms of the first run start. */
  readonly startedAt: number | null;
  /** First start to last end, or to now while the node works or waits. */
  readonly durationMs: number | null;
  /** Where a click goes; null for a group, which has no conversation. */
  readonly opens: "conversa" | "caixa" | null;
}

export interface Orchestration {
  readonly nodes: ReadonlyArray<OrchNode>;
  /** One label per column, in start order. */
  readonly columns: ReadonlyArray<string>;
}

/** A sub-agent of the orchestrator's projection, with times as epoch ms. */
export interface OrchSubagent {
  readonly id: string;
  readonly childThreadId: string | null;
  readonly origin: "provider_native" | "app_owned";
  readonly title: string | null;
  readonly model: string | null;
  readonly status:
    | "idle"
    | "pending"
    | "running"
    | "waiting"
    | "completed"
    | "failed"
    | "cancelled"
    | "interrupted";
  readonly startedAt: number | null;
  readonly completedAt: number | null;
  readonly progress: string | null;
}

const toState = (status: ThreadStatus): NodeState =>
  status === "error" ? "failed" : status === "idle" ? "done" : status;

const archivedState = (status: OrchSubagent["status"]): NodeState => {
  switch (status) {
    case "idle":
    case "pending":
      return "queued";
    case "running":
      return "working";
    case "waiting":
      return "waiting";
    case "failed":
    case "interrupted":
      return "failed";
    case "completed":
    case "cancelled":
      return "done";
  }
};

const ACTIVE: ReadonlySet<NodeState> = new Set(["working", "waiting"]);
const TERMINAL: ReadonlySet<Transition["kind"]> = new Set([
  "run-completed",
  "run-failed",
  "run-interrupted",
]);

const ms = (iso: string | null | undefined): number | null => {
  const value = iso == null ? Number.NaN : Date.parse(iso);
  return Number.isFinite(value) ? value : null;
};

/** First start to last end, from the supervisor's transitions and the shell's latest run. */
function span(
  transitions: ReadonlyArray<Transition>,
  latest: { startedAt: number | null; completedAt: number | null },
  state: NodeState,
  now: number,
): Pick<OrchNode, "startedAt" | "durationMs"> {
  const starts = transitions.filter((t) => t.kind === "run-started").map((t) => t.at);
  if (latest.startedAt !== null) starts.push(latest.startedAt);
  if (starts.length === 0) return { startedAt: null, durationMs: null };
  const startedAt = Math.min(...starts);
  const ends = transitions.filter((t) => TERMINAL.has(t.kind)).map((t) => t.at);
  if (latest.completedAt !== null) ends.push(latest.completedAt);
  const end = ACTIVE.has(state) ? now : ends.length === 0 ? null : Math.max(...ends);
  return { startedAt, durationMs: end === null ? null : Math.max(0, end - startedAt) };
}

/** Top-level threads of the tarefa Clayton handed to an orchestrator: tagged, or with an app-owned child. */
/** Ids of the threads that have an app-owned (not provider-native) subagent child. */
export function subagentParentIds(shells: ReadonlyArray<AgentShell>): ReadonlySet<string | null> {
  return new Set(
    shells
      .filter(
        (s) =>
          s.source.lineage.relationshipToParent === "subagent" &&
          !isProviderNativeSubagentThread(s.source),
      )
      .map((s) => s.source.lineage.parentThreadId),
  );
}

/** A top-level thread that is tagged as an orchestrator or has app-owned subagents. */
export function isOrchestratorShell(
  shell: AgentShell,
  parentIds: ReadonlySet<string | null>,
): boolean {
  return (
    shell.source.lineage.relationshipToParent !== "subagent" &&
    (shell.source.tags?.includes(ORCHESTRATOR_TAG) === true || parentIds.has(shell.id))
  );
}

export function findOrchestrators(
  shells: ReadonlyArray<AgentShell>,
  projectId: string,
): ReadonlyArray<AgentShell> {
  const parents = subagentParentIds(shells);
  return shells.filter(
    (s) => s.projectId === projectId && s.archivedAt === null && isOrchestratorShell(s, parents),
  );
}

export function buildOrchestration(input: {
  readonly root: AgentShell;
  /** Every shell of the environment; the family is picked out by its root. */
  readonly shells: ReadonlyArray<AgentShell>;
  readonly archived: ReadonlyArray<OrchSubagent>;
  readonly transitions: ReadonlyArray<Transition>;
  readonly supervisor: SupervisorState;
  readonly now: number;
}): Orchestration {
  const { root, supervisor, now } = input;
  const family = input.shells.filter(
    (s) => s.id !== root.id && s.source.lineage.rootThreadId === root.id,
  );
  const inFamily = new Set<string>(family.map((s) => s.id));
  const byThread = new Map<string, Transition[]>();
  for (const t of input.transitions)
    byThread.set(t.threadId, [...(byThread.get(t.threadId) ?? []), t]);

  const threadNode = (
    shell: AgentShell,
    parentId: string | null,
    depth: number,
    column: number,
    kind: NodeKind,
  ): OrchNode => {
    const status = resolveThreadStatus(shell);
    const queued = shell.latestRun === null && shell.runtime === null && status === "idle";
    const state = queued ? "queued" : toState(status);
    return {
      id: shell.id,
      threadId: shell.id,
      parentId,
      depth,
      column,
      kind,
      title: shell.title,
      state,
      line: queued ? "Na fila" : agentLine(shell, supervisor).now,
      model: shell.source.modelSelection.model,
      ...span(
        byThread.get(shell.id) ?? [],
        {
          startedAt: ms(shell.latestRun?.startedAt),
          completedAt: ms(shell.latestRun?.completedAt),
        },
        state,
        now,
      ),
      opens: state === "waiting" ? "caixa" : "conversa",
    };
  };

  const startOf = (shell: AgentShell) =>
    threadNode(shell, null, 1, 0, "delegated").startedAt ?? Date.parse(shell.createdAt);

  const archivedNode = (sub: OrchSubagent, column: number): OrchNode => {
    const state = archivedState(sub.status);
    const id = sub.childThreadId ?? sub.id;
    return {
      id,
      threadId: sub.childThreadId,
      parentId: root.id,
      depth: 1,
      column,
      kind: "archived",
      title: sub.title ?? "Sub-agente",
      state,
      line: sub.progress ?? (state === "queued" ? "Na fila" : "Arquivado"),
      model: sub.model,
      ...span([], { startedAt: sub.startedAt, completedAt: sub.completedAt }, state, now),
      opens: sub.childThreadId === null ? null : "conversa",
    };
  };

  const nodes: OrchNode[] = [threadNode(root, null, 0, -1, "orchestrator")];
  const columns: string[] = [];

  const nativeGroup = (
    parentId: string,
    natives: ReadonlyArray<AgentShell>,
    depth: number,
    column: number,
  ): OrchNode => {
    const state = toState(rollupStatus(natives.map(resolveThreadStatus)));
    return {
      id: `native:${parentId}`,
      threadId: null,
      parentId,
      depth,
      column,
      kind: "native-group",
      title: `${natives.length} ${natives.length === 1 ? "sub-agente nativo" : "sub-agentes nativos"}`,
      state,
      line: ACTIVE.has(state) ? "Em andamento" : "Concluídos",
      model: null,
      startedAt: null,
      durationMs: null,
      opens: null,
    };
  };
  const isNative = (s: AgentShell) => isProviderNativeSubagentThread(s.source);
  const childrenOf = (parentId: string) =>
    family.filter((s) => s.source.lineage.parentThreadId === parentId);

  const walk = (parent: AgentShell, depth: number, column: number) => {
    if (depth > MAX_DEPTH) return;
    const kids = childrenOf(parent.id);
    for (const kid of kids
      .filter((s) => !isNative(s))
      .toSorted((a, b) => startOf(a) - startOf(b))) {
      nodes.push(
        threadNode(
          kid,
          parent.id,
          depth,
          column,
          kid.archivedAt === null ? "delegated" : "archived",
        ),
      );
      walk(kid, depth + 1, column);
    }
    const natives = kids.filter(isNative);
    if (natives.length > 0) nodes.push(nativeGroup(parent.id, natives, depth, column));
  };

  type Column = {
    readonly start: number;
    readonly emit: (column: number) => void;
    readonly label: string;
  };
  const rootNatives = childrenOf(root.id).filter(isNative);
  const direct: Column[] = childrenOf(root.id)
    .filter((s) => !isNative(s))
    .map((shell) => ({
      start: startOf(shell),
      label: shell.title,
      emit: (column: number) => {
        nodes.push(
          threadNode(
            shell,
            root.id,
            1,
            column,
            shell.archivedAt === null ? "delegated" : "archived",
          ),
        );
        walk(shell, 2, column);
      },
    }));
  for (const sub of input.archived) {
    if (sub.origin !== "app_owned" || sub.childThreadId === null || inFamily.has(sub.childThreadId))
      continue;
    direct.push({
      start: sub.startedAt ?? Number.MAX_SAFE_INTEGER,
      label: sub.title ?? "Sub-agente",
      emit: (column) => nodes.push(archivedNode(sub, column)),
    });
  }
  if (rootNatives.length > 0) {
    direct.push({
      start: Number.MAX_SAFE_INTEGER,
      label: "Nativos",
      emit: (column) => nodes.push(nativeGroup(root.id, rootNatives, 1, column)),
    });
  }
  for (const [column, entry] of direct.toSorted((a, b) => a.start - b.start).entries()) {
    columns.push(entry.label);
    entry.emit(column);
  }
  return { nodes, columns };
}

export interface OrchEvent {
  readonly id: number;
  readonly at: number;
  readonly text: string;
}

const EVENT_TEXT: Record<Transition["kind"], string> = {
  "run-started": "começou",
  "run-completed": "concluiu",
  "run-failed": "falhou",
  "run-interrupted": "foi interrompido",
  "request-opened": "pediu aprovação",
  "request-resolved": "recebeu resposta",
  "subagent-created": "foi criado",
};

/** The family's transitions, newest first, as pt-BR sentences. `titles` holds the family's thread titles. */
export function orchestrationEvents(input: {
  readonly rootId: string;
  readonly titles: ReadonlyMap<string, string>;
  readonly transitions: ReadonlyArray<Transition>;
}): ReadonlyArray<OrchEvent> {
  return input.transitions
    .filter((t) => t.threadId === input.rootId || input.titles.has(t.threadId))
    .map((t) => ({
      id: t.id,
      at: t.at,
      text: `${t.threadId === input.rootId ? "Orquestrador" : `Sub-agente ${input.titles.get(t.threadId)}`} ${EVENT_TEXT[t.kind]}`,
    }))
    .toSorted((a, b) => b.at - a.at || b.id - a.id);
}

export interface OrchestratorRef {
  readonly id: ThreadId;
  readonly title: string;
}

const orchestratorsAtom = Atom.family((key: string) => {
  const [environmentId, projectId] = JSON.parse(key) as [string, string];
  return Atom.make((get): ReadonlyArray<OrchestratorRef> =>
    findOrchestrators(
      get(environmentThreadShells.threadShellsAtom).filter(
        (s) => s.environmentId === environmentId,
      ),
      projectId,
    ).map((s) => ({ id: s.id, title: s.title })),
  );
});

/** The tarefa's orchestrators; the Orquestração tab shows only when there is one. */
export function useOrchestrators(ref: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
}): ReadonlyArray<OrchestratorRef> {
  return useAtomValue(orchestratorsAtom(JSON.stringify([ref.environmentId, ref.projectId])));
}

const subagentTitleAtom = Atom.family((key: string) =>
  Atom.make((get): string | null => {
    const shell = get(environmentThreadShells.quietThreadShellAtom(parseThreadKey(key)));
    return shell?.source.lineage.relationshipToParent === "subagent" ? shell.title : null;
  }),
);

/** The thread's title when it is a sub-agent, which no agent list shows; null for any other thread. */
export function useSubagentTitle(ref: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}): string | null {
  return useAtomValue(subagentTitleAtom(threadKey(ref)));
}

const REFRESH_MS = 15_000;

export interface OrchestrationView extends Orchestration {
  readonly events: ReadonlyArray<OrchEvent>;
  /** Why the history is unavailable, or null while the supervisor is reachable. */
  readonly historyUnavailable: string | null;
}

/**
 * The tree of one orchestrator. Mounts its thread family while in use: idle sub-agents are left
 * out of shell snapshots, so the family is the only complete list (KTD10).
 */
export function useOrchestration(
  environmentId: EnvironmentId,
  orchestratorId: ThreadId,
): OrchestrationView | null {
  useEffect(
    () => threadFamilies.mount(appAtomRegistry, environmentId, orchestratorId),
    [environmentId, orchestratorId],
  );
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), REFRESH_MS);
    return () => clearInterval(timer);
  }, []);
  const supervisor = useSupervisor();
  const all = useAtomValue(environmentThreadShells.threadShellsAtom);
  const detail = useAtomValue(
    environmentThreadDetails.stateAtom({ environmentId, threadId: orchestratorId }),
  );
  const projection = Option.getOrNull(detail.data);
  return useMemo(() => {
    const shells = all.filter((s) => s.environmentId === environmentId);
    const root = shells.find((s) => s.id === orchestratorId);
    if (root === undefined) return null;
    const archived: OrchSubagent[] = (projection?.subagents ?? []).map((sub) => ({
      id: sub.id,
      childThreadId: sub.childThreadId,
      origin: sub.origin,
      title: sub.title,
      model: sub.model,
      status: sub.status,
      startedAt: sub.startedAt === null ? null : DateTime.toEpochMillis(sub.startedAt),
      completedAt: sub.completedAt === null ? null : DateTime.toEpochMillis(sub.completedAt),
      progress: sub.progress ?? null,
    }));
    const tree = buildOrchestration({
      root,
      shells,
      archived,
      transitions: supervisor.transitions,
      supervisor,
      now,
    });
    const titles = new Map<string, string>(
      shells
        .filter((s) => s.source.lineage.rootThreadId === orchestratorId)
        .map((s) => [s.id, s.title]),
    );
    for (const sub of archived)
      if (sub.childThreadId !== null) titles.set(sub.childThreadId, sub.title ?? "Sub-agente");
    return {
      ...tree,
      events: orchestrationEvents({
        rootId: orchestratorId,
        titles,
        transitions: supervisor.transitions,
      }),
      historyUnavailable: historyUnavailableReason(supervisor),
    };
  }, [all, environmentId, orchestratorId, projection, supervisor, now]);
}
