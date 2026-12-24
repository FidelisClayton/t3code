import type { MarkdownAnswer } from "@t3tools/shared/markdownBlocks/markdownAnswers";
import type { MessageId } from "@t3tools/contracts/baseSchemas";
import { createContext, use } from "react";

import type { MarkdownSource } from "../Markdown";

/** The assistant message whose text is being rendered; the blocks that answer need it. */
export const MessageSourceContext = createContext<MarkdownSource | undefined>(undefined);

export function useMessageSource(): MarkdownSource {
  const source = use(MessageSourceContext);
  if (!source) throw new Error("Este bloco precisa de uma mensagem.");
  return source;
}

/** What the user's replies already picked, per assistant message; see `deriveMarkdownAnswers`. */
export const AnswersContext = createContext<ReadonlyMap<MessageId, MarkdownAnswer>>(new Map());
