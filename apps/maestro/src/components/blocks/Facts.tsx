import {
  factToneCounts,
  type MarkdownFactsDefinition,
} from "@t3tools/shared/markdownBlocks/markdownFacts";

import { Body, Card, Details, Dot, TONE } from "./parts";

const TONE_LABEL = { problem: "problemas", warn: "alertas", ok: "ok", info: "informações" };

export function Facts({ facts }: { facts: MarkdownFactsDefinition }) {
  const counts = factToneCounts(facts.items);
  return (
    <Card title={facts.title} label={facts.title ?? "Fatos"}>
      {counts.length > 0 ? (
        <p className="m-0 flex flex-wrap gap-x-3 text-xs text-fg-3">
          {counts.map(({ tone, count }) => (
            <span key={tone} className={TONE[tone].text}>
              {count} {TONE_LABEL[tone]}
            </span>
          ))}
        </p>
      ) : null}
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {facts.items.map((item) => {
          const head = (
            <span className="flex items-start gap-2">
              <Dot tone={item.tone ?? "neutral"} />
              <span className="min-w-0">
                <span className="font-medium">{item.title}</span>
                <span className="text-fg-2"> · {item.brief}</span>
              </span>
            </span>
          );
          return (
            <li key={item.title}>
              {item.details ? (
                <Details summary={head}>
                  <Body text={item.details} />
                </Details>
              ) : (
                head
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
