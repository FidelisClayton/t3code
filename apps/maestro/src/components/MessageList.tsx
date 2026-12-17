import { deriveMarkdownAnswers } from "@t3tools/shared/markdownBlocks/markdownAnswers";
import * as DateTime from "effect/DateTime";
import { memo, useLayoutEffect, useRef } from "react";

import type { ThreadRef, TimelineRow } from "~/state/thread";
import { AnswersContext } from "./blocks/context";
import { Markdown } from "./Markdown";
import { ToolGroup, type ToolItem } from "./ToolActivity";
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
        <div className="ml-auto max-w-[85%] rounded-xl bg-accent-wash px-3 py-2 text-[14px] break-words whitespace-pre-wrap">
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
        <details className="text-xs text-fg-3">
          <summary className="cursor-default">Raciocínio</summary>
          <p className="m-0 mt-1 whitespace-pre-wrap">{item.text}</p>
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
  | { kind: "tools"; key: string; items: ToolItem[] }
  | { kind: "row"; row: TimelineRow };

const timeOf = (row: TimelineRow) =>
  DateTime.formatLocal(row.item.startedAt ?? row.item.updatedAt, {
    locale: "pt-BR",
    hour: "2-digit",
    minute: "2-digit",
  });

/** A header opens each agent turn; the tool rows in a run become one collapsible block. */
function toBlocks(rows: ReadonlyArray<TimelineRow>): Block[] {
  const blocks: Block[] = [];
  let inTurn = false;
  for (const row of rows) {
    if (row.item.type === "user_message") {
      inTurn = false;
      blocks.push({ kind: "row", row });
      continue;
    }
    if (!inTurn && row.item.type !== "system_notice" && row.item.type !== "error") {
      inTurn = true;
      blocks.push({ kind: "header", key: row.sourceItemId, time: timeOf(row) });
    }
    const last = blocks.at(-1);
    if (isTool(row)) {
      if (last?.kind === "tools") last.items.push(row.item);
      else blocks.push({ kind: "tools", key: row.sourceItemId, items: [row.item] });
    } else {
      blocks.push({ kind: "row", row });
    }
  }
  return blocks;
}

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
      className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4"
    >
      <AnswersContext value={answers}>
        {toBlocks(rows).map((block) =>
          block.kind === "header" ? (
            <p key={`h-${block.key}`} className="m-0 -mb-1.5 text-xs text-fg-3">
              <span className="font-medium text-fg-2">{agentName}</span> · {block.time}
            </p>
          ) : block.kind === "tools" ? (
            <ToolGroup key={block.key} items={block.items} />
          ) : (
            <Row key={block.row.sourceItemId} row={block.row} threadRef={threadRef} />
          ),
        )}
      </AnswersContext>
    </div>
  );
}
