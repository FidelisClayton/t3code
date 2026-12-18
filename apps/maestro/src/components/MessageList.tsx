import { deriveMarkdownAnswers } from "@t3tools/shared/markdownBlocks/markdownAnswers";
import * as DateTime from "effect/DateTime";
import { Brain, ChevronRight } from "lucide-react";
import { memo, useLayoutEffect, useRef } from "react";

import type { ThreadRef, TimelineRow } from "~/state/thread";
import { AnswersContext } from "./blocks/context";
import { Markdown } from "./Markdown";
import { useRunTimes, type RunTimes } from "./conversa/runInfo";
import { summarizeTools } from "./conversa/summary";
import { LiveMarker, StepActions } from "./conversa/TurnMarker";
import { RUN_ROW, ToolGroup, type ToolItem } from "./ToolActivity";
import { splitUserImages } from "~/state/userImages";
import { UserImages } from "./UserImages";
import { UserText } from "./UserText";

const BOTTOM_SLACK_PX = 48;

const Row = memo(function Row({ row, threadRef }: { row: TimelineRow; threadRef: ThreadRef }) {
  const { item } = row;
  switch (item.type) {
    case "user_message": {
      const { text, images } = splitUserImages(item);
      return (
        <div className="ms-auto mt-4 max-w-[85%] rounded-xl bg-accent-wash px-3 py-2 text-[14px] break-words whitespace-pre-wrap first:mt-0">
          {images.length > 0 && (
            <UserImages environmentId={threadRef.environmentId} images={images} />
          )}
          {text !== "" && (
            <p className="m-0">
              <UserText text={text} />
            </p>
          )}
        </div>
      );
    }
    case "assistant_message":
      return (
        <div data-message-id={item.messageId}>
          <Markdown
            text={item.text}
            source={{
              environmentId: threadRef.environmentId,
              threadId: threadRef.threadId,
              messageId: item.messageId,
              streaming: item.streaming,
            }}
          />
        </div>
      );
    case "reasoning":
      return item.text ? (
        <details className="group text-[13px] text-fg-3">
          <summary
            className={`${RUN_ROW} list-none active:bg-hover [&::-webkit-details-marker]:hidden`}
          >
            <ChevronRight className="size-3 shrink-0 group-open:rotate-90" aria-hidden />
            <Brain className="size-3.5 shrink-0" aria-hidden />
            {item.streaming ? (
              <span className="font-medium text-running">Raciocinando…</span>
            ) : (
              <span className="font-medium">Raciocínio</span>
            )}
          </summary>
          <p className="m-0 mt-1 ms-1.5 border-s border-line ps-3 text-xs whitespace-pre-wrap">
            {item.text}
          </p>
        </details>
      ) : null;
    case "error":
      return (
        <p
          role="alert"
          className="m-0 rounded-lg px-3 py-2 text-[13px] text-del ring-1 ring-del/40"
        >
          {item.failure.message}
        </p>
      );
    case "system_notice":
      return <p className="m-0 text-xs text-fg-3">{item.message}</p>;
    default:
      return null;
  }
});

const isTool = (row: TimelineRow): row is TimelineRow & { item: ToolItem } =>
  row.item.type === "command_execution" ||
  row.item.type === "file_change" ||
  row.item.type === "dynamic_tool" ||
  row.item.type === "subagent";

type Block =
  | { kind: "header"; key: string; time: string }
  | { kind: "tools"; key: string; runId: string | null; items: ToolItem[]; endsRun: boolean }
  | { kind: "actions"; key: string; runId: string; items: ToolItem[] }
  | { kind: "row"; row: TimelineRow };

const timeOf = (row: TimelineRow) =>
  DateTime.formatLocal(row.item.startedAt ?? row.item.updatedAt, {
    locale: "pt-BR",
    hour: "2-digit",
    minute: "2-digit",
  });

/**
 * A header opens each agent turn; the tool rows in a run become one collapsible block, and a
 * finished run that used tools ends with its step actions.
 */
