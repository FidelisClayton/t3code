import type { MarkdownFormDefinition } from "@t3tools/shared/markdownBlocks/markdownForm";
import { Check, CircleX } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { sendMessage, type CommandResult } from "~/state/commands";
import { useThread } from "~/state/thread";

import { useQueuedRuns } from "../composer/useQueuedRuns";
import { sentFormValues } from "./answered";
import { useMessageSource } from "./context";
import { Card, Chip } from "./parts";

const FIELD =
  "h-8 rounded-md bg-window px-2.5 text-[13px] text-fg outline-none ring-1 ring-line-strong [@media(hover:hover)_and_(pointer:fine)]:hover:ring-fg-3 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

/** Sends the same text as T3 web: the title, a blank line, the answers as JSON. */
export function Form({
  form,
  onSend,
  sent,
}: {
  form: MarkdownFormDefinition;
  onSend: (text: string) => Promise<CommandResult>;
  /** The values a later user message already submitted; the form then reads as answered. */
  sent?: Record<string, string> | undefined;
}) {
  const id = useId();
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(form.fields.map((field) => [field.name, ""])),
  );
  const [localStatus, setStatus] = useState<"idle" | "pending" | "sent">("idle");
  const status = sent ? "sent" : localStatus;
  const [error, setError] = useState<string | null>(null);
  const disabled = status !== "idle";
  const shown = sent ?? values;
  const set = (name: string, value: string) => setValues({ ...values, [name]: value });

  return (
    <Card label={form.title} className={cn(status === "sent" && "border-line bg-window")}>
      <form
        data-citation-ignore
        className="flex flex-col gap-2"
        onSubmit={async (event) => {
          event.preventDefault();
          if (disabled) return;
          const missing = form.fields.find((field) => field.required && !values[field.name]);
          if (missing) {
            setError(`${missing.label} é obrigatório.`);
            return;
          }
          setStatus("pending");
          setError(null);
          const result = await onSend(`${form.title}\n\n${JSON.stringify(values, null, 2)}`);
          if (result.ok) setStatus("sent");
          else {
            setError(result.error);
            setStatus("idle");
          }
        }}
      >
        <div className="flex items-start justify-between gap-2">
          <p className="m-0 text-sm leading-snug font-semibold">{form.title}</p>
          {status === "sent" ? (
            <Chip tone="ok">
              <Check aria-hidden className="size-3" />
              Respondido
            </Chip>
          ) : null}
        </div>
        {form.fields.map((field, index) => (
          <div key={field.name} className="flex flex-col gap-1">
            <label htmlFor={`${id}-${index}`} className="text-xs font-medium text-fg-2">
              {field.label}
              {field.required ? " *" : ""}
            </label>
            {field.type === "text" ? (
              <input
                id={`${id}-${index}`}
                className={FIELD}
                disabled={disabled}
                value={shown[field.name]}
                onChange={(event) => set(field.name, event.target.value)}
              />
            ) : (
              <select
                id={`${id}-${index}`}
                className={FIELD}
                disabled={disabled}
                value={shown[field.name]}
                onChange={(event) => set(field.name, event.target.value)}
              >
                <option value="">Escolha uma opção</option>
                {field.options.map((option, optionIndex) => (
                  // oxlint-disable-next-line react/no-array-index-key -- option strings may repeat
                  <option key={optionIndex} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            )}
          </div>
        ))}
        {error ? (
          <p role="alert" className="m-0 flex items-start gap-1.5 text-del">
            <CircleX aria-hidden className="size-3.5 shrink-0 mbs-[calc((1lh-14px)/2)]" />
            {error}
          </p>
        ) : null}
        <div>
          <Button type="submit" variant="primary" disabled={disabled}>
            {status === "pending"
              ? "Enviando…"
              : status === "sent"
                ? "Respostas enviadas"
                : (form.submitLabel ?? "Enviar")}
          </Button>
        </div>
      </form>
    </Card>
  );
}

export function ThreadForm({ form }: { form: MarkdownFormDefinition }) {
  const { environmentId, threadId, messageId } = useMessageSource();
  const { rows } = useThread({ environmentId, threadId });
  const queued = useQueuedRuns({ environmentId, threadId });
  const sent = sentFormValues(
    [
      ...rows.flatMap(({ item }): Array<{ role: string; id: string; text: string }> =>
        item.type === "user_message" || item.type === "assistant_message"
          ? [
              {
                role: item.type === "user_message" ? "user" : "assistant",
                id: item.messageId,
                text: item.text,
              },
            ]
          : [],
      ),
      ...queued.map(({ id, text }) => ({ role: "user", id, text })),
    ],
    messageId,
    form,
  );
  return (
    <Form
      form={form}
      sent={sent}
      onSend={(text) => sendMessage({ environmentId, threadId }, text, "queue")}
    />
  );
}
