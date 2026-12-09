import { Check, Minus } from "lucide-react";

import { StatusIcon } from "~/components/StatusIcon";
import { cn } from "~/lib/utils";
import type { SinceEntry } from "~/state/resume";
import type { ThreadStatus } from "~/state/status";

/** Status shape: circle = working, square = idle, triangle = waits for you. One mapping, in StatusIcon. */
export { StatusIcon as StatusGlyph };

const SEGMENT_COLOR: Record<ThreadStatus, string> = {
  waiting: "bg-amber",
  working: "bg-working",
  error: "bg-del",
  done: "bg-accent",
  idle: "bg-line-strong",
};

/** One rectangle per agent in progress; `more` is the "+N" past the cap. */
export function Segments({
  statuses,
  more = 0,
  small,
}: {
  statuses: ReadonlyArray<ThreadStatus>;
  more?: number;
  small?: boolean;
}) {
  const total = statuses.length + more;
  return (
    <span
      role="img"
      aria-label={`${total} ${total === 1 ? "agente em andamento" : "agentes em andamento"}`}
      className="inline-flex items-center gap-[2px]"
    >
      {statuses.map((status, i) => (
        <span
          key={`${status}-${statuses.slice(0, i).filter((s) => s === status).length}`}
          className={cn(
            "block rounded-[2px]",
            small ? "h-[3px] w-2" : "h-1.5 w-5",
            SEGMENT_COLOR[status],
          )}
        />
      ))}
      {more > 0 && <span className="ml-1 text-xs text-fg-3">+{more}</span>}
    </span>
  );
}

export function Keys() {
  return (
    <span className="inline-flex gap-1" aria-hidden>
      <kbd>Ctrl</kbd>
      <kbd>⌫</kbd>
    </span>
  );
}

/** One mark per change, shared by the resume card and "Desde que você saiu". */
export function EventMark({ kind, size = 12 }: { kind: SinceEntry["change"]; size?: number }) {
  if (kind === "finished") {
    return <Check aria-hidden width={size} height={size} strokeWidth={2.75} className="text-fg" />;
  }
  if (kind === "failed") {
    return <Minus aria-hidden width={size} height={size} strokeWidth={2.5} className="text-del" />;
  }
  return (
    <svg width={size} height={size} viewBox="0 0 10 10" aria-hidden>
      <path
        d="M5 0.8 9.4 9 0.6 9Z"
        fill="var(--amber)"
        stroke="var(--amber)"
        strokeWidth="0.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Added and removed line counts with a proportional bar; `max` is the largest change in the list. */
export function DiffStat({ add, del, max }: { add: number; del: number; max: number }) {
  return (
    <>
      <span className="w-10 text-right text-working">+{add}</span>
      <span className="w-8 text-right text-del">−{del}</span>
      <span className="flex h-1.5 w-24 justify-end" aria-hidden>
        <span
          className="flex h-full gap-px"
          style={{ width: `${max > 0 ? ((add + del) / max) * 100 : 0}%` }}
        >
          <span className="rounded-[1px] bg-working/70" style={{ flexGrow: add }} />
          {del > 0 && <span className="rounded-[1px] bg-del/70" style={{ flexGrow: del }} />}
        </span>
      </span>
    </>
  );
}
