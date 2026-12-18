import { useSyncExternalStore } from "react";

const STORAGE_KEY = "maestro.cleanChat";
const listeners = new Set<() => void>();

const read = () => {
  try {
    return localStorage.getItem(STORAGE_KEY) === "true";
  } catch {
    return false;
  }
};

function setCleanChat(next: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, String(next));
  } catch {
    // Storage is blocked: the setting is lost on reload.
  }
  for (const listener of listeners) listener();
}

export function useCleanChat(): readonly [boolean, (next: boolean) => void] {
  const clean = useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, read);
  return [clean, setCleanChat];
}
