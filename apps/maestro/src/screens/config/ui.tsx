import { AlertDialog } from "@base-ui/react/alert-dialog";
import { useState, type KeyboardEvent, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import type { CommandResult } from "~/state/commands";
import type { Changes } from "~/state/settings";

export const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

/** Arrow keys move focus and selection between the `role="radio"` children (roving tabindex). */
export function radioGroupKeys(event: KeyboardEvent<HTMLElement>) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
  if (step === undefined) return;
  const radios = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')];
  const from = radios.indexOf(event.target as HTMLElement);
  if (from === -1) return;
  event.preventDefault();
  const next = radios[(from + step + radios.length) % radios.length];
  next?.focus();
  next?.click();
}

export function PageHead({
  title,
  lead,
  action,
}: {
  title: string;
  lead: string;
  action?: ReactNode;
}) {
  return (
    <header className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-lg font-semibold tracking-tight text-fg">{title}</h2>
        <p className="mt-0.5 text-fg-2">{lead}</p>
      </div>
      {action}
    </header>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cn("overflow-clip rounded-xl border border-line bg-surface", className)}>
      {children}
    </section>
  );
}

export function CardHead({ title, meta }: { title: string; meta?: ReactNode }) {
  return (
    <div className="flex min-h-8 items-center justify-between gap-3 px-3.5 pbs-3 pbe-2.5">
      <h3 className="text-[13px] font-semibold text-fg">{title}</h3>
      {meta ? <div className="flex items-center gap-2.5 text-xs text-fg-3">{meta}</div> : null}
    </div>
  );
}

/** A list row: title and detail on the start side, controls on the end side. */
export function Row({
  title,
  detail,
  leading,
  wrapDetail,
  onActivate,
  children,
}: {
  title: ReactNode;
  detail?: ReactNode;
  leading?: ReactNode;
  wrapDetail?: boolean;
  /** Makes the whole row a mouse and touch target; the control inside stays the keyboard one. */
  onActivate?: () => void;
  children?: ReactNode;
}) {
  return (
    <li
      onClick={
        onActivate
          ? (event) => {
              if (!(event.target as Element).closest("button")) onActivate();
            }
          : undefined
      }
      className={cn(
        "flex min-h-12 items-center gap-3 border-bs border-line px-3.5 py-1.5 first:border-bs-0",
        onActivate && "active:bg-hover [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover",
      )}
    >
      {leading}
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium text-fg">{title}</div>
        {detail ? (
          <div className={cn("text-xs text-fg-3", !wrapDetail && "truncate")}>{detail}</div>
        ) : null}
      </div>
      {children}
    </li>
  );
}

export function Chip({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "ok" | "warn" | "bad" | "info";
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center rounded-[5px] px-1.5 text-xs font-medium whitespace-nowrap",
        tone === "neutral" && "bg-hover text-fg-2",
        tone === "ok" && "bg-[color-mix(in_oklch,var(--working)_13%,transparent)] text-working",
        tone === "warn" && "bg-amber-wash text-amber-ink",
        tone === "bad" && "bg-[color-mix(in_oklch,var(--del)_13%,transparent)] text-del",
        tone === "info" && "bg-accent-wash text-accent-ink",
      )}
    >
      {children}
    </span>
  );
}

/** The value as it was, struck through, next to the value just saved. */
export function Changed({ before, after }: { before: string; after: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 tabular-nums">
      <s className="text-fg-3">
        <span className="sr-only">Antes: </span>
        {before}
      </s>
      <span aria-hidden>→</span>
      <b className="font-medium text-fg">
        <span className="sr-only">Agora: </span>
        {after}
      </b>
    </span>
  );
}

/** Edits saved during this visit; the state lives in the page, so leaving it clears the list. */
export function ChangeList({
  changes,
  labels,
}: {
  changes: Changes;
  labels?: Record<string, string>;
}) {
  const entries = Object.entries(changes);
  if (entries.length === 0) return null;
  return (
    <Card>
      <CardHead title="Salvo nesta visita" />
      <ul>
        {entries.map(([key, { before, after }]) => (
          <Row key={key} title={labels?.[key] ?? key}>
            <Changed before={before} after={after} />
          </Row>
        ))}
      </ul>
    </Card>
  );
}

export function Switch({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-[18px] w-[30px] shrink-0 rounded-full outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring active:opacity-80",
        checked ? "bg-accent" : "bg-fg-3",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "absolute inset-bs-[2px] start-[2px] size-3.5 rounded-full bg-white motion-safe:transition-transform motion-safe:duration-200",
          checked && "translate-x-3 rtl:-translate-x-3",
        )}
      />
    </button>
  );
}

export function ErrorLine({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-xs text-del">
      {children}
    </p>
  );
}

/** Tracks one explicit write: busy while it runs, the server's error when it fails. */
export function useWrite() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const write = async <A,>(action: () => Promise<CommandResult<A>>) => {
    setBusy(true);
    setError(null);
    const result = await action();
    setBusy(false);
    if (!result.ok) setError(result.error);
    return result;
  };
  return { busy, error, write };
}

export function Confirm({
  open,
  title,
  description,
  action,
  busy,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  description: string;
  action: string;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-40 bg-black/40" />
        <AlertDialog.Popup className="fixed inset-bs-1/3 left-1/2 z-50 w-[24rem] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-lg bg-popover p-4 shadow-[var(--shadow-dialog)] ring-1 ring-line-strong">
          <AlertDialog.Title className="text-sm font-semibold text-fg">{title}</AlertDialog.Title>
          <AlertDialog.Description className="mt-1 text-fg-2">
            {description}
          </AlertDialog.Description>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button variant="destructive" disabled={busy} onClick={onConfirm}>
              {action}
            </Button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
