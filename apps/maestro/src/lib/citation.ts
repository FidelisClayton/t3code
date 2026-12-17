import {
  createAssistantTextSelector,
  type AssistantTextSelector,
} from "@t3tools/shared/assistantCitations";

const BLOCK = "p, li, div, section, h1, h2, h3, h4, h5, h6, pre, blockquote, tr, summary";

/**
 * The quote for `target`'s text inside its message: the text of the closest `[data-message-id]`
 * root with whitespace folded by the shared selector, so the agent reads the same text, prefix and suffix.
 * `[data-citation-ignore]` subtrees (inputs, editors) are left out.
 */
export function selectorForElement(target: HTMLElement): AssistantTextSelector | null {
  const root = target.closest<HTMLElement>("[data-message-id]");
  if (!root) return null;
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let text = "";
  let start: number | null = null;
  let end = 0;
  let previousBlock: Element | null = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    const data = node.nodeValue ?? "";
    if (!parent || parent.closest("[data-citation-ignore]") || data === "") continue;
    const block = parent.closest(BLOCK);
    if (text !== "" && block !== previousBlock) text += "\n";
    previousBlock = block;
    if (target.contains(node)) {
      start ??= text.length;
      end = text.length + data.length;
    }
    text += data;
  }
  return start === null ? null : createAssistantTextSelector(text, start, end);
}
