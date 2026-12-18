import { formatDuration } from "~/lib/format";
import { cn } from "~/lib/utils";
import type { NodeState, OrchNode } from "~/state/orchestration";
import { WORD, type TimelineLayout } from "./timeline";

const ROW = 36;
const BAR: Record<NodeState, string> = {
  done: "bg-working",
  working: "bg-running",
  waiting: "bg-amber",
  failed: "bg-del",
  queued: "bg-line-strong",
};

/** Every node as a bar on one time axis; lines join a node to the agent that started it. */
export function Timeline(props: { layout: TimelineLayout; onOpen: (node: OrchNode) => void }) {
  const { rows, links, spanMs } = props.layout;
  return (
    <div className="min-h-0 flex-1 overflow-auto px-4 py-3 shell:px-8 scrollbar-gutter-both">
      <div className="mx-auto max-w-[1000px]">
        <div className="flex ps-44 pe-1 pb-1 text-[11px] text-fg-3 tabular-nums">
          <span>início</span>
          <span className="ms-auto">{spanMs > 0 ? formatDuration(spanMs) : ""}</span>
        </div>
        <div className="relative">
          <ul aria-label="Linha do tempo" className="m-0 list-none p-0">
            {rows.map(({ node: n, bar }) => (
              <li key={n.id} className="flex items-center" style={{ blockSize: ROW }}>
                <div className="w-44 shrink-0 pe-3">
                  {n.opens === null ? (
                    <span className="block truncate text-[12px] leading-4">{n.title}</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => props.onOpen(n)}
                      className="block w-full cursor-default truncate rounded-sm text-start text-[12px] leading-4 outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring active:opacity-70 [@media(hover:hover)_and_(pointer:fine)]:hover:underline"
                    >
                      {n.title}
                    </button>
                  )}
                  <span className="block truncate text-[11px] leading-4 text-fg-3 tabular-nums">
                    {WORD[n.state]}
                    {n.durationMs === null ? "" : ` · ${formatDuration(n.durationMs)}`}
                  </span>
                </div>
                <div className="relative h-full min-w-0 flex-1 border-s border-line">
                  {bar !== null && (
                    <span
                      role="img"
                      aria-label={`${n.title}, ${WORD[n.state]}${n.durationMs === null ? "" : `, ${formatDuration(n.durationMs)}`}`}
                      className={cn(
                        "absolute inset-bs-1/2 h-2.5 min-w-1.5 -translate-y-1/2 rounded-full",
                        BAR[n.state],
                        n.kind === "archived" && "opacity-60",
                      )}
                      style={{
                        insetInlineStart: `${bar.from * 100}%`,
                        inlineSize: `${(bar.to - bar.from) * 100}%`,
                      }}
                    />
                  )}
                </div>
              </li>
            ))}
          </ul>
          {links.map((l) => (
            <span
              key={l.child}
              aria-hidden
              className="pointer-events-none absolute w-px bg-line-strong"
              style={{
                insetInlineStart: `calc(11rem + (100% - 11rem) * ${l.at})`,
                insetBlockStart: l.parent * ROW + ROW / 2,
                blockSize: (l.child - l.parent) * ROW,
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
