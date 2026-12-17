import type { TimelineItem } from "~/state/thread";

export type ToolItem = Extract<
  TimelineItem,
  { type: "command_execution" | "file_change" | "dynamic_tool" | "subagent" }
>;

export type ToolKind = "read" | "search" | "run" | "edit" | "fetch" | "agent" | "other";

const NAME_KINDS: ReadonlyArray<readonly [RegExp, ToolKind]> = [
  [/todo/i, "other"],
  [/^web/i, "fetch"],
  [/^(read|view|cat|open)/i, "read"],
  [/(grep|glob|search|find|^ls$|list)/i, "search"],
  [/(bash|shell|exec|command|terminal)/i, "run"],
  [/(edit|write|patch|notebook)/i, "edit"],
  [/fetch/i, "fetch"],
];

const ARG_KEYS = ["file_path", "path", "pattern", "query", "command", "url", "notebook_path"];

/** First string among the usual argument names of a dynamic tool's input. */
export function inputArg(input: unknown): string | undefined {
  if (typeof input === "string") return input;
  if (typeof input !== "object" || input === null) return undefined;
  const record = input as Record<string, unknown>;
  for (const key of ARG_KEYS) {
    const value = record[key];
    if (typeof value === "string" && value !== "") return value;
  }
  return undefined;
}

/** What the call did, from its type and, for dynamic tools, its name. */
export function toolKind(item: ToolItem): { kind: ToolKind; arg: string | undefined } {
  switch (item.type) {
    case "command_execution":
      return { kind: "run", arg: item.input };
    case "file_change":
      return { kind: "edit", arg: item.fileName };
    case "subagent":
      return { kind: "agent", arg: undefined };
    case "dynamic_tool": {
      const name = item.toolName ?? "";
      const kind = NAME_KINDS.find(([pattern]) => pattern.test(name))?.[1] ?? "other";
      return { kind, arg: inputArg(item.input) };
    }
  }
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const SEARCH_ARG_MAX = 24;

function phrase(kind: ToolKind, calls: ReadonlyArray<{ arg: string | undefined }>): string {
  const n = calls.length;
  switch (kind) {
    case "read":
      return `leu ${plural(n, "arquivo", "arquivos")}`;
    case "search": {
      const arg = calls[0]?.arg;
      return n === 1 && arg
        ? `buscou '${arg.length > SEARCH_ARG_MAX ? `${arg.slice(0, SEARCH_ARG_MAX - 1)}…` : arg}'`
        : `fez ${plural(n, "busca", "buscas")}`;
    }
    case "run":
      return `rodou ${plural(n, "comando", "comandos")}`;
    case "edit":
      return `editou ${plural(new Set(calls.map((c) => c.arg ?? c)).size, "arquivo", "arquivos")}`;
    case "fetch":
      return `consultou ${plural(n, "página", "páginas")}`;
    case "agent":
      return `delegou a ${plural(n, "subagente", "subagentes")}`;
    case "other":
      return `usou ${plural(n, "ferramenta", "ferramentas")}`;
  }
}

/** One past-tense sentence for a turn's tool calls, in the order each kind first appears. */
export function summarizeTools(items: ReadonlyArray<ToolItem>): string {
  const byKind = new Map<ToolKind, Array<{ arg: string | undefined }>>();
  for (const item of items) {
    const { kind, arg } = toolKind(item);
    byKind.set(kind, [...(byKind.get(kind) ?? []), { arg }]);
  }
  const text = [...byKind].map(([kind, calls]) => phrase(kind, calls)).join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "+N −M" only when the server sent both counts for the edit. */
export function lineDelta(item: ToolItem): { additions: number; deletions: number } | null {
  return item.type === "file_change" && item.additions !== undefined && item.deletions !== undefined
    ? { additions: item.additions, deletions: item.deletions }
    : null;
}

/** The last non-empty line of a failed call's output, which is where errors land. */
export function errorLine(item: ToolItem): string | null {
  const text =
    item.type === "command_execution"
      ? item.output
      : item.type === "dynamic_tool"
        ? typeof item.output === "string"
          ? item.output
          : undefined
        : item.type === "subagent"
          ? item.result
          : undefined;
  return (
    text
      ?.split("\n")
      .findLast((line) => line.trim() !== "")
      ?.trim() || null
  );
}
