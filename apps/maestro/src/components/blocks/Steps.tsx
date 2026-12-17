import type { MarkdownStepsDefinition } from "@t3tools/shared/markdownBlocks/markdownSteps";

import { Body, Card, Chip, Details, type Tone } from "./parts";

const OWNER = { user: "Você", agent: "Agente" };
const STATE: Record<string, { tone: Tone; label: string }> = {
  planned: { tone: "neutral", label: "Planejado" },
  pending: { tone: "info", label: "Pendente" },
  done: { tone: "ok", label: "Concluído" },
  blocked: { tone: "problem", label: "Bloqueado" },
  unverified: { tone: "warn", label: "Não verificado" },
};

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
    <span className="min-w-0">{label}</span>
    <MetaChips {...meta} />
  </span>
);

export function Steps({ steps }: { steps: MarkdownStepsDefinition }) {
  const List = steps.ordered === false ? "ul" : "ol";
  return (
    <Card title={steps.title} label={steps.title ?? "Passos"}>
      <List
        className={`m-0 flex flex-col gap-1.5 ps-5 ${steps.ordered === false ? "list-disc" : "list-decimal"}`}
      >
        {steps.items.map((item) => (
          <li key={item.label}>
            {item.detail ? (
              <Details summary={<Row {...item} />}>
                <Body text={item.detail} />
              </Details>
            ) : (
              <Row {...item} />
            )}
            {item.parallel ? (
              <ul className="m-0 mbs-1 flex list-none flex-col gap-1 p-0 text-fg-2">
                {item.parallel.map((sub) => (
                  <li key={sub.label}>
                    <Row {...sub} />
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </List>
    </Card>
  );
}
