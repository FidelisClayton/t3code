import { ChevronRight, FilePen, Terminal, Wrench, Bot } from "lucide-react";
import * as DateTime from "effect/DateTime";
import { useState } from "react";

import { cn } from "~/lib/utils";
import type { TimelineItem } from "~/state/thread";

export type ToolItem = Extract<
  TimelineItem,
  { type: "command_execution" | "file_change" | "dynamic_tool" | "subagent" }
>;

const STATE_LABEL = {
  running: "em andamento",
  done: "concluído",
  failed: "falhou",
  stopped: "interrompido",
} as const;

function toolState(item: ToolItem): keyof typeof STATE_LABEL {
  if (
    item.type === "command_execution" &&
    (item.outputIndicatesFailure || (item.exitCode ?? 0) !== 0)
  )
    return "failed";
  switch (item.status) {
    case "completed":
      return "done";
    case "failed":
      return "failed";
    case "cancelled":
    case "interrupted":
      return "stopped";
    default:
      return "running";
  }
}

function describe(item: ToolItem): {
  name: string;
  target: string;
  hasOutput: boolean;
  /** Built on demand: the JSON of a dynamic tool can be large. */
  getOutput: () => string;
  Icon: typeof Wrench;
} {
  switch (item.type) {
    case "command_execution": {
      const output = item.output ?? "";
      return {
        name: "Comando",
        target: item.input,
        hasOutput: output !== "",
        getOutput: () => output,
        Icon: Terminal,
      };
    }
    case "file_change": {
      const output = item.diffStr ?? "";
      return {
        name: "Arquivo",
        target: item.fileName,
        hasOutput: output !== "",
        getOutput: () => output,
        Icon: FilePen,
      };
    }
    case "subagent": {
      const output = item.result ?? item.progress ?? "";
      return {
        name: "Subagente",
        target: item.prompt,
        hasOutput: output !== "",
        getOutput: () => output,
        Icon: Bot,
      };
    }
    case "dynamic_tool":
      return {
        name: item.toolName ?? "Ferramenta",
        target: item.title ?? "",
        hasOutput: item.output !== undefined,
        getOutput: () => JSON.stringify(item.output, null, 2),
        Icon: Wrench,
      };
  }
}

/** One compact row per tool call; opens to show its output. */
export function ToolActivity({ item }: { item: ToolItem }) {
  const [open, setOpen] = useState(false);
  const { name, target, hasOutput, getOutput, Icon } = describe(item);
  const state = toolState(item);
  const omitted =
    (item.type === "command_execution" || item.type === "dynamic_tool") && item.outputOmitted;
  const expandable = hasOutput || omitted === true;
  return (
    <div className="text-xs text-fg-2">
      <button
        type="button"
        aria-expanded={expandable ? open : undefined}
        disabled={!expandable}
        onClick={() => setOpen(!open)}
        className="flex w-full min-w-0 items-center gap-2 rounded px-1 py-1 text-left outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring enabled:hover:bg-hover"
      >
        <ChevronRight
          className={cn("size-3 shrink-0", !expandable && "invisible", open && "rotate-90")}
          aria-hidden
        />
        <Icon className="size-3.5 shrink-0" aria-hidden />
        <span className="shrink-0 font-medium">{name}</span>
        <span className="min-w-0 flex-1 truncate font-mono">{target}</span>
        <span
          className={cn(
            "shrink-0",
            state === "failed" && "text-del",
            state === "running" && "text-working",
          )}
        >
          {STATE_LABEL[state]}
        </span>
      </button>
      {open && (
        <pre className="m-0 mt-1 ml-5 max-h-64 overflow-auto rounded-md bg-hover p-2 font-mono text-[11px] break-words whitespace-pre-wrap">
          {getOutput() || "Saída não carregada."}
        </pre>
      )}
    </div>
  );
}

function formatDuration(ms: number): string {
  const seconds = Math.max(1, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  return seconds % 60 === 0 ? `${minutes} min` : `${minutes} min ${seconds % 60} s`;
}

/** The tool rows of one assistant turn behind one line; opens to the individual rows. */
export function ToolGroup({ items }: { items: ReadonlyArray<ToolItem> }) {
  const [open, setOpen] = useState(false);
  const start = Math.min(...items.map((i) => DateTime.toEpochMillis(i.startedAt ?? i.updatedAt)));
  const end = Math.max(...items.map((i) => DateTime.toEpochMillis(i.completedAt ?? i.updatedAt)));
  const running = items.some((item) => toolState(item) === "running");
  return (
    <div className="text-xs text-fg-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1.5 rounded px-1 py-1 text-left font-medium outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring hover:bg-hover"
      >
        <ChevronRight className={cn("size-3 shrink-0", open && "rotate-90")} aria-hidden />
        {`${running ? "Trabalhando" : `Trabalhou por ${formatDuration(end - start)}`} · ${items.length} ${items.length === 1 ? "ferramenta" : "ferramentas"}`}
      </button>
      {open && (
        <div className="ml-3 border-l border-line pl-2">
          {items.map((item) => (
            <ToolActivity key={item.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}
