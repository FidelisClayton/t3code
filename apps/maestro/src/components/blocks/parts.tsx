import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

import { Markdown } from "../Markdown";

/** Semantic tone → text color and wash, shared by every block. */
export const TONE = {
  problem: { text: "text-del", wash: "bg-del/10", dot: "bg-del" },
  warn: { text: "text-amber-ink", wash: "bg-amber-wash", dot: "bg-amber" },
  ok: { text: "text-working", wash: "bg-working/10", dot: "bg-working" },
  info: { text: "text-accent-ink", wash: "bg-accent-wash", dot: "bg-accent" },
  neutral: { text: "text-fg-2", wash: "bg-hover", dot: "bg-stopped" },
} as const;
export type Tone = keyof typeof TONE;

/** A bounded compact card: every custom block sits in one. */
export function Card({
  title,
  children,
  className,
  label,
}: {
  title?: ReactNode;
  children: ReactNode;
  className?: string;
  label?: string;
}) {
  return (
    <section
      aria-label={label}
      className={cn(
        "my-2 flex max-w-xl flex-col gap-2 overflow-clip rounded-lg border border-line bg-surface px-3 py-2 text-[13px] leading-snug",
        className,
      )}
    >
      {title ? <h4 className="m-0 text-[13px] font-semibold text-fg">{title}</h4> : null}
      {children}
    </section>
  );
}

const SUMMARY =
  "cursor-default list-none text-start outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring active:opacity-70 [&::-webkit-details-marker]:hidden";

/** Collapsed by default; the summary stays one row until opened. */
export function Details({
  summary,
  children,
  open,
}: {
  summary: ReactNode;
  children: ReactNode;
  open?: boolean;
}) {
  return (
    <details open={open} className="group">
      <summary className={cn(SUMMARY, "flex items-baseline gap-1.5")}>
        <span
          aria-hidden
          className="text-fg-3 transition-transform group-open:rotate-90 motion-reduce:transition-none"
        >
          ›
        </span>
        <span className="min-w-0 flex-1">{summary}</span>
      </summary>
      <div className="mbs-1 ps-3.5 text-fg-2">{children}</div>
    </details>
  );
}

/** Long text fields (body, detail) render as nested chat Markdown. */
export const Body = ({ text }: { text: string }) => <Markdown text={text} />;

export function Dot({ tone }: { tone: Tone }) {
  return <i aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", TONE[tone].dot)} />;
}

export function Chip({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={cn(
        "shrink-0 rounded px-1.5 py-px text-[11px] font-medium",
        TONE[tone].wash,
        TONE[tone].text,
      )}
    >
      {children}
    </span>
  );
}
