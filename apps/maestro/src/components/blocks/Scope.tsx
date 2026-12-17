import type { MarkdownScopeDefinition } from "@t3tools/shared/markdownBlocks/markdownScope";
import { Info, TriangleAlert } from "lucide-react";

import { Card } from "./parts";

export function Scope({ scope }: { scope: MarkdownScopeDefinition }) {
  const max = Math.max(...scope.items.map((item) => item.count), 1);
  return (
    <Card title={scope.title} label={scope.title}>
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
        {scope.items.map((item) => (
          <li key={item.label} className="flex flex-col gap-1">
            <span className="flex items-baseline justify-between gap-2">
              <span className="font-medium">{item.label}</span>
              <span className="tabular-nums text-fg-2">
                {item.count} {scope.unit}
              </span>
            </span>
            <span aria-hidden className="block h-1.5 overflow-clip rounded-full bg-hover">
              <span
                className="block h-full rounded-full bg-accent"
                style={{ inlineSize: `${(item.count / max) * 100}%` }}
              />
            </span>
            {item.note ? <span className="text-xs text-fg-3">{item.note}</span> : null}
          </li>
        ))}
      </ul>
      {scope.overlapping ? (
        <p className="m-0 flex items-start gap-1.5 border-t border-line pbs-2 text-xs text-fg-3">
          <Info aria-hidden className="size-3.5 shrink-0 mbs-px" />
          Os grupos se sobrepõem; os totais não somam.
        </p>
      ) : null}
      {scope.caveat ? (
        <p className="m-0 flex items-start gap-1.5 text-xs text-amber-ink">
          <TriangleAlert aria-hidden className="size-3.5 shrink-0 mbs-px" />
          {scope.caveat}
        </p>
      ) : null}
    </Card>
  );
}
