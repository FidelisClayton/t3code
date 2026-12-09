import { ArrowUp } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import type { CommandResult } from "~/state/commands";

export function Composer(props: {
  onSubmit: (text: string) => Promise<CommandResult<unknown>>;
  blockedReason?: string | null;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const { onSubmit, blockedReason, placeholder = "Escreva uma mensagem", autoFocus } = props;
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canSend = text.trim() !== "" && !sending && !blockedReason;

  const send = async () => {
    if (!canSend) return;
    setSending(true);
    setError(null);
    const sent = text;
    const result = await onSubmit(sent.trim());
    setSending(false);
    // Keep anything typed while the send was in flight.
    if (result.ok)
      setText((current) =>
        current === sent
          ? ""
          : current.startsWith(sent)
            ? current.slice(sent.length).trimStart()
            : current,
      );
    else setError(result.error);
  };

  return (
    <form
      className="px-4 pt-2 pb-3 shell:px-8 shell:pb-5"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      {blockedReason ? (
        <p className="mx-auto mb-1.5 w-full max-w-[720px] px-1 text-xs text-fg-3">
          {blockedReason}
        </p>
      ) : null}
      <div className="mx-auto w-full max-w-[720px] rounded-xl bg-popover px-3 py-2 ring-1 ring-line-strong focus-within:ring-2 focus-within:ring-ring">
        <textarea
          aria-label={placeholder}
          placeholder={placeholder}
          autoFocus={autoFocus}
          rows={1}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void send();
            }
          }}
          className="field-sizing-content block max-h-40 min-h-6 w-full resize-none bg-transparent text-[14px] leading-6 text-fg caret-fg outline-none placeholder:text-fg-3"
        />
        <div className="mt-1 flex items-center gap-2">
          {error ? (
            <p role="alert" className="min-w-0 flex-1 text-xs text-red-500">
              {error}
            </p>
          ) : null}
          <Button
            type="submit"
            variant="primary"
            size="icon"
            className="ml-auto"
            aria-label="Enviar mensagem"
            title="Enviar (Enter). Shift+Enter quebra a linha"
            disabled={!canSend}
          >
            <ArrowUp />
          </Button>
        </div>
      </div>
    </form>
  );
}
