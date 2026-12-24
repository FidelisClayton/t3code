import type { MessageId } from "@t3tools/contracts/baseSchemas";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { useGT } from "gt-react";
import { useId, type ReactNode } from "react";
import { cn } from "~/lib/utils";
import { MarkdownPickedContext, useMarkdownAnswer } from "./MarkdownAnswers";
import {
  nextActionsWithOther,
  type MarkdownNextDefinition,
} from "@t3tools/shared/markdownBlocks/markdownNext";

type Item = MarkdownNextDefinition["items"][number];

// Actions render as inline choice links so they share MarkdownChoices' selection and draft path;
// this wrapper only restyles the generated choice buttons as buttons.
const actionStyles =
  "[&_p]:m-0 [&_p]:flex [&_p]:flex-wrap [&_p]:items-center [&_p]:gap-2 [&_button[role]]:inline-flex [&_button[role]]:min-h-8 [&_button[role]]:items-center [&_button[role]]:rounded-lg [&_button[role]]:border [&_button[role]]:border-input [&_button[role]]:bg-popover [&_button[role]]:px-3 [&_button[role]]:text-sm [&_button[role]]:font-medium [&_button[role]]:no-underline [&_button[role]]:shadow-xs/5 [&_button[role]_svg]:hidden [&_button[data-picked]_svg]:inline! [&_button[data-picked]]:ring-2 [&_button[data-picked]]:ring-inset [&_button[data-picked]]:ring-ring [&_button[role]]:hover:bg-accent/50 [&_button[role][aria-checked=true]]:ring-2 [&_button[role][aria-checked=true]]:ring-inset [&_button[role][aria-checked=true]]:ring-ring [&_strong]:font-normal [&_strong_button[role]]:border-primary [&_strong_button[role]]:bg-primary [&_strong_button[role]]:text-primary-foreground! [&_strong_button[role]]:hover:bg-primary/90" +
  // Tailwind reads `_` as a space; String.raw keeps the `\_` escape identical in source and class.
  String.raw` [&_button[data-choice-value=\_other]]:text-muted-foreground`;
const answeredActionStyles =
  "[&_strong_button[role]]:border-input [&_strong_button[role]]:bg-popover [&_strong_button[role]]:text-foreground! [&_strong_button[role]]:hover:bg-accent/50";
const pickedActionStyles =
  "[&_button[role][data-picked]]:border-success! [&_button[role][data-picked]]:bg-success/10! [&_button[role][data-picked]]:text-success-foreground! [&_button[role][data-picked]]:ring-0! [&_button[role]:not([data-picked])]:opacity-55";
const isDangerous = (item: Item) =>
  item.danger === true || item.actions?.some((action) => action.danger) === true;
const dangerActionStyles =
  "[&_strong_button[role]]:border-destructive [&_strong_button[role]]:bg-destructive [&_strong_button[role]]:hover:bg-destructive/90 [&_strong_button[role]]:text-white!";

export function useNextTypeLabels() {
  const gt = useGT();
  return {
    test: gt({ context: "type of action the user has to do" })`Test`,
    decide: gt({ context: "type of action the user has to do" })`Decide`,
    review: gt({ context: "type of action the user has to do" })`Review`,
    approve: gt({ context: "type of action the user has to do" })`Approve`,
    unblock: gt({ context: "type of action the user has to do" })`Unblock`,
  };
}

