import { Tooltip } from "@base-ui/react/tooltip";
import type { ForkThreadCostResult } from "@t3tools/contracts/forkOrchestrationV2";
import type { ReactNode } from "react";

import { formatTokens, formatUsd } from "~/lib/format";

/** Wraps a cost figure with the per-model breakdown; unpriced models read "sem preço", never zero. */
export function CostTip(props: {
  result: ForkThreadCostResult;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={<div tabIndex={0} className={props.className} />}>
        {props.children}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={6}>
          <Tooltip.Popup className="z-50 rounded-md bg-popover px-2.5 py-1.5 text-xs shadow-[var(--shadow-pop)] ring-1 ring-line-strong">
            <ul className="m-0 flex list-none flex-col gap-0.5 p-0 tabular-nums">
              {props.result.models.map((row) => (
                <li key={`${row.provider}\u0000${row.model}`} className="flex gap-3">
                  <span className="min-w-0 flex-1">{row.model}</span>
                  <span className="text-fg-3">
                    {formatTokens(
                      row.inputTokens +
                        row.outputTokens +
                        row.cacheReadTokens +
                        row.cacheWriteTokens,
                    )}
                  </span>
                  <span>{row.costUsd === undefined ? "sem preço" : formatUsd(row.costUsd)}</span>
                </li>
              ))}
            </ul>
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
