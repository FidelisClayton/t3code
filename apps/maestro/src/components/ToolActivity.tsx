import {
  Bot,
  Check,
  ChevronRight,
  CircleSlash,
  CircleX,
  FilePen,
  LoaderCircle,
  RotateCcw,
  Terminal,
  Wrench,
} from "lucide-react";
import { Button } from "~/components/ui/button";
import * as DateTime from "effect/DateTime";
import { useState } from "react";

import { formatDuration } from "~/lib/format";
import { cn } from "~/lib/utils";
import { sendMessage, type ThreadRef } from "~/state/commands";
import { errorLine, lineDelta, summarizeTools, type ToolItem } from "./conversa/summary";

export type { ToolItem };

/** One row style for the run summary and the reasoning toggle, so their icons and text align. */
export const RUN_ROW =
  "-mx-1.5 flex h-7 w-[calc(100%+0.75rem)] cursor-default items-center gap-2 rounded-md px-1.5 text-left outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover";

const STATE_LABEL = {
  running: "em andamento",
  done: "concluído",
  failed: "falhou",
  stopped: "interrompido",
} as const;

type ToolState = keyof typeof STATE_LABEL;

function toolState(item: ToolItem): ToolState {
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

const TOOL_NAME: Record<string, string> = {
  Read: "Leitura",
  Write: "Escrita",
  Edit: "Edição",
  Grep: "Busca",
  Glob: "Arquivos",
};

function describe(item: ToolItem): {
  name: string;
  target: string;
  args: string;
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
        args: item.input,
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
        args: item.fileName,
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
        args: item.prompt,
        hasOutput: output !== "",
        getOutput: () => output,
        Icon: Bot,
      };
    }
    case "dynamic_tool": {
      const toolName = item.toolName ?? "";
      const title = item.title ?? "";
      return {
        name: TOOL_NAME[toolName] ?? (toolName || "Ferramenta"),
        target:
          toolName && title.toLowerCase().startsWith(toolName.toLowerCase())
            ? title.slice(toolName.length).trim()
            : title,
        args: item.input === undefined ? "" : JSON.stringify(item.input, null, 2),
        hasOutput: item.output !== undefined,
        getOutput: () => JSON.stringify(item.output, null, 2),
        Icon: Wrench,
      };
    }
  }
}

function StateGlyph({ state, showDone = true }: { state: ToolState; showDone?: boolean }) {
  const className = "size-3.5 shrink-0";
  return (
    <>
      {state === "running" && (
        <LoaderCircle className={cn(className, "text-running")} aria-hidden />
      )}
      {state === "done" && showDone && (
        <Check className={cn(className, "text-working")} aria-hidden />
      )}
      {state === "failed" && <CircleX className={cn(className, "text-del")} aria-hidden />}
      {state === "stopped" && <CircleSlash className={cn(className, "text-fg-3")} aria-hidden />}
      <span className="sr-only">{STATE_LABEL[state]}</span>
    </>
  );
}

const millis = (item: ToolItem) => ({
  start: DateTime.toEpochMillis(item.startedAt ?? item.updatedAt),
  end: DateTime.toEpochMillis(item.completedAt ?? item.updatedAt),
});

function Section({ label, text }: { label: string; text: string }) {
  return (
    <div>
      <p className="m-0 mb-0.5 text-[11px] font-medium text-fg-3">{label}</p>
      <pre className="m-0 max-h-64 overflow-auto rounded-md bg-hover p-2 font-mono text-[11px] break-words whitespace-pre-wrap">
        {text}
      </pre>
    </div>
  );
}

function RetryButton({ threadRef, text }: { threadRef: ThreadRef; text: string }) {
  const [sent, setSent] = useState<"idle" | "sending" | "sent" | string>("idle");
  const busy = sent === "sending" || sent === "sent";
  return (
    <>
      <Button
        variant="outline"
        disabled={busy}
        onClick={async () => {
          setSent("sending");
          const result = await sendMessage(threadRef, text);
          setSent(result.ok ? "sent" : result.error);
        }}
        className="h-6 px-1.5 text-xs"
      >
        <RotateCcw className="size-3" aria-hidden />
        {sent === "sent" ? "Pedido enviado" : "Tentar de novo"}
      </Button>
      {!busy && sent !== "idle" && <span className="text-del">{sent}</span>}
    </>
  );
}

