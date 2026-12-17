import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "~/lib/utils";

// No color transitions on purpose: the theme toggle must switch instantly.
const buttonVariants = cva(
  "inline-flex shrink-0 cursor-default items-center justify-center gap-1.5 rounded-md text-[13px] font-medium whitespace-nowrap select-none outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 motion-safe:transition-transform motion-safe:duration-150 active:scale-[0.97] [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        primary:
          "bg-accent text-on-accent active:bg-[color-mix(in_oklch,var(--accent),var(--fg)_24%)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[color-mix(in_oklch,var(--accent),var(--fg)_12%)] [&_kbd]:bg-white/15 [&_kbd]:text-on-accent [&_kbd]:shadow-[inset_0_0_0_1px_oklch(1_0_0/0.4)]",
        outline:
          "border border-line-strong text-fg [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover",
        destructive:
          "bg-del text-on-accent active:opacity-70 [@media(hover:hover)_and_(pointer:fine)]:hover:opacity-90",
        ghost:
          "text-fg-2 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover [@media(hover:hover)_and_(pointer:fine)]:hover:text-fg aria-pressed:text-fg aria-expanded:bg-hover",
      },
      size: {
        default: "h-7 px-2.5",
        icon: "size-7 pointer-coarse:size-11",
      },
    },
    defaultVariants: { variant: "ghost", size: "default" },
  },
);

function Button({
  className,
  variant,
  size,
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive className={cn(buttonVariants({ variant, size }), className)} {...props} />
  );
}

export { Button };
