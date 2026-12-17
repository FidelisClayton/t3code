// oxlint-disable effecttsgo/global-date -- Pure local-time formatting, outside an Effect runtime.
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";

import {
  errorLine,
  lineDelta,
  summarizeTools,
  toolKind,
  type ToolItem,
} from "~/components/conversa/summary";
import type { TimelineRow } from "./thread";

export type ActivityKind = "comandos" | "edicoes" | "ferramentas";

export const KIND_LABEL: Record<ActivityKind, string> = {
  comandos: "Comandos",
  edicoes: "Edições",
  ferramentas: "Ferramentas",
};

export interface ActivityThread {
  readonly environmentId: EnvironmentId;
  readonly id: ThreadId;
  readonly title: string;
}

export interface ActivityEntry {
  readonly key: string;
  readonly kind: ActivityKind;
  /** Epoch ms the call started. */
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
const FILE_VERBS = { create: "Criou", delete: "Apagou", move: "Moveu", edit: "Editou" } as const;

const isTool = (item: TimelineRow["item"]): item is ToolItem =>
  item.type === "command_execution" ||
  item.type === "file_change" ||
  item.type === "dynamic_tool" ||
  item.type === "subagent";

function isFailed(item: ToolItem): boolean {
  if (
    item.type === "command_execution" &&
    (item.outputIndicatesFailure || (item.exitCode ?? 0) !== 0)
  )
    return true;
  return item.status === "failed";
}

const ms = DateTime.toEpochMillis;

function wording(item: ToolItem, kind: keyof typeof VERBS, arg: string | undefined) {
  if (item.type === "file_change") return { verb: FILE_VERBS[item.operation ?? "edit"], arg };
  if (kind === "agent") return { verb: VERBS.agent, arg: undefined };
  if (kind === "other" && item.type === "dynamic_tool" && item.toolName) {
    return { verb: `Usou ${item.toolName}`, arg };
  }
  if (arg === undefined) return { verb: summarizeTools([item]), arg };
  return { verb: VERBS[kind], arg };
}

/** The commands, file edits and tool calls among a thread's timeline rows. Inherited rows belong to another thread. */
export function extractActivity(
  thread: ActivityThread,
  rows: ReadonlyArray<TimelineRow>,
): ReadonlyArray<ActivityEntry> {
  return rows.flatMap((row) => {
    const item = row.item;
    if (row.visibility !== "local" || !isTool(item)) return [];
    const { kind, arg } = toolKind(item);
    const failed = isFailed(item);
    const { verb, arg: shown } = wording(item, kind, arg);
    return [
      {
        key: `${thread.environmentId}:${thread.id}:${item.id}`,
        kind: kind === "run" ? "comandos" : kind === "edit" ? "edicoes" : "ferramentas",
        at: ms(item.startedAt ?? item.updatedAt),
        verb,
        arg: shown,
        delta: lineDelta(item),
        durationMs:
          item.startedAt && item.completedAt ? ms(item.completedAt) - ms(item.startedAt) : null,
        failed,
        failure: failed ? errorLine(item) : null,
        thread,
      } satisfies ActivityEntry,
    ];
  });
}

export interface ActivityFilter {
  readonly kind: ActivityKind | null;
  /** `${environmentId}:${threadId}`, or null for all. */
  readonly thread: string | null;
}

export const threadValue = (thread: ActivityThread) => `${thread.environmentId}:${thread.id}`;

/** Newest first. */
export const sortActivity = (entries: ReadonlyArray<ActivityEntry>) =>
  entries.toSorted((a, b) => b.at - a.at);

export function filterActivity(
  entries: ReadonlyArray<ActivityEntry>,
  filter: ActivityFilter,
): ReadonlyArray<ActivityEntry> {
  return entries.filter(
    (entry) =>
      (filter.kind === null || entry.kind === filter.kind) &&
      (filter.thread === null || threadValue(entry.thread) === filter.thread),
  );
}

export function countByKind(entries: ReadonlyArray<ActivityEntry>): Record<ActivityKind, number> {
  const counts = { comandos: 0, edicoes: 0, ferramentas: 0 };
  for (const entry of entries) counts[entry.kind] += 1;
  return counts;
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
