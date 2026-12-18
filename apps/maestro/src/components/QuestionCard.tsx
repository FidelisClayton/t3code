import { useState } from "react";

import { ReplyDraftButton } from "~/components/ReplyDraftButton";
import { Keys } from "~/components/parts";
import { Button } from "~/components/ui/button";
import { useShortcuts } from "~/lib/keys";
import { cn } from "~/lib/utils";
import type { CommandResult, ThreadRef } from "~/state/commands";
import {
  buildPendingUserInputAnswers,
  isPendingUserInputOptionSelected,
  setPendingUserInputCustomAnswer,
  togglePendingUserInputOptionSelection,
  type PendingUserInputAnswer,
  type PendingUserInputDraftAnswer,
  type ThreadPendingUserInput,
} from "~/state/thread";

const INTERACTIVE = 'button,a,[role^="menuitem"],input,textarea';
const SHORTCUTS = [
  { key: "1-9", label: "Escolher opção" },
  { key: "Enter", label: "Enviar" },
];

export function QuestionCard({
  request,
  onSubmit,
  variant = "inline",
  threadRef,
}: {
  request: ThreadPendingUserInput;
  onSubmit: (answers: Record<string, PendingUserInputAnswer>) => Promise<CommandResult>;
  /**
   * `page` (the Caixa) adds digit and Enter shortcuts for a single single-choice question; `dock`
   * does the same without its own frame, for the decision dock.
   */
  variant?: "inline" | "page" | "dock";
  /** Set where the reply composer for this thread is reachable: adds "Rascunhar resposta". */
  threadRef?: ThreadRef | undefined;
}) {
  const [index, setIndex] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, PendingUserInputDraftAnswer>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const total = request.questions.length;
  const question = request.questions[index];
  const draft = question ? drafts[question.id] : undefined;
  const isLast = index === total - 1;
  // Whether this question alone has a valid answer (an optional one may stay empty).
  const answered = question ? buildPendingUserInputAnswers([question], drafts) !== null : false;
  const optionValue = (option: { label: string; value?: string | undefined }) =>
    option.value ?? option.label;

  async function submit() {
    const answers = buildPendingUserInputAnswers(request.questions, drafts);
    if (!answers) return;
    setSubmitting(true);
    setError(null);
    const result = await onSubmit(answers);
    // On success the card stays, disabled, until the server removes the request.
    if (!result.ok) {
      setError(result.error);
      setSubmitting(false);
    }
  }

  // Digits only for one single-choice question; a stepper or checkboxes need the pointer.
  const keyed =
    variant !== "inline" &&
    request.responseCapability !== "not_resumable" &&
    total === 1 &&
    !question?.multiSelect &&
    !submitting;
  useShortcuts(
    (event) => {
      if (!keyed || !question || event.repeat || event.ctrlKey || event.metaKey || event.altKey)
        return;
      const option = /^[1-9]$/.test(event.key)
        ? question.options[Number(event.key) - 1]
        : undefined;
      if (option) {
        setDrafts((current) => ({
          ...current,
          [question.id]: togglePendingUserInputOptionSelection(
            question,
            current[question.id],
            optionValue(option),
          ),
        }));
      } else if (
        event.key === "Enter" &&
        answered &&
        !(event.target instanceof Element && event.target.closest(INTERACTIVE))
      ) {
        event.preventDefault();
        void submit();
      }
    },
    keyed ? SHORTCUTS : undefined,
  );

  if (!question) return null;
  const update = (next: PendingUserInputDraftAnswer) =>
    setDrafts((current) => ({ ...current, [question.id]: next }));

  return (
    <section
      role="region"
      aria-label="Pergunta do agente"
      className={cn(
        "flex flex-col gap-3",
        variant !== "dock" && "rounded-xl px-4 py-3 ring-1 ring-amber/40",
      )}
    >
      <p className="m-0 flex items-center justify-between text-xs font-medium text-amber-ink">
        <span>{question.header}</span>
        {total > 1 && (
          <span className="text-fg-3">
            {index + 1} de {total}
          </span>
        )}
      </p>
      <p className="m-0 text-[13px] font-medium">{question.question}</p>
      {question.multiSelect && question.minSelections && (
        <p className="m-0 text-xs text-fg-3">Escolha pelo menos {question.minSelections}.</p>
      )}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {question.options.map((option, optionIndex) => {
          const value = optionValue(option);
          const selected = isPendingUserInputOptionSelected(question, draft, value);
          return (
            <li key={value}>
              <button
                type="button"
                role={question.multiSelect ? "checkbox" : undefined}
                aria-checked={question.multiSelect ? selected : undefined}
                aria-pressed={question.multiSelect ? undefined : selected}
                disabled={submitting}
                onClick={() =>
                  update(togglePendingUserInputOptionSelection(question, draft, value))
                }
                className={cn(
                  "flex w-full flex-col gap-0.5 rounded-lg px-3 py-2 text-left text-[13px] ring-1 outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50",
                  selected ? "bg-accent-wash ring-accent/50" : "ring-line",
                )}
              >
                <span className="flex items-center gap-2 font-medium">
                  {keyed && <kbd>{optionIndex + 1}</kbd>}
                  {option.label}
                </span>
                <span className="text-xs text-fg-3">{option.description}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {question.allowCustomAnswer !== false && (
        <input
          type="text"
          aria-label="Outra resposta"
          placeholder="Ou escreva outra resposta"
          value={draft?.customAnswer ?? ""}
          disabled={submitting}
          onChange={(event) =>
            update(setPendingUserInputCustomAnswer(question, draft, event.target.value))
          }
          className="h-8 rounded-md bg-transparent px-2.5 text-[13px] ring-1 ring-line-strong outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
        />
      )}
      {error && (
        <p role="alert" className="m-0 text-xs text-del">
          {error}
        </p>
      )}
      {threadRef && request.responseCapability !== "not_resumable" && (
        <ReplyDraftButton threadRef={threadRef} />
      )}
      <div className="flex gap-2">
        {index > 0 && (
          <Button variant="outline" disabled={submitting} onClick={() => setIndex(index - 1)}>
            Voltar
          </Button>
        )}
        {isLast ? (
          <Button
            variant="primary"
            disabled={!answered || submitting}
            onClick={() => void submit()}
          >
            Enviar
            {variant === "dock" && <Keys combo="Enter" />}
          </Button>
        ) : (
          <Button variant="primary" disabled={!answered} onClick={() => setIndex(index + 1)}>
            Próxima
          </Button>
        )}
      </div>
    </section>
  );
}
