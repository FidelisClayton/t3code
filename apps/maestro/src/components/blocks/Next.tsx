import {
  nextActionsWithOther,
  NEXT_OTHER_VALUE,
  type MarkdownNextDefinition,
} from "@t3tools/shared/markdownBlocks/markdownNext";
import { parseMarkdownChoiceHref } from "@t3tools/shared/markdownBlocks/markdownChoiceHref";
import { Check } from "lucide-react";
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

const ACTION =
  "inline-flex min-h-7 items-center rounded-md border border-line-strong px-2.5 text-[13px] font-medium text-fg aria-pressed:border-accent aria-pressed:ring-1 aria-pressed:ring-accent [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover";
const PRIMARY =
  "border-accent bg-accent text-on-accent [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent";
const DANGER =
  "border-del bg-del text-on-accent [@media(hover:hover)_and_(pointer:fine)]:hover:bg-del";
const PICKED = "border-working bg-working/10 text-working";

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
            className="resize-none rounded-md bg-hover p-2 text-[13px] text-fg outline-none ring-1 ring-line-strong placeholder:text-fg-3 focus-visible:ring-2 focus-visible:ring-ring"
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

function ItemView({ item, picked }: { item: Item; picked: ReadonlySet<string> }) {
  const actions = nextActionsWithOther(item, OTHER_LABEL);
  const danger = isDangerous(item);
  return (
    <div className="flex flex-col gap-2">
      {item.details ? (
        <Details summary={<span className="text-fg-3">Detalhes</span>}>
          <Body text={item.details} />
        </Details>
      ) : null}
      {actions.length ? (
        <div className="flex flex-wrap items-center gap-1.5">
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
        <span className="mt-0.5 w-20 shrink-0 text-[11px] font-semibold tracking-wide text-fg-3 uppercase">
          {TYPE[item.type]}
        </span>
        <span className={cn("min-w-0 flex-1", answered && label !== undefined && "text-fg-2")}>
          <Body text={item.ask} />
        </span>
        {answered && item.actions?.length ? (
          label !== undefined ? (
            <Chip tone="ok">
              <Check aria-hidden className="me-1 inline size-3 align-[-0.1em]" />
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
    <Card label="Próximos passos">
      <p
        className={cn(
          "m-0 text-[11px] font-semibold tracking-wide uppercase",
          !answered ? "text-accent-ink" : complete ? "text-working" : "text-amber-ink",
        )}
      >
        {!answered
          ? "Para você"
          : complete
            ? "Respondido"
            : `${done} de ${counted.length} respondidos`}
      </p>
      {next.items.map((item, index) => (
        <div
          // oxlint-disable-next-line react/no-array-index-key -- the card is immutable for its source
          key={index}
          className={cn("flex flex-col gap-2", isDangerous(item) && "border-s-2 border-del ps-2")}
        >
          {multiple ? (
            <Details summary={head(item)} open={!answered && index === 0}>
              <ItemView item={item} picked={picked} />
            </Details>
          ) : (
            <>
              {head(item)}
              <ItemView item={item} picked={picked} />
            </>
          )}
        </div>
      ))}
    </Card>
  );
}