export function toBlocks(rows: ReadonlyArray<TimelineRow>): Block[] {
  const blocks: Block[] = [];
  let inTurn = false;
  let run = null as { id: string; key: string; tools: ToolItem[]; last?: Block } | null;
  const endRun = () => {
    if (run?.last?.kind === "tools") run.last.endsRun = true;
    if (run && run.tools.length > 0)
      blocks.push({ kind: "actions", key: `a-${run.key}`, runId: run.id, items: run.tools });
    run = null;
  };
  for (const row of rows) {
    if (row.item.type === "user_message") {
      endRun();
      inTurn = false;
      blocks.push({ kind: "row", row });
      continue;
    }
    const runId = row.item.runId;
    if (runId !== null && runId !== run?.id) {
      endRun();
      run = { id: runId, key: row.sourceItemId, tools: [] };
    }
    if (!inTurn && row.item.type !== "system_notice" && row.item.type !== "error") {
      inTurn = true;
      blocks.push({ kind: "header", key: row.sourceItemId, time: timeOf(row) });
    }
    const last = blocks.at(-1);
    if (isTool(row)) {
      run?.tools.push(row.item);
      if (last?.kind === "tools") last.items.push(row.item);
      else
        blocks.push({
          kind: "tools",
          key: row.sourceItemId,
          runId,
          items: [row.item],
          endsRun: false,
        });
      const tail = blocks.at(-1);
      if (run && tail) run.last = tail;
    } else {
      blocks.push({ kind: "row", row });
    }
  }
  endRun();
  return blocks;
}

const workMsOf = (run: RunTimes | undefined) =>
  run?.completedAt ? run.completedAt - run.startedAt : undefined;

/** Oldest first. Follows new content while the reader is at the bottom; scrolling up stops it. */
export function MessageList({
  rows,
  agentName,
  threadRef,
}: {
  threadRef: ThreadRef;
  rows: ReadonlyArray<TimelineRow>;
  agentName: string;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const runs = useRunTimes(threadRef);
  const activeSince = [...runs.values()].find((run) => run.active)?.startedAt;
  const answers = deriveMarkdownAnswers(
    rows.flatMap(({ item }) =>
      item.type === "user_message" || item.type === "assistant_message"
        ? [
            {
              role: item.type === "user_message" ? "user" : "assistant",
              id: item.messageId,
              text: item.text,
            },
          ]
        : [],
    ),
    threadRef,
  );

  // Streamed text arrives as a new `rows` array each tick, so [rows] keeps auto-follow working.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && following.current) el.scrollTop = el.scrollHeight;
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- rows is the trigger, not a read
  }, [rows]);

  return (
    <div
      ref={scroller}
      onScroll={(event) => {
        const el = event.currentTarget;
        following.current = el.scrollHeight - el.scrollTop - el.clientHeight <= BOTTOM_SLACK_PX;
      }}
      className="chat-pad min-h-0 flex-1 overflow-y-auto py-4"
    >
      <div className="chat-col flex flex-col gap-2">
        <AnswersContext value={answers}>
          {toBlocks(rows).map((block) =>
            block.kind === "header" ? (
              <p key={`h-${block.key}`} className="m-0 mt-4 text-xs text-fg-3 first:mt-0">
                <span className="font-medium text-fg-2">{agentName}</span> · {block.time}
              </p>
            ) : block.kind === "tools" ? (
              <ToolGroup
                key={block.key}
                items={block.items}
                threadRef={threadRef}
                workMs={
                  block.endsRun && block.runId !== null
                    ? workMsOf(runs.get(block.runId))
                    : undefined
                }
              />
            ) : block.kind === "actions" ? (
              runs.get(block.runId)?.active === false && (
                <StepActions
                  key={block.key}
                  threadRef={threadRef}
                  summary={summarizeTools(block.items)}
                  rewind={runs.get(block.runId)?.rewind ?? null}
                />
              )
            ) : (
              <Row key={block.row.sourceItemId} row={block.row} threadRef={threadRef} />
            ),
          )}
          {activeSince !== undefined && <LiveMarker since={activeSince} />}
        </AnswersContext>
      </div>
    </div>
  );
}
