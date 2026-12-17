import {
  ChevronRight,
  Circle,
  CircleCheck,
  CircleX,
  Info,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

import { Markdown } from "../Markdown";
import "./blocks.css";

/** Semantic tone → text color, wash, edge and icon, shared by every block. */
export const TONE = {
  problem: {
    text: "text-del",
    wash: "bg-del/10",
    soft: "bg-del/6 ring-1 ring-inset ring-del/20",
    card: "border-del/30",
    icon: CircleX,
  },
  warn: {
    text: "text-amber-ink",
    wash: "bg-amber-wash",
    soft: "bg-amber-wash ring-1 ring-inset ring-amber/25",
    card: "border-amber/35",
    icon: TriangleAlert,
  },
  ok: {
    text: "text-working",
    wash: "bg-working/10",
    soft: "bg-working/7 ring-1 ring-inset ring-working/20",
    card: "border-working/30",
    icon: CircleCheck,
  },
  info: {
    text: "text-accent-ink",
    wash: "bg-accent-wash",
    soft: "bg-accent-wash ring-1 ring-inset ring-accent/20",
    card: "border-accent/30",
    icon: Info,
  },
  neutral: {
    text: "text-fg-3",
    wash: "bg-hover",
    soft: "bg-hover",
    card: "border-line",
    icon: Circle,
  },
} as const satisfies Record<
  string,
  { text: string; wash: string; soft: string; card: string; icon: LucideIcon }
>;
export type Tone = keyof typeof TONE;

/** A bounded compact card: every custom block sits in one. */
export function Card({
  title,
  children,
  className,
  label,
  tone = "neutral",
}: {
  title?: ReactNode;
  children: ReactNode;
  className?: string;
  label?: string;
  tone?: Tone;
}) {
  return (
    <section
      aria-label={label}
      className={cn(
        "block-card my-2 flex max-w-xl flex-col gap-2.5 overflow-clip rounded-xl border bg-surface px-3.5 py-3 text-[13px] leading-snug",
        TONE[tone].card,
        className,
      )}
    >
      {title ? (
        <h4 className="m-0 text-sm leading-tight font-semibold text-balance text-fg">{title}</h4>
      ) : null}
      {children}
    </section>
  );
}

const SUMMARY =
  "-mx-1 flex cursor-default list-none items-baseline gap-1.5 rounded-md px-1 text-start outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring active:opacity-70 [&::-webkit-details-marker]:hidden [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover";

/** Aligns a row without a disclosure with its siblings that have one. */
export const Plain = ({ children, indent = true }: { children: ReactNode; indent?: boolean }) => (
  <div className={indent ? "ps-5" : undefined}>{children}</div>
);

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
    <details open={open} className="block-details">
      <summary className={SUMMARY}>
        <ChevronRight
          aria-hidden
          className="block-chevron size-3.5 shrink-0 self-start text-fg-3"
          style={{ marginBlockStart: "calc((1lh - 14px) / 2)" }}
        />
        <span className="min-w-0 flex-1">{summary}</span>
      </summary>
      <div className="pbs-1.5 ps-5 text-fg-2">{children}</div>
    </details>
  );
}

/** Long text fields (body, detail) render as nested chat Markdown. */
export const Body = ({ text }: { text: string }) => (
  <div className="block-body">
    <Markdown text={text} />
  </div>
);

/** The tone's icon, centred on the first text line of its row. */
export function ToneIcon({ tone, icon }: { tone: Tone; icon?: LucideIcon | undefined }) {
  const Icon = icon ?? TONE[tone].icon;
  return (
    <span aria-hidden className={cn("grid h-[1lh] shrink-0 place-items-center", TONE[tone].text)}>
      <Icon className="size-3.5" />
    </span>
  );
}

export function Chip({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-px text-[11px] leading-4 font-medium",
        TONE[tone].wash,
        tone === "neutral" ? "text-fg-2" : TONE[tone].text,
      )}
    >
      {children}
    </span>
  );
}
