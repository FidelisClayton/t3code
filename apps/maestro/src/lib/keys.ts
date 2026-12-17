import { useEffect, useSyncExternalStore } from "react";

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

export interface ShortcutInfo {
  /** `KeyboardEvent.key`, optionally with a `Ctrl+` prefix. */
  readonly key: string;
  readonly label?: string;
}

const KEY_NAMES: Record<string, string> = {
  Backspace: "⌫",
  Enter: "↵",
  Escape: "Esc",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
};

/** How a key is shown in the list: `Ctrl+Backspace` becomes `Ctrl+⌫`. */
export const displayKey = (key: string) =>
  key
    .split("+")
    .map((part) => KEY_NAMES[part] ?? (part.length === 1 ? part.toUpperCase() : part))
    .join("+");

/** The label a call site gave, or a description made from the key alone. */
export const shortcutLabel = ({ key, label }: ShortcutInfo) => label ?? `Atalho ${displayKey(key)}`;

// The shortcuts of every mounted `useShortcuts` call that declared its keys.
const registry = new Set<ReadonlyArray<ShortcutInfo>>();
const listeners = new Set<() => void>();
let snapshot: ReadonlyArray<ShortcutInfo> = [];

function register(entries: ReadonlyArray<ShortcutInfo>) {
  registry.add(entries);
  snapshot = [...registry].flat();
  for (const notify of listeners) notify();
  return () => {
    registry.delete(entries);
    snapshot = [...registry].flat();
    for (const notify of listeners) notify();
  };
}

/** The shortcuts registered right now, for the `?` dialog. */
export function useRegisteredShortcuts(): ReadonlyArray<ShortcutInfo> {
  return useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => snapshot,
  );
}

/**
 * Calls `handler` for key presses `keyAllowed` accepts. `shortcuts` lists the keys the handler
 * reacts to so the `?` dialog can show them; a call site without it is not listed.
 */
export function useShortcuts(
  handler: (event: KeyboardEvent) => void,
  shortcuts?: ReadonlyArray<ShortcutInfo>,
): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (keyAllowed(event)) handler(event);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handler]);

  // Callers pass a fresh array each render; the JSON signature keeps the registration stable.
  const signature = shortcuts ? JSON.stringify(shortcuts) : null;
  useEffect(
    () => (signature === null ? undefined : register(JSON.parse(signature) as ShortcutInfo[])),
    [signature],
  );
}
