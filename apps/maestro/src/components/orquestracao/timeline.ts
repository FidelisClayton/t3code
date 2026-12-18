import type { NodeState, OrchNode } from "~/state/orchestration";

/** The word every page uses for a node state; shape and color never carry it alone. */
export const WORD: Record<NodeState, string> = {
  done: "feito",
  working: "trabalhando",
  waiting: "espera você",
  failed: "falhou",
  queued: "na fila",
};

export interface TimelineRow {
  readonly node: OrchNode;
  /** Bar edges as a share of the axis, 0 to 1; null while the node has not started. */
  readonly bar: { readonly from: number; readonly to: number } | null;
}

export interface TimelineLink {
  /** Row indexes. */
  readonly parent: number;
  readonly child: number;
  /** Where the child starts, as a share of the axis. */
  readonly at: number;
}

export interface TimelineLayout {
  readonly rows: ReadonlyArray<TimelineRow>;
  readonly links: ReadonlyArray<TimelineLink>;
  /** Length of the axis; 0 when no node has started. */
  readonly spanMs: number;
}

/** Nodes on one time axis, in tree order. Lines join each node to its parent's row, from `parentId`. */
export function layoutTimeline(nodes: ReadonlyArray<OrchNode>, now: number): TimelineLayout {
  const end = (n: OrchNode & { startedAt: number }) => n.startedAt + (n.durationMs ?? 0);
  const started = nodes.filter((n): n is OrchNode & { startedAt: number } => n.startedAt !== null);
  if (started.length === 0) {
    return { rows: nodes.map((node) => ({ node, bar: null })), links: [], spanMs: 0 };
  }
  const origin = Math.min(...started.map((n) => n.startedAt));
  const spanMs = Math.max(1, Math.max(...started.map(end)) - origin);
  const share = (t: number) => Math.min(1, Math.max(0, (t - origin) / spanMs));
  const rows = nodes.map((node): TimelineRow => ({
    node,
    bar:
      node.startedAt === null
        ? null
        : {
            from: share(node.startedAt),
            to: share(node.startedAt + (node.durationMs ?? now - node.startedAt)),
          },
  }));
  const index = new Map(nodes.map((n, i) => [n.id, i]));
  const links = rows.flatMap((row, child): TimelineLink[] => {
    const parent = row.node.parentId === null ? undefined : index.get(row.node.parentId);
    if (parent === undefined || row.bar === null || rows[parent]?.bar == null) return [];
    return [{ parent, child, at: row.bar.from }];
  });
  return { rows, links, spanMs };
}

/** Sub-agents working at this moment; the orchestrator and groups are not counted. */
export const parallelCount = (nodes: ReadonlyArray<OrchNode>) =>
  nodes.filter(
    (n) => n.state === "working" && n.kind !== "orchestrator" && n.kind !== "native-group",
  ).length;
