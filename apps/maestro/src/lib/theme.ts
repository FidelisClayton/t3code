import { useSyncExternalStore } from "react";

export type Theme = "dark" | "light";

// index.html sets the class before first paint from this key; dark is the default.
const STORAGE_KEY = "maestro.theme";
const listeners = new Set<() => void>();

const current = (): Theme =>
  document.documentElement.classList.contains("dark") ? "dark" : "light";

export function setTheme(theme: Theme): void {
  document.documentElement.classList.toggle("dark", theme === "dark");
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Storage is blocked: the theme still applies for this page load.
  }
  for (const listener of listeners) listener();
}

export function useTheme(): readonly [Theme, () => void] {
  const theme = useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, current);
  return [theme, () => setTheme(theme === "dark" ? "light" : "dark")];
}
