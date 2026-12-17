import type { MarkdownFormDefinition } from "@t3tools/shared/markdownBlocks/markdownForm";
import { useId, useState } from "react";

import { Button } from "~/components/ui/button";
import { sendMessage, type CommandResult } from "~/state/commands";

import { useMessageSource } from "./context";
import { Card } from "./parts";

const FIELD =
  "h-7 rounded-md bg-hover px-2 text-[13px] text-fg outline-none ring-1 ring-line-strong focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

/** Sends the same text as T3 web: the title, a blank line, the answers as JSON. */
export function Form({
  form,
  onSend,
}: {
  form: MarkdownFormDefinition;
  onSend: (text: string) => Promise<CommandResult>;
}) {
  const id = useId();
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(form.fields.map((field) => [field.name, ""])),
  );
  const [status, setStatus] = useState<"idle" | "pending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const disabled = status !== "idle";
  const set = (name: string, value: string) => setValues({ ...values, [name]: value });

  return (
    <Card label={form.title}>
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
        <p className="m-0 font-semibold">{form.title}</p>
        {form.fields.map((field, index) => (
          <div key={field.name} className="flex flex-col gap-1">
            <label htmlFor={`${id}-${index}`} className="text-xs text-fg-2">
              {field.label}
              {field.required ? " *" : ""}
            </label>
            {field.type === "text" ? (
              <input
                id={`${id}-${index}`}
                className={FIELD}
                disabled={disabled}
                value={values[field.name]}
                onChange={(event) => set(field.name, event.target.value)}
              />
            ) : (
              <select
                id={`${id}-${index}`}
                className={FIELD}
                disabled={disabled}
                value={values[field.name]}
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
          <p role="alert" className="m-0 text-del">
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
  const { environmentId, threadId } = useMessageSource();
  return (
    <Form form={form} onSend={(text) => sendMessage({ environmentId, threadId }, text, "queue")} />
  );
}