const NO_PICKED: ReadonlySet<string> = new Set();
const escapeLabel = (label: string) => label.replace(/\s+/g, " ").replace(/[\\[\]`*_<>&]/g, "\\$&");

export function MarkdownNextBlock({
  next,
  messageId,
  renderMarkdown,
}: {
  next: MarkdownNextDefinition;
  messageId?: MessageId | undefined;
  renderMarkdown: (body: string, namedReferences?: boolean, sourceChoices?: boolean) => ReactNode;
}) {
  const gt = useGT();
  const answer = useMarkdownAnswer(messageId);
  // A reply that ignores the card's buttons leaves it open; the composer tray still lists it.
  const otherLabel = gt`Something else…`;
  const actionsOf = (item: Item) => nextActionsWithOther(item, otherLabel);
  const choices = next.items.flatMap((item) => actionsOf(item).map((action) => action.choice));
  const answered =
    answer !== undefined &&
    (choices.length === 0 || choices.some((choice) => answer.picked.has(choice)));
  const pickedLabel = (item: Item) =>
    actionsOf(item).find((action) => answer?.picked.has(action.choice))?.label;
  const counted = next.items.filter((item) => item.actions?.length);
  const done = counted.filter(pickedLabel).length;
  const complete = done === counted.length;
  const accordion = useId();
  const multiple = next.items.length > 1;
  const typeLabels = useNextTypeLabels();
  const head = (item: Item) => {
    const label = pickedLabel(item);
    const muted = answered && (label !== undefined || !item.actions?.length);
    return (
      <>
        <span className="mt-0.5 min-w-16 shrink-0 whitespace-nowrap text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
          {typeLabels[item.type]}
        </span>
        <span
          className={cn(
            "min-w-0 flex-1 [&_p]:m-0",
            muted ? "text-muted-foreground" : "font-medium",
            multiple &&
              "[&_p]:truncate group-open/item:[&_p]:overflow-visible group-open/item:[&_p]:whitespace-normal",
          )}
        >
          {renderMarkdown(item.ask, undefined, false)}
        </span>
        {answered && item.actions?.length ? (
          label !== undefined ? (
            <span className="mt-px inline-flex max-w-[45%] shrink-0 items-center gap-1 rounded-md border border-success/40 bg-success/10 px-2 py-0.5 text-xs font-semibold text-success-foreground">
              <CheckIcon className="size-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{label}</span>
            </span>
          ) : (
            <span className="mt-px shrink-0 rounded-md border border-dashed border-warning px-2 py-0.5 text-xs font-semibold text-warning-foreground">
              {gt({ context: "chip on a next card item with no choice picked" })`No answer`}
            </span>
          )
        ) : null}
      </>
    );
  };
  const body = (item: Item) => (
    <div className="flex flex-col gap-3 px-3 pb-3">
      {item.details ? (
        <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-muted-foreground [&_p]:m-0">
          {renderMarkdown(item.details)}
        </div>
      ) : null}
      {item.actions?.length ? (
        <MarkdownPickedContext value={answer?.picked ?? NO_PICKED}>
          <div
            className={cn(
              actionStyles,
              answered && pickedLabel(item) !== undefined
                ? [answeredActionStyles, pickedActionStyles]
                : isDangerous(item) && dangerActionStyles,
            )}
          >
            {renderMarkdown(
              actionsOf(item)
                .map((action) => {
                  const link = `[${escapeLabel(action.label)}](choice:${action.choice})`;
                  return action.primary ? `**${link}**` : link;
                })
                .join(" "),
            )}
          </div>
        </MarkdownPickedContext>
      ) : null}
    </div>
  );
  return (
    <div
      className={cn(
        "my-2 overflow-hidden rounded-xl border bg-card text-sm text-card-foreground",
        !answered && "border-border",
        answered && (complete ? "border-success/40" : "border-warning/40"),
      )}
    >
      <div
        className={cn(
          "flex items-center gap-2 border-b px-3 py-2 text-xs font-semibold uppercase tracking-wide",
          !answered && "border-border text-muted-foreground",
          answered && complete && "border-success/30 bg-success/8 text-success-foreground",
          answered && !complete && "border-warning/30 bg-warning/8 text-warning-foreground",
        )}
      >
        {!answered ? (
          <span className="size-2 rounded-full bg-primary" aria-hidden="true" />
        ) : complete ? (
          <span
            className="grid size-4 place-items-center rounded-full bg-success text-white"
            aria-hidden="true"
          >
            <CheckIcon className="size-[11px]" strokeWidth={3} />
          </span>
        ) : (
          <span className="flex gap-1" aria-hidden="true">
            {counted.map((item, index) => (
              <span
                // oxlint-disable-next-line react/no-array-index-key -- Each immutable card remounts when its source changes.
                key={index}
                className={cn(
                  "size-2 rounded-full",
                  pickedLabel(item) !== undefined
                    ? "bg-success"
                    : "border border-dashed border-warning",
                )}
              />
            ))}
          </span>
        )}
        {!answered
          ? gt`Next for you`
          : complete
            ? gt`Answered`
            : gt({
                context: "progress on a next card whose items are partly answered",
              })`${{ done }} of ${{ total: counted.length }} answered`}
        {multiple && (!answered || complete) ? (
          <span
            className={cn(
              "ms-auto rounded-full px-2 py-0.5 tabular-nums",
              !answered && "bg-muted text-foreground",
              answered && "bg-success/15",
            )}
          >
            {next.items.length}
          </span>
        ) : null}
      </div>
      {next.items.map((item, index) => {
        const danger = isDangerous(item) && "border-s-2 border-s-destructive bg-destructive/4";
        return multiple ? (
          <details
            // oxlint-disable-next-line react/no-array-index-key -- Each immutable card remounts when its source changes.
            key={index}
            name={accordion}
            open={!answered && index === 0}
            className={cn("group/item border-b border-border last:border-b-0", danger)}
          >
            <summary className="flex cursor-pointer list-none items-start gap-2 px-3 py-2.5 [&::-webkit-details-marker]:hidden">
              {head(item)}
              <ChevronDownIcon
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-open/item:rotate-180"
              />
            </summary>
            {body(item)}
          </details>
        ) : (
          // oxlint-disable-next-line react/no-array-index-key -- Each immutable card remounts when its source changes.
          <div key={index} className={danger || undefined}>
            <div className="flex items-start gap-2 px-3 py-2.5">{head(item)}</div>
            {body(item)}
          </div>
        );
      })}
    </div>
  );
}
