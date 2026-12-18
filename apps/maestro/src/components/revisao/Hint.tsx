import { Tooltip } from "@base-ui/react/tooltip";
import type { ReactNode } from "react";

/** Shows `text` on hover or keyboard focus of `children`; the text is also the trigger's description for screen readers. */
export function Hint(props: { text: string; className?: string; children: ReactNode }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={<span tabIndex={0} className={props.className} />}>
        {props.children}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={6}>
          <Tooltip.Popup className="z-50 max-w-80 rounded-md bg-popover px-2.5 py-1.5 text-xs shadow-[var(--shadow-pop)] ring-1 ring-line-strong">
            {props.text}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
