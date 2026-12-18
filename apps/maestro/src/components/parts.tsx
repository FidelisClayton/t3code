import { Check, Minus } from "lucide-react";

import { StatusIcon } from "~/components/StatusIcon";
import { displayKey } from "~/lib/keys";
import { cn } from "~/lib/utils";
import type { SinceEntry } from "~/state/resume";
import type { ThreadStatus } from "~/state/status";

/** Status shape: circle = working, square = idle, triangle = waits for you. One mapping, in StatusIcon. */
export { StatusIcon as StatusGlyph };

const SEGMENT_COLOR: Record<ThreadStatus, string> = {
  waiting: "bg-amber",
  working: "bg-running",
  error: "bg-del",
  done: "bg-working",
  idle: "bg-line-strong",
};

const SEGMENT_NAME: Record<ThreadStatus, readonly [one: string, many: string]> = {
  waiting: ["aguardando você", "aguardando você"],
  working: ["trabalhando", "trabalhando"],
  error: ["com erro", "com erro"],
  done: ["concluída", "concluídas"],
  idle: ["ociosa", "ociosas"],
};

const segmentsLabel = (statuses: ReadonlyArray<ThreadStatus>, more: number) => {
  const parts = (Object.keys(SEGMENT_NAME) as ThreadStatus[])
    .map((status) => [status, statuses.filter((s) => s === status).length] as const)
    .filter(([, n]) => n > 0)
    .map(([status, n]) => `${n} ${SEGMENT_NAME[status][n === 1 ? 0 : 1]}`);
  if (more > 0) parts.push(`mais ${more}`);
  return parts.join(", ");
};

/** One rectangle per tarefa; `more` is the "+N" past the cap. The label counts them by status. */
export function Segments({
  statuses,
  more = 0,
  small,
}: {
  statuses: ReadonlyArray<ThreadStatus>;
  more?: number;
  small?: boolean;
}) {
  return (
    <span
      role="img"
      aria-label={segmentsLabel(statuses, more)}
      className="inline-flex items-center gap-[2px]"
    >
      {statuses.map((status, i) => (
        <span
          key={`${status}-${statuses.slice(0, i).filter((s) => s === status).length}`}
          className={cn(
            "block rounded-[2px]",
            small ? "h-1.5 w-2.5" : "h-1.5 w-5",
            SEGMENT_COLOR[status],
          )}
        />
      ))}
      {more > 0 && <span className="ms-1 text-xs text-fg-3">+{more}</span>}
    </span>
  );
}

/** One keycap per part of a combo like `Ctrl+Backspace`; `Enter` shows as ↵. */
export function Keys({ combo, decorative = true }: { combo: string; decorative?: boolean }) {
  return (
    <span className="inline-flex gap-1" aria-hidden={decorative || undefined}>
      {displayKey(combo)
        .split("+")
        .map((part) => (
          <kbd key={part}>{part}</kbd>
        ))}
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
