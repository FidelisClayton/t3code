import { parseMarkdownChoiceHref } from "@t3tools/shared/markdownBlocks/markdownChoiceHref";
import type { MarkdownCompareDefinition } from "@t3tools/shared/markdownBlocks/markdownCompare";

import { Star } from "lucide-react";

import { cn } from "~/lib/utils";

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
    <li
      className={cn(
        "relative flex flex-col gap-1.5 rounded-lg border bg-surface p-2.5 has-aria-pressed:border-accent has-aria-pressed:bg-accent-wash has-aria-pressed:ring-1 has-aria-pressed:ring-accent active:has-aria-pressed:bg-accent-wash",
        option.recommended && !choice ? "border-accent/40" : "border-line",
        choice &&
          "has-[button:active]:bg-selected [@media(hover:hover)_and_(pointer:fine)]:has-[button:hover]:border-line-strong [@media(hover:hover)_and_(pointer:fine)]:has-[button:hover]:bg-hover",
      )}
    >
      <h5 className="m-0 text-sm leading-snug font-semibold">
        {choice ? (
          // The button's pseudo-element stretches over the card, so the whole card selects.
          <ChoiceButton
            choice={choice}
            className="text-start after:absolute after:inset-0 after:rounded-lg"
          >
            {option.title}
          </ChoiceButton>
        ) : (
          option.title
        )}
      </h5>
      {option.summary ? <p className="m-0 text-fg-2">{option.summary}</p> : null}
      <dl className="m-0 flex flex-col gap-1.5 border-t border-line pbs-2">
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
        <p className="m-0 flex items-start gap-1.5 rounded-md bg-accent-wash px-2 py-1 text-xs text-accent-ink">
          <Star aria-hidden className="size-3 shrink-0 mbs-[calc((1lh-12px)/2)]" />
          <span>Recomendado: {option.recommended}</span>
        </p>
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
