import {
  factToneCounts,
  type MarkdownFactsDefinition,
} from "@t3tools/shared/markdownBlocks/markdownFacts";

import { cn } from "~/lib/utils";

import { Body, Card, Chip, Details, Plain, TONE, ToneIcon } from "./parts";

const TONE_LABEL = { problem: "problemas", warn: "alertas", ok: "ok", info: "informações" };

type Item = MarkdownFactsDefinition["items"][number];

/** The first fact leads: tinted surface, title on its own line. The rest are compact rows. */
function Fact({ item, lead, indent }: { item: Item; lead: boolean; indent: boolean }) {
  const tone = item.tone ?? "neutral";
  const head = (
    <span className="flex items-start gap-2">
      <ToneIcon tone={tone} />
      <span className="min-w-0">
        <span className={cn("font-medium", lead && "text-sm font-semibold")}>{item.title}</span>
        <span className={cn(lead ? "block text-fg-2" : "text-fg-2")}>
          {lead ? "" : " · "}
          {item.brief}
        </span>
      </span>
    </span>
  );
  const content = item.details ? (
    <Details summary={head}>
      <Body text={item.details} />
    </Details>
  ) : indent ? (
    <Plain>{head}</Plain>
  ) : (
    head
  );
  return <li className={cn(lead && cn("rounded-lg px-2.5 py-2", TONE[tone].soft))}>{content}</li>;
}

export function Facts({ facts }: { facts: MarkdownFactsDefinition }) {
  const counts = factToneCounts(facts.items);
  return (
    <Card title={facts.title} label={facts.title ?? "Fatos"}>
      {counts.length > 0 ? (
        <p className="m-0 flex flex-wrap gap-1.5">
          {counts.map(({ tone, count }) => (
            <Chip key={tone} tone={tone}>
              {count} {TONE_LABEL[tone]}
            </Chip>
          ))}
        </p>
      ) : null}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {facts.items.map((item, index) => (
          <Fact
            key={item.title}
            item={item}
            lead={index === 0 && facts.items.length > 1}
            indent={facts.items.some((other) => other.details)}
          />
        ))}
      </ul>
    </Card>
  );
}
