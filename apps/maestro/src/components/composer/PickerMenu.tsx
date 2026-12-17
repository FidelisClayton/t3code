import { Menu } from "@base-ui/react/menu";
import { Check, ChevronUp } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

const chip =
  "flex h-7 max-w-full shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium whitespace-nowrap outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring";

/** What a composer control looks like when it cannot change: the same chip, without the menu. */
export function StaticChip({
  children,
  className,
}: {
  children: ReactNode;
  className?: string | undefined;
}) {
  return <span className={cn(chip, "min-w-0 text-fg-3", className)}>{children}</span>;
}

/** A chip that opens a radio menu above it. */
export function PickerMenu(props: {
  label: string;
  trigger: ReactNode;
  value: string;
  onValueChange: (value: string) => void;
  /** Colors the trigger, such as the red of full access. */
  triggerClassName?: string | undefined;
  children: ReactNode;
}) {
  const { label, trigger, value, onValueChange, triggerClassName, children } = props;
  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={label}
        className={cn(
          chip,
          "text-fg-2 active:bg-selected [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover aria-expanded:bg-hover",
          triggerClassName,
        )}
      >
        {trigger}
        <ChevronUp className="size-3 opacity-60" aria-hidden />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner
          side="top"
          align="start"
          sideOffset={6}
          collisionPadding={8}
          className="z-50"
        >
          <Menu.Popup
            aria-label={label}
            className="max-h-[min(24rem,var(--available-height))] min-w-56 max-w-[calc(100vw-16px)] overflow-y-auto rounded-lg bg-popover p-1 shadow-[var(--shadow-pop)] ring-1 ring-line-strong outline-none"
          >
            <Menu.RadioGroup value={value} onValueChange={(next) => onValueChange(String(next))}>
              {children}
            </Menu.RadioGroup>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

export function PickerItem(props: {
  value: string;
  icon?: ReactNode | undefined;
  description?: string | undefined;
  disabled?: boolean | undefined;
  className?: string | undefined;
  children: ReactNode;
}) {
  const { value, icon, description, disabled, className, children } = props;
  return (
    <Menu.RadioItem
      value={value}
      disabled={disabled}
      closeOnClick
      className={cn(
        "flex cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-fg outline-none select-none data-disabled:opacity-50 data-highlighted:bg-hover",
        className,
      )}
    >
      {icon}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium">{children}</span>
        {description ? <span className="text-xs font-normal text-fg-3">{description}</span> : null}
      </span>
      <Menu.RadioItemIndicator keepMounted={false}>
        <Check className="size-3.5" aria-hidden />
      </Menu.RadioItemIndicator>
    </Menu.RadioItem>
  );
}
