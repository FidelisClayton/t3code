import type { MarkdownStepsDefinition } from "@t3tools/shared/markdownBlocks/markdownSteps";

import { cn } from "~/lib/utils";

import { Body, Card, Chip, Details, Plain, TONE, type Tone } from "./parts";

const OWNER = { user: "Você", agent: "Agente" };
const STATE: Record<string, { tone: Tone; label: string }> = {
  planned: { tone: "neutral", label: "Planejado" },
  pending: { tone: "info", label: "Pendente" },
  done: { tone: "ok", label: "Concluído" },
  blocked: { tone: "problem", label: "Bloqueado" },
  unverified: { tone: "warn", label: "Não verificado" },
};
// A step's marker is its number until the state needs attention.
const ICON_STATES = new Set(["done", "blocked", "unverified"]);

type Meta = { owner?: "user" | "agent" | undefined; state?: keyof typeof STATE | undefined };

function MetaChips({ owner, state }: Meta) {
  return (
    <span className="flex shrink-0 gap-1">
      {owner ? <Chip>{OWNER[owner]}</Chip> : null}
      {state ? <Chip tone={STATE[state]!.tone}>{STATE[state]!.label}</Chip> : null}
    </span>
  );
}

const Row = ({ label, ...meta }: Meta & { label: string }) => (
  <span className="flex items-baseline justify-between gap-2">
    <span className={cn("min-w-0", meta.state === "done" && "text-fg-2")}>{label}</span>
    <MetaChips {...meta} />
  </span>
);

/** Number badge, or the state's icon when it is done, blocked or unverified. */
function Marker({ index, state }: { index: number | null; state: Meta["state"] }) {
  const tone = state ? STATE[state]!.tone : "neutral";
  if (state && ICON_STATES.has(state)) {
    const Icon = TONE[tone].icon;
    return (
      <span aria-hidden className={cn("grid size-5 shrink-0 place-items-center", TONE[tone].text)}>
        <Icon className="size-4" />
      </span>
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-5 shrink-0 place-items-center rounded-full text-[11px] leading-none font-medium tabular-nums",
        state === "pending" ? "bg-accent-wash text-accent-ink" : "bg-hover text-fg-2",
      )}
    >
      {index ?? <span className="size-1 rounded-full bg-current" />}
    </span>
  );
}

export function Steps({ steps }: { steps: MarkdownStepsDefinition }) {
  const ordered = steps.ordered !== false;
  const List = ordered ? "ol" : "ul";
  const indent = steps.items.some((item) => item.detail);
  return (
    <Card title={steps.title} label={steps.title ?? "Passos"}>
      <List className="m-0 flex list-none flex-col gap-2 p-0">
        {steps.items.map((item, index) => (
          <li key={item.label} className="flex items-start gap-2">
            <span className="grid h-[1lh] shrink-0 place-items-center">
              <Marker index={ordered ? index + 1 : null} state={item.state} />
            </span>
            <div className="min-w-0 flex-1">
              {item.detail ? (
                <Details summary={<Row {...item} />}>
                  <Body text={item.detail} />
                </Details>
              ) : (
                <Plain indent={indent}>
                  <Row {...item} />
                </Plain>
              )}
              {item.parallel ? (
                <ul
                  className={cn(
                    "m-0 mbs-1.5 flex list-none flex-col gap-1 rounded-md bg-hover py-1.5 text-fg-2",
                    indent && "ms-5",
                  )}
                >
                  {item.parallel.map((sub) => (
                    <li key={sub.label} className="px-2">
                      <Row {...sub} />
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </li>
        ))}
      </List>
    </Card>
  );
}
