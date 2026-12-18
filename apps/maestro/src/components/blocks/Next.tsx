import {
  nextActionsWithOther,
  NEXT_OTHER_VALUE,
  type MarkdownNextDefinition,
} from "@t3tools/shared/markdownBlocks/markdownNext";
import { parseMarkdownChoiceHref } from "@t3tools/shared/markdownBlocks/markdownChoiceHref";
import { Check, CircleCheck, Inbox, TriangleAlert } from "lucide-react";
import { use, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";

import { ChoiceButton, useChoice } from "./Choice";
import { AnswersContext, useMessageSource } from "./context";
import { Body, Card, Chip, Details } from "./parts";

type Item = MarkdownNextDefinition["items"][number];
type Action = ReturnType<typeof nextActionsWithOther>[number];

const OTHER_LABEL = "Algo diferente…";
const TYPE = {
  test: "Testar",
  decide: "Decidir",
  review: "Revisar",
  approve: "Aprovar",
  unblock: "Desbloquear",
};
const NO_PICKED: ReadonlySet<string> = new Set();

const HOVER = "[@media(hover:hover)_and_(pointer:fine)]:hover";
const ACTION = `inline-flex min-h-8 items-center rounded-md border border-line-strong bg-surface px-3 text-[13px] font-medium text-fg motion-safe:transition-[transform,background-color,border-color] motion-safe:duration-150 active:scale-[0.97] active:bg-selected ${HOVER}:bg-hover ${HOVER}:border-fg-3`;
const PRIMARY = `border-accent bg-accent text-on-accent active:bg-[color-mix(in_oklch,var(--accent),var(--fg)_24%)] ${HOVER}:border-accent ${HOVER}:bg-[color-mix(in_oklch,var(--accent),var(--fg)_12%)]`;
const DANGER = `border-del/50 bg-del/10 text-del active:bg-del/20 ${HOVER}:border-del ${HOVER}:bg-del/15`;
const PICKED = `border-working bg-working/10 text-working ${HOVER}:border-working ${HOVER}:bg-working/15`;
const isDangerous = (item: Item) =>
  item.danger === true || item.actions?.some((action) => action.danger) === true;

/** "Algo diferente…": selecting it asks for a comment first, saved with the choice. */
function OtherAction({ action, picked }: { action: Action; picked: boolean }) {
  const choice = parseMarkdownChoiceHref(`choice:${action.choice}`)!;
  const { set } = useChoice(choice);
  const target = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState("");
  const close = () => setOpen(false);
  return (
    <>
      <ChoiceButton
        choice={choice}
        className={cn(ACTION, "text-fg-2", picked && PICKED)}
        onActivate={(button, selected) => {
          target.current = button;
          if (selected) set(button, false);
          else setOpen(true);
        }}
      >
        {action.label}
      </ChoiceButton>
      {open ? (
        <form
          data-citation-ignore
          className="flex basis-full flex-col gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            if (target.current) set(target.current, true, comment);
            setComment("");
            close();
          }}
        >
          <textarea
            autoFocus
            rows={2}
            aria-label="Comentário"
            placeholder="Conte o que você prefere"
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") close();
            }}
            className="resize-none rounded-md bg-window p-2 text-[13px] text-fg outline-none ring-1 ring-line-strong placeholder:text-fg-3 focus-visible:ring-2 focus-visible:ring-ring"
          />
          <span className="flex gap-1.5">
            <Button type="submit" variant="primary">
              Salvar
            </Button>
            <Button type="button" onClick={close}>
              Cancelar
            </Button>
          </span>
        </form>
      ) : null}
    </>
  );
}

