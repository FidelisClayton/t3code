import type { Nodes } from "hast";
import {
  type MarkdownChoice,
  parseMarkdownChoiceHref,
} from "@t3tools/shared/markdownBlocks/markdownChoiceHref";
import { markdownTree } from "../../../markdown/wordsHast";

export function analyzeMarkdownChoices(text: string) {
  const groups = new Map<string, MarkdownChoice["mode"] | "conflict">();
  const options = new Map<string, MarkdownChoice>();
  if (!/choices?:/.test(text)) return { groups, options };
  const visit = (node: Nodes) => {
    if (node.type === "element") {
      const href = node.tagName === "a" ? node.properties.href : undefined;
      const choice = typeof href === "string" ? parseMarkdownChoiceHref(href) : null;
      if (choice) {
        options.set(`${choice.group}/${choice.value}`, choice);
        const previous = groups.get(choice.group);
        groups.set(choice.group, previous && previous !== choice.mode ? "conflict" : choice.mode);
      }
    }
    if ("children" in node) for (const child of node.children) visit(child);
  };
  visit(markdownTree(text));
  for (const [key, choice] of options) {
    if (groups.get(choice.group) === "conflict") options.delete(key);
  }
  return { groups, options };
}
