import {
  parseDiffValue,
  type MarkdownMetricsDefinition,
} from "@t3tools/shared/markdownBlocks/markdownMetrics";

import { cn } from "~/lib/utils";

import { Card } from "./parts";

const TONE = { good: "text-working", warn: "text-amber-ink", bad: "text-del" };

export function Metrics({ metrics }: { metrics: MarkdownMetricsDefinition }) {
  return (
    <Card label="Métricas">
      <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(min(100%,7.5rem),1fr))] gap-2">
        {metrics.items.map((item) => {
          const diff = item.tone ? null : parseDiffValue(item.value);
          return (
            <div key={item.label} className="flex flex-col rounded-lg bg-hover px-2.5 py-2">
              <dt className="text-xs text-fg-2">{item.label}</dt>
              <dd
                className={cn(
                  "-order-1 m-0 text-xl leading-tight font-semibold tabular-nums",
                  item.tone ? TONE[item.tone] : "text-fg",
                )}
              >
                {diff ? (
                  <>
                    <span className="text-working">{diff.added}</span>
                    {diff.separator}
                    <span className="text-del">{diff.removed}</span>
                  </>
                ) : (
                  item.value
                )}
              </dd>
              {item.qualifier ? <dd className="m-0 text-xs text-fg-3">{item.qualifier}</dd> : null}
            </div>
          );
        })}
      </dl>
    </Card>
  );
}