/** One compact row per tool call; opens to show its arguments and output. */
function ToolActivity({ item, threadRef }: { item: ToolItem; threadRef: ThreadRef }) {
  const [open, setOpen] = useState(false);
  const { name, target, args, hasOutput, getOutput, Icon } = describe(item);
  const state = toolState(item);
  const omitted =
    (item.type === "command_execution" || item.type === "dynamic_tool") && item.outputOmitted;
  const expandable = hasOutput || omitted === true || args !== "";
  const delta = lineDelta(item);
  const exitCode = item.type === "command_execution" ? item.exitCode : undefined;
  const { start, end } = millis(item);
  const timed = item.startedAt && item.completedAt;
  const failure = state === "failed" ? errorLine(item) : null;
  return (
    <div className="text-xs text-fg-2">
      <button
        type="button"
        aria-expanded={expandable ? open : undefined}
        disabled={!expandable}
        onClick={() => setOpen(!open)}
        className="flex w-full min-w-0 items-center gap-2 rounded px-1 py-1 text-left outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring active:bg-hover enabled:[@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover"
      >
        <ChevronRight
          className={cn("size-3 shrink-0", !expandable && "invisible", open && "rotate-90")}
          aria-hidden
        />
        <StateGlyph state={state} showDone={false} />
        <Icon className="size-3.5 shrink-0" aria-hidden />
        <span className={cn("shrink-0 font-medium", state === "running" && "text-running")}>
          {name}
        </span>
        <span className="min-w-0 flex-1 truncate font-mono">{target}</span>
        {delta && (
          <span className="shrink-0 tabular-nums">
            <span className="text-working">+{delta.additions}</span>{" "}
            <span className="text-del">−{delta.deletions}</span>
          </span>
        )}
        {exitCode !== undefined && (
          <span className={cn("shrink-0 tabular-nums", exitCode !== 0 && "text-del")}>
            exit {exitCode}
          </span>
        )}
        {timed && (
          <span className="shrink-0 text-fg-3 tabular-nums">{formatDuration(end - start)}</span>
        )}
      </button>
      {failure && (
        <div role="alert" className="mt-0.5 ms-5 flex flex-wrap items-center gap-2 text-del">
          <span className="min-w-0 flex-1 truncate font-mono">{failure}</span>
          <RetryButton
            threadRef={threadRef}
            text={`A chamada ${name} falhou (${target.slice(0, 120)}). Tente de novo.`}
          />
        </div>
      )}
      {open && (
        <div className="mt-1 ms-5 flex flex-col gap-2">
          {args !== "" && <Section label="Argumentos" text={args} />}
          {(hasOutput || omitted === true) && (
            <Section label="Saída" text={getOutput() || "Saída não carregada."} />
          )}
        </div>
      )}
    </div>
  );
}

/**
 * The tool rows of one assistant turn behind one line; opens to the individual rows. `workMs`
 * is the run's own duration when the run is known; without it the calls' start and end decide.
 */
export function ToolGroup({
  items,
  threadRef,
  workMs,
  endsRun = true,
}: {
  items: ReadonlyArray<ToolItem>;
  threadRef: ThreadRef;
  workMs?: number | undefined;
  /** Only the block that ends its run reports the run's time. */
  endsRun?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const spans = items.map(millis);
  const itemsMs = Math.max(...spans.map((s) => s.end)) - Math.min(...spans.map((s) => s.start));
  const states = items.map(toolState);
  const running = states.includes("running");
  const state: ToolState = running ? "running" : states.includes("failed") ? "failed" : "done";
  return (
    <div className="text-[13px] text-fg-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={cn(RUN_ROW, "active:bg-hover")}
      >
        <ChevronRight className={cn("size-3 shrink-0", open && "rotate-90")} aria-hidden />
        <StateGlyph state={state} />
        <span className={cn("shrink-0 font-medium tabular-nums", running && "text-running")}>
          {`${running || !endsRun ? "" : `Trabalhou por ${formatDuration(workMs ?? itemsMs)} · `}${items.length} ${items.length === 1 ? "ferramenta" : "ferramentas"}`}
        </span>
        <span className="min-w-0 truncate text-fg-3">{summarizeTools(items)}</span>
      </button>
      {open && (
        <div className="mt-0.5 ms-1.5 border-s border-line ps-2.5">
          {items.map((item) => (
            <ToolActivity key={item.id} item={item} threadRef={threadRef} />
          ))}
        </div>
      )}
    </div>
  );
}
