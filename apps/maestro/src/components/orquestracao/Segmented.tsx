import { cn } from "~/lib/utils";

/** One-of-N toggle buttons; the selected one reads as the current choice, not as a call to action. */
export function Segmented<T extends string>(props: {
  label: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={props.label}
      className={cn("flex flex-wrap gap-1", props.className)}
    >
      {props.options.map((option) => {
        const selected = option.value === props.value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => props.onChange(option.value)}
            className={cn(
              "inline-flex h-7 max-w-56 cursor-default items-center rounded-md px-2.5 text-[13px] font-medium outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring active:bg-selected",
              selected
                ? "bg-selected text-fg"
                : "text-fg-2 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover",
            )}
          >
            <span className="truncate">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
