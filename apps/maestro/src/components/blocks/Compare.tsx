import { parseMarkdownChoiceHref } from "@t3tools/shared/markdownBlocks/markdownChoiceHref";
import type { MarkdownCompareDefinition } from "@t3tools/shared/markdownBlocks/markdownCompare";

import { ChoiceButton } from "./Choice";
import { Card } from "./parts";

type Option = MarkdownCompareDefinition["options"][number];

function OptionCard({
  option,
  attributes,
}: {
  option: Option;
  attributes: MarkdownCompareDefinition["attributes"];
}) {
  const choice = option.choice ? parseMarkdownChoiceHref(`choice:${option.choice}`) : null;
  return (
    <li className="relative flex flex-col gap-1 rounded-md border border-line p-2 has-aria-pressed:border-accent has-aria-pressed:bg-accent-wash">
      <h5 className="m-0 text-[13px] font-semibold">
        {choice ? (
          // The button's pseudo-element stretches over the card, so the whole card selects.
          <ChoiceButton choice={choice} className="text-start after:absolute after:inset-0">
            {option.title}
          </ChoiceButton>
        ) : (
          option.title
        )}
      </h5>
      {option.summary ? <p className="m-0 text-fg-2">{option.summary}</p> : null}
      <dl className="m-0 flex flex-col gap-1">
        {attributes.flatMap((attribute) => {
          const value = option.values[attribute.id];
          return value === undefined
            ? []
            : [
                <div key={attribute.id}>
                  <dt className="text-xs text-fg-3">{attribute.label}</dt>
                  <dd className="m-0">{value}</dd>
                </div>,
              ];
        })}
      </dl>
      {option.recommended ? (
        <p className="m-0 text-xs text-accent-ink">Recomendado: {option.recommended}</p>
      ) : null}
    </li>
  );
}

export function Compare({ compare }: { compare: MarkdownCompareDefinition }) {
  return (
    <Card title={compare.title} label="Comparação" className="max-w-3xl">
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-2 p-0">
        {compare.options.map((option) => (
          <OptionCard key={option.id} option={option} attributes={compare.attributes} />
        ))}
      </ul>
    </Card>
  );
}
