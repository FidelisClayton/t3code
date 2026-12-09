import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "~/lib/utils";

const Dialog = DialogPrimitive.Root;
const DialogTitle = DialogPrimitive.Title;

/** `animate` adds the 200ms fade + scale-in; without it the dialog appears instantly. */
function DialogContent({
  children,
  className,
  animate,
  ...props
}: { children: ReactNode; animate?: boolean } & ComponentProps<typeof DialogPrimitive.Popup>) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Backdrop
        className={cn(
          "fixed inset-0 z-50 bg-black/40",
          animate &&
            "data-starting-style:opacity-0 motion-safe:transition-opacity motion-safe:duration-200 motion-safe:ease-(--ease-out)",
        )}
      />
      <DialogPrimitive.Popup
        className={cn(
          "fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-4rem)] w-[min(640px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl bg-popover text-[13px] text-fg shadow-[var(--shadow-dialog)] ring-1 ring-line-strong outline-none max-shell:top-0 max-shell:left-0 max-shell:h-[calc(100dvh-3.5rem-env(safe-area-inset-bottom))] max-shell:max-h-none max-shell:w-full max-shell:translate-x-0 max-shell:translate-y-0 max-shell:rounded-none max-shell:pt-[env(safe-area-inset-top)]",
          animate &&
            "data-starting-style:scale-[0.97] data-starting-style:opacity-0 motion-safe:transition-[opacity,scale] motion-safe:duration-200 motion-safe:ease-(--ease-out)",
          className,
        )}
        {...props}
      >
        {children}
      </DialogPrimitive.Popup>
    </DialogPrimitive.Portal>
  );
}

export { Dialog, DialogContent, DialogTitle };
