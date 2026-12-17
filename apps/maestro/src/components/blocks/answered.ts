import type { MessageId } from "@t3tools/contracts";
import type { MarkdownFormDefinition } from "@t3tools/shared/markdownBlocks/markdownForm";

/** The values of the latest user message after `messageId` that is this form's submission, if any. */
export function sentFormValues(
  messages: ReadonlyArray<{ role: string; id: MessageId; text: string }>,
  messageId: MessageId,
  form: MarkdownFormDefinition,
): Record<string, string> | undefined {
  const from = messages.findIndex((message) => message.id === messageId);
  if (from < 0) return undefined;
  const head = `${form.title}\n\n`;
  for (const message of messages.slice(from + 1).toReversed()) {
    if (message.role !== "user" || !message.text.startsWith(head)) continue;
    try {
      const body: unknown = JSON.parse(message.text.slice(head.length));
      if (typeof body !== "object" || body === null || Array.isArray(body)) continue;
      return Object.fromEntries(
        form.fields.map((field) => {
          const value = (body as Record<string, unknown>)[field.name];
          return [field.name, typeof value === "string" ? value : ""];
        }),
      );
    } catch {
      continue;
    }
  }
  return undefined;
}