function ItemView({
  item,
  picked,
  answered,
}: {
  item: Item;
  picked: ReadonlySet<string>;
  /** The item's pick is sent: its head chip says which, so the locked actions go away. */
  answered: boolean;
}) {
  const actions = nextActionsWithOther(item, OTHER_LABEL);
  const danger = isDangerous(item);
  return (
    <div className="flex flex-col gap-2">
      {item.details ? (
        <Details summary={<span className="text-fg-3">Detalhes</span>}>
          <Body text={item.details} />
        </Details>
      ) : null}
      {actions.length && !answered ? (
        <div className="flex flex-wrap items-center gap-2">
          {actions.map((action) => {
            const choice = parseMarkdownChoiceHref(`choice:${action.choice}`)!;
            const isPicked = picked.has(action.choice);
            return choice.value === NEXT_OTHER_VALUE ? (
              <OtherAction key={action.choice} action={action} picked={isPicked} />
            ) : (
              <ChoiceButton
                key={action.choice}
                choice={choice}
                className={cn(
                  ACTION,
                  action.primary && (danger ? DANGER : PRIMARY),
                  action.danger && DANGER,
                  isPicked && PICKED,
                )}
              >
                {action.label}
              </ChoiceButton>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

export function Next({ next }: { next: MarkdownNextDefinition }) {
  const { messageId } = useMessageSource();
  const answer = use(AnswersContext).get(messageId);
  const picked = answer?.picked ?? NO_PICKED;
  const actionsOf = (item: Item) => nextActionsWithOther(item, OTHER_LABEL);
  const choices = next.items.flatMap((item) => actionsOf(item).map((action) => action.choice));
  const answered =
    answer !== undefined && (choices.length === 0 || choices.some((c) => picked.has(c)));
  const pickedLabel = (item: Item) => actionsOf(item).find((a) => picked.has(a.choice))?.label;
  const counted = next.items.filter((item) => item.actions?.length);
  const done = counted.filter(pickedLabel).length;
  const complete = done === counted.length;
  const multiple = next.items.length > 1;
  const head = (item: Item) => {
    const label = pickedLabel(item);
    return (
      <span className="flex items-start gap-2">
        <Chip tone={isDangerous(item) ? "problem" : "neutral"}>
          {isDangerous(item) ? <TriangleAlert aria-hidden className="size-3" /> : null}
          {TYPE[item.type]}
        </Chip>
        <span className={cn("min-w-0 flex-1", answered && label !== undefined && "text-fg-2")}>
          <Body text={item.ask} />
        </span>
        {answered && item.actions?.length ? (
          label !== undefined ? (
            <Chip tone="ok">
              <Check aria-hidden className="size-3" />
              {label}
            </Chip>
          ) : (
            <Chip tone="warn">Sem resposta</Chip>
          )
        ) : null}
      </span>
    );
  };
  return (
    <Card label="Próximos passos" className={cn(answered && "border-line bg-hover")}>
      <p
        className={cn(
          "m-0 flex w-fit items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium",
          !answered
            ? "bg-accent-wash text-accent-ink"
            : complete
              ? "bg-working/10 text-working"
              : "bg-amber-wash text-amber-ink",
        )}
      >
        {!answered ? (
          <Inbox aria-hidden className="size-3.5" />
        ) : (
          <CircleCheck aria-hidden className="size-3.5" />
        )}
        {!answered
          ? "Para você"
          : complete
            ? "Respondido"
            : `${done} de ${counted.length} respondidos`}
      </p>
      <div className="flex flex-col divide-y divide-line">
        {next.items.map((item, index) => (
          <div
            // oxlint-disable-next-line react/no-array-index-key -- the card is immutable for its source
            key={index}
            className={cn(
              "flex flex-col gap-2 py-2.5 first:pbs-0 last:pbe-0",
              isDangerous(item) && "rounded-lg bg-del/5 px-2.5 ring-1 ring-del/20",
            )}
          >
            {multiple ? (
              <Details summary={head(item)} open={!answered && index === 0}>
                <ItemView item={item} picked={picked} answered={pickedLabel(item) !== undefined} />
              </Details>
            ) : (
              <>
                {head(item)}
                <ItemView item={item} picked={picked} answered={pickedLabel(item) !== undefined} />
              </>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}
