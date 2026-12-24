// oxlint-disable effecttsgo/global-date -- Pure local-time formatting, outside an Effect runtime.
import type { ForkActivityFeedResult } from "@t3tools/contracts/forkOrchestrationV2";
import * as DateTime from "effect/DateTime";

import { toolKind, type ToolItem } from "~/components/conversa/summary";

export type ActivityKind = "comandos" | "edicoes" | "ferramentas";

export const KIND_LABEL: Record<ActivityKind, string> = {
  comandos: "Comandos",
  edicoes: "Edições",
  ferramentas: "Ferramentas",
};

/** The turn item types the feed filters on, per chip. */
export const KIND_TYPES: Record<ActivityKind, ReadonlyArray<string>> = {
  comandos: ["command_execution"],
  edicoes: ["file_change"],
  ferramentas: ["dynamic_tool", "subagent"],
};

export interface ActivityThread {
  readonly id: string;
  readonly title: string;
}

export interface ActivityEntry {
  readonly key: string;
  readonly kind: ActivityKind;
  /** Epoch ms of the item's last update. */
  readonly at: number;
  readonly verb: string;
  /** The file, command, pattern or URL, shown as code. */
  readonly arg: string | undefined;
  readonly delta: { readonly additions: number; readonly deletions: number } | null;
  readonly durationMs: number | null;
  readonly failed: boolean;
  /** The last line of a failed call's output. */
  readonly failure: string | null;
  readonly thread: ActivityThread;
}

const VERBS = {
  read: "Leu",
  search: "Buscou",
  run: "Rodou",
  edit: "Editou",
  fetch: "Consultou",
  agent: "Delegou a um subagente",
  other: "Usou",
} as const;

type FeedItem = ForkActivityFeedResult["items"][number];

function wording(item: FeedItem): { verb: string; arg: string | undefined } {
  const arg = item.summary || undefined;
  switch (item.type) {
    case "command_execution":
      return { verb: VERBS.run, arg };
    case "file_change":
      return { verb: VERBS.edit, arg };
    case "subagent":
      return { verb: VERBS.agent, arg: undefined };
  }
  // toolKind reads only the type, name and input of a dynamic tool.
  const { kind } = toolKind({
    type: "dynamic_tool",
    toolName: item.toolName ?? null,
    input: item.summary,
  } as unknown as ToolItem);
  if (kind === "other" || !arg) return { verb: `Usou ${item.toolName ?? "uma ferramenta"}`, arg };
  return { verb: VERBS[kind], arg };
}

export function toActivityEntry(item: FeedItem): ActivityEntry {
  const { verb, arg } = wording(item);
  const kind = (Object.keys(KIND_TYPES) as ActivityKind[]).find((k) =>
    KIND_TYPES[k].includes(item.type),
  );
  return {
    key: item.id,
    kind: kind ?? "ferramentas",
    at: DateTime.toEpochMillis(DateTime.makeUnsafe(item.updatedAt)),
    verb,
    arg,
    delta:
      item.additions !== undefined && item.deletions !== undefined
        ? { additions: item.additions, deletions: item.deletions }
        : null,
    durationMs: item.durationMs ?? null,
    failed: item.status === "failed" || item.failure !== undefined,
    failure: item.failure ?? null,
    thread: { id: item.threadId, title: item.threadTitle },
  };
}

export function filterByThread(
  entries: ReadonlyArray<ActivityEntry>,
  thread: string | null,
): ReadonlyArray<ActivityEntry> {
  return thread === null ? entries : entries.filter((entry) => entry.thread.id === thread);
}

const dayFormat = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long" });
const startOfDay = (time: number) => {
  const day = new Date(time);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
};

/** Entries grouped under "Hoje", "Ontem" or the date, keeping their order. */
export function groupByDay(
  entries: ReadonlyArray<ActivityEntry>,
  now: number,
): ReadonlyArray<{ readonly label: string; readonly entries: ReadonlyArray<ActivityEntry> }> {
  const today = startOfDay(now);
  const groups: Array<{ label: string; entries: ActivityEntry[] }> = [];
  for (const entry of entries) {
    const day = startOfDay(entry.at);
    const label =
      day === today ? "Hoje" : day === startOfDay(today - 1) ? "Ontem" : dayFormat.format(entry.at);
    const last = groups.at(-1);
    if (last?.label === label) last.entries.push(entry);
    else groups.push({ label, entries: [entry] });
  }
  return groups;
}
