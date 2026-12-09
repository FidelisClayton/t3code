import { useEffect } from "react";

interface KeyTarget {
  closest(selector: string): unknown;
  isContentEditable?: boolean;
}
interface KeyEventLike {
  target: unknown;
  isComposing?: boolean;
  keyCode?: number;
}

const EDITABLE = "input,textarea,select";
const DIALOG = '[role="dialog"],[role="alertdialog"],dialog[open]';

/**
 * Whether a key event may trigger a shortcut: not while typing, composing (IME) or with a dialog
 * open. Every screen's shortcuts go through here (R12).
 */
export function keyAllowed(
  event: KeyEventLike,
  doc: { querySelector(selector: string): unknown } = document,
): boolean {
  const target = event.target as KeyTarget | null;
  if (target?.isContentEditable || target?.closest?.(EDITABLE)) return false;
  if (event.isComposing || event.keyCode === 229) return false;
  return !doc.querySelector(DIALOG);
}

/** Calls `handler` for key presses `keyAllowed` accepts. */
export function useShortcuts(handler: (event: KeyboardEvent) => void): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (keyAllowed(event)) handler(event);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handler]);
}
