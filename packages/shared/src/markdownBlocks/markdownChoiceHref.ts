export type MarkdownChoice = { mode: "single" | "multi"; group: string; value: string };
export type MarkdownChoiceSelection = Readonly<Record<string, readonly string[]>>;

export function parseMarkdownChoiceHref(href: string): MarkdownChoice | null {
  const match = /^(choice|choices):([A-Za-z0-9_-]{1,64})\/([A-Za-z0-9_-]{1,64})$/.exec(href);
  if (!match || match[0] !== href) return null;
  return { mode: match[1] === "choice" ? "single" : "multi", group: match[2]!, value: match[3]! };
}

export function toggleMarkdownChoice(
  state: MarkdownChoiceSelection,
  choice: MarkdownChoice,
): MarkdownChoiceSelection {
  const selected = Object.hasOwn(state, choice.group) ? state[choice.group]! : [];
  return {
    ...state,
    [choice.group]: selected.includes(choice.value)
      ? selected.filter((value) => value !== choice.value)
      : choice.mode === "single"
        ? [choice.value]
        : [...selected, choice.value],
  };
}
