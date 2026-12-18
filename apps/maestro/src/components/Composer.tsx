import { ArrowUp, X } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { ThreadSetupChips } from "~/components/composer/ThreadSetupChips";
import { Button } from "~/components/ui/button";
import type { CommandResult, ThreadRef } from "~/state/commands";
import {
  answerRows,
  draftKey,
  draftPayload,
  removeAnswerRow,
  useComposerDraft,
  useSetComposerDraft,
} from "~/state/composerDraft";

export function Composer(props: {
  onSubmit: (text: string) => Promise<CommandResult<unknown>>;
  blockedReason?: string | null;
  placeholder?: string;
  autoFocus?: boolean;
  /** Keeps the draft per thread, and lets the thread's chat blocks add answers to it. */
  threadRef?: ThreadRef;
  /** The footer's pickers. A thread's composer shows how the thread runs when none are given. */
  controls?: ReactNode;
}) {
  const {
    onSubmit,
    blockedReason,
    placeholder = "Escreva uma mensagem",
    autoFocus,
    threadRef,
    controls,
  } = props;
  const localKey = useId();
  const key = threadRef ? draftKey(threadRef) : localKey;
  const draft = useComposerDraft(key);
  const setDraft = useSetComposerDraft(key);
  const { text, answers } = draft;
  const setText = (update: (current: string) => string) =>
    setDraft((current) => ({ ...current, text: update(current.text) }));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canSend = draftPayload(draft) !== "" && !sending && !blockedReason;

  const send = async () => {
    if (!canSend) return;
    setSending(true);
    setError(null);
    const sent = text;
    const sentAnswers = answers;
    const result = await onSubmit(draftPayload(draft));
    setSending(false);
    // Keep anything typed or picked while the send was in flight.
    if (result.ok) {
      setText((current) =>
        current === sent
          ? ""
          : current.startsWith(sent)
            ? current.slice(sent.length).trimStart()
            : current,
      );
      setDraft((current) =>
        current.answers === sentAnswers ? { ...current, answers: "" } : current,
      );
    } else setError(result.error);
  };

  return (
    <form
      className="chat-pad pt-2 pb-4"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      {blockedReason ? (
        <p className="chat-col mb-1.5 px-1 text-xs text-fg-3">{blockedReason}</p>
      ) : null}
      <div className="chat-col rounded-xl bg-popover px-3 pt-3 pb-2 ring-1 ring-line-strong focus-within:ring-2 focus-within:ring-ring">
        {answerRows(answers).length ? (
          <ul className="m-0 mb-1.5 flex list-none flex-wrap gap-1.5 p-0" aria-label="Respostas">
            {answerRows(answers).map(({ index, selected, citation }) => (
              <li
                key={index}
                className="flex max-w-full items-center gap-1 rounded-md bg-accent-wash ps-2 text-xs text-accent-ink"
              >
                <span className="min-w-0 truncate">
                  {selected ? "Selecionado" : "Comentário"}: {citation.text}
                  {citation.comment ? ` · “${citation.comment}”` : ""}
                </span>
                <Button
                  size="icon"
                  className="size-5"
                  aria-label={`Remover ${citation.text}`}
                  onClick={() =>
                    setDraft((c) => ({ ...c, answers: removeAnswerRow(c.answers, index) }))
                  }
                >
                  <X className="size-3" />
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        <textarea
          aria-label={placeholder}
          placeholder={placeholder}
          autoFocus={autoFocus}
          rows={1}
          value={text}
          onChange={(event) => {
            const value = event.target.value;
            setText(() => value);
          }}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing &&
              !window.matchMedia("(pointer: coarse)").matches
            ) {
              event.preventDefault();
              void send();
            }
          }}
          className="field-sizing-content block max-h-40 min-h-6 w-full resize-none bg-transparent text-[14px] leading-6 text-fg caret-fg outline-none placeholder:text-fg-3"
        />
        {error ? (
          <p role="alert" className="mt-1 mb-0 text-xs text-del">
            {error}
          </p>
        ) : null}
        <div className="mt-2 flex items-end gap-2">
          <div className="-ms-2 flex min-w-0 flex-1 flex-wrap items-center gap-0.5">
            {controls ?? (threadRef ? <ThreadSetupChips threadRef={threadRef} /> : null)}
          </div>
          <Button
            type="submit"
            variant="primary"
            size="icon"
            className="ms-auto"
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
