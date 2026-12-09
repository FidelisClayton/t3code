import { memo, useLayoutEffect, useRef } from "react";

import type { TimelineRow } from "~/state/thread";
import { Markdown } from "./Markdown";
import { ToolActivity } from "./ToolActivity";

const BOTTOM_SLACK_PX = 48;

const Row = memo(function Row({ row }: { row: TimelineRow }) {
  const { item } = row;
  switch (item.type) {
    case "user_message":
      return (
        <p className="m-0 ml-auto max-w-[85%] rounded-xl bg-accent-wash px-3 py-2 text-[14px] break-words whitespace-pre-wrap">
          {item.text}
        </p>
      );
    case "assistant_message":
      return <Markdown text={item.text} />;
    case "reasoning":
      return item.text ? (
        <details className="text-xs text-fg-3">
          <summary className="cursor-default">Raciocínio</summary>
          <p className="m-0 mt-1 whitespace-pre-wrap">{item.text}</p>
        </details>
      ) : null;
    case "command_execution":
    case "file_change":
    case "dynamic_tool":
    case "subagent":
      return <ToolActivity item={item} />;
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

/** Oldest first. Follows new content while the reader is at the bottom; scrolling up stops it. */
export function MessageList({ rows }: { rows: ReadonlyArray<TimelineRow> }) {
  const scroller = useRef<HTMLDivElement>(null);
  const following = useRef(true);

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
      {rows.map((row) => (
        <Row key={row.sourceItemId} row={row} />
      ))}
    </div>
  );
}
