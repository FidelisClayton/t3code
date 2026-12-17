import type { MarkdownSwatchesDefinition } from "@t3tools/shared/markdownBlocks/markdownSwatches";

import { Card } from "./parts";

export function Swatches({ swatches }: { swatches: MarkdownSwatchesDefinition }) {
  return (
    <Card title={swatches.title} label={swatches.title ?? "Cores"}>
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-2 p-0">
        {swatches.items.map((item) => (
          <li key={item.label} className="flex items-center gap-2">
            <span
              aria-hidden
              className="size-7 shrink-0 rounded-md border border-line-strong bg-hover"
              style={item.hex ? { backgroundColor: item.hex } : undefined}
            />
            <span className="flex min-w-0 flex-col">
              <span className="font-medium">{item.label}</span>
              <span className="text-xs text-fg-3">{item.role}</span>
              {item.hex ? (
                <span className="font-mono text-xs text-fg-2">
                  {item.hex}
                  {item.illustrative ? " · ilustrativo" : ""}
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
