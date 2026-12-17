import { projectMonogram } from "@t3tools/shared/projectMonogram";

// Same order and hash as apps/web/src/projectIdentity.ts, so a project gets the same color in both.
// Full class names so Tailwind finds them.
const COLORS = [
  "text-gray-600 dark:text-gray-400",
  "text-red-600 dark:text-red-400",
  "text-orange-600 dark:text-orange-400",
  "text-amber-600 dark:text-amber-400",
  "text-yellow-600 dark:text-yellow-400",
  "text-lime-600 dark:text-lime-400",
  "text-green-600 dark:text-green-400",
  "text-emerald-600 dark:text-emerald-400",
  "text-teal-600 dark:text-teal-400",
  "text-cyan-600 dark:text-cyan-400",
  "text-sky-600 dark:text-sky-400",
  "text-blue-600 dark:text-blue-400",
  "text-indigo-600 dark:text-indigo-400",
  "text-violet-600 dark:text-violet-400",
  "text-purple-600 dark:text-purple-400",
  "text-fuchsia-600 dark:text-fuchsia-400",
  "text-pink-600 dark:text-pink-400",
  "text-rose-600 dark:text-rose-400",
] as const;

export function deriveProjectIdentity(title: string) {
  const seed = title.normalize("NFKC").trim().toLocaleLowerCase("en-US") || "project";
  let index = 0;
  for (const glyph of seed) index = (index * 31 + (glyph.codePointAt(0) ?? 0)) % COLORS.length;
  return { monogram: projectMonogram(title), colorClass: COLORS[index]! };
}

export const compareProjectTitles = (a: string, b: string) =>
  a.localeCompare(b, "pt-BR", { sensitivity: "base" });
