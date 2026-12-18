import { Tooltip } from "@base-ui/react/tooltip";
import { withAssistantCitationComment } from "@t3tools/shared/assistantCitations";
import { choiceRows } from "@t3tools/shared/markdownBlocks/markdownChoiceDraft";
import type { MarkdownChoice } from "@t3tools/shared/markdownBlocks/markdownChoiceHref";
import { Check } from "lucide-react";
import { use, type ComponentProps, type ReactNode } from "react";

import { selectorForElement } from "~/lib/citation";
import { cn } from "~/lib/utils";
import {
  applyChoiceUpdate,
  draftKey,
  useComposerDraft,
  useSetComposerDraft,
} from "~/state/composerDraft";

import { AnswersContext, useMessageSource } from "./context";

/**
 * A choice's state is its row in the composer draft: selecting writes the row, a single choice
 * replaces the group's other row, and deselecting removes it.
 */
export function useChoice(choice: MarkdownChoice) {
  const { environmentId, threadId, messageId } = useMessageSource();
  const source = { environmentId, threadId, messageId };
  const key = `${choice.group}/${choice.value}`;
  const draft = draftKey(source);
  const drafted = choiceRows(useComposerDraft(draft).answers, source).some(
    (row) => row.selected && row.key === key,
  );
  // A sent reply settles the choice: its group is locked, and a single group has one pick.
  const sent = use(AnswersContext).get(messageId)?.picked;
  const group = `${choice.group}/`;
  const selected = drafted || sent?.has(key) === true;
  const locked =
    sent !== undefined &&
    (choice.mode === "single" ? [...sent].some((k) => k.startsWith(group)) : sent.has(key));
  const setDraft = useSetComposerDraft(draft);
  const set = (target: HTMLElement, select: boolean, comment?: string) => {
    const selector = selectorForElement(target);
    if (!selector) return;
    setDraft(
      applyChoiceUpdate({
        source,
        changes: [
          {
            key,
            mode: choice.mode,
            selected: select,
            citation: withAssistantCitationComment(
              { version: 1, ...source, ...selector },
              comment ?? "",
            ),
            ...(comment === undefined ? {} : { noteChanged: true }),
          },
        ],
      }),
    );
  };
  return { selected, locked, set };
}

type ButtonProps = Omit<ComponentProps<"button">, "onClick">;

/** A pressable that toggles its choice; `onActivate` takes over the click (see "Algo diferente…"). */
export function ChoiceButton({
  choice,
  onActivate,
  children,
  className,
  ...rest
}: ButtonProps & {
  choice: MarkdownChoice;
  onActivate?: (target: HTMLButtonElement, selected: boolean) => void;
}) {
  const { selected, locked, set } = useChoice(choice);
  return (
    <button
      type="button"
      disabled={locked}
      aria-pressed={selected}
      onClick={(event) =>
        onActivate ? onActivate(event.currentTarget, selected) : set(event.currentTarget, !selected)
      }
      className={cn(
        "cursor-default outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring active:opacity-70",
        className,
      )}
      {...rest}
    >
      {selected ? <Check aria-hidden className="me-1 inline size-3 align-[-0.1em]" /> : null}
      {children}
    </button>
  );
}

/** A `choice:` / `choices:` link in prose. The link's title shows on hover. */
export function ChoiceLink({
  choice,
  title,
  children,
}: {
  choice: MarkdownChoice;
  title: string | undefined;
  children: ReactNode;
}) {
  const button = (
    <ChoiceButton
      choice={choice}
      className="min-h-0! rounded-sm px-0.5 text-accent-ink underline decoration-dotted underline-offset-2 motion-safe:transition-colors motion-safe:duration-150 aria-pressed:bg-accent-wash aria-pressed:font-medium aria-pressed:decoration-solid [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent-wash"
    >
      {children}
    </ChoiceButton>
  );
  if (!title) return button;
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={button} />
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={6}>
          <Tooltip.Popup className="z-50 max-w-xs rounded-md bg-popover px-2 py-1 text-xs shadow-[var(--shadow-pop)] ring-1 ring-line-strong">
            {title}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
