import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import {
  deriveMarkdownAnswers as deriveAnswers,
  type MarkdownAnswer,
} from "@t3tools/shared/markdownBlocks/markdownAnswers";
import type { TimelineEntry } from "../../../session-logic";

export type { MarkdownAnswer };

export function deriveMarkdownAnswers(
  entries: ReadonlyArray<TimelineEntry>,
  thread: { environmentId: EnvironmentId; threadId: ThreadId },
) {
  return deriveAnswers(
    entries.flatMap((entry) => (entry.kind === "message" ? [entry.message] : [])),
    thread,
  );
}
