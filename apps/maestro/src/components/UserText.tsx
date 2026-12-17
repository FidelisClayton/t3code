import {
  assistantCitationLabel,
  collectAssistantCitations,
} from "@t3tools/shared/assistantCitations";
import { Quote } from "lucide-react";
import { Fragment } from "react";

const ROW_PREFIX = /(Selected|Comment on unselected) [A-Za-z0-9_-]{1,64}\/[A-Za-z0-9_-]{1,64}: $/;
const PREFIX_LABEL = { Selected: "Selecionado: ", "Comment on unselected": "Comentário: " };

/** A sent message: `t3-citation://` links become quote chips, and the answer rows read in Portuguese. */
export function UserText({ text }: { text: string }) {
  const parts: Array<string | { key: number; label: string }> = [];
  let cursor = 0;
  for (const { citation, start, end } of collectAssistantCitations(text)) {
    parts.push(text.slice(cursor, start), { key: start, label: assistantCitationLabel(citation) });
    cursor = end;
  }
  parts.push(text.slice(cursor));
  return parts.map((part, index) =>
    typeof part === "string" ? (
      // oxlint-disable-next-line react/no-array-index-key -- parts are positional and immutable
      <Fragment key={index}>
        {part.replace(ROW_PREFIX, (_, kind: keyof typeof PREFIX_LABEL) => PREFIX_LABEL[kind])}
      </Fragment>
    ) : (
      <span
        key={part.key}
        className="inline-flex max-w-full items-center gap-1 rounded bg-surface/70 px-1.5 align-middle text-xs text-fg-2 ring-1 ring-line"
      >
        <Quote aria-hidden className="size-3 shrink-0" />
        <span className="truncate">{part.label}</span>
      </span>
    ),
  );
}
