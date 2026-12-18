import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";

/**
 * Opened from app state, so Base UI cannot tell how. A keyboard activation leaves the trigger
 * focus-visible; a tap does not, and focusing the search field on a tap would pop up the phone keyboard.
 */
const openedByKeyboard = (openType: string) =>
  openType === "keyboard" ||
  (document.activeElement instanceof HTMLElement &&
    document.activeElement.matches(":focus-visible"));

/** A drawer from the inline start or end edge. Stays mounted so its content keeps its state. */
export function SideSheet(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  label: string;
  side: "start" | "end";
  children: ReactNode;
}) {
  const { open, side } = props;
  return (
    <Dialog.Root modal="trap-focus" open={open} onOpenChange={props.onOpenChange}>
      <Dialog.Portal keepMounted>
        <Dialog.Backdrop
          className={cn(
            "scrim fixed inset-0 z-50 bg-black/40",
            open ? "opacity-100" : "pointer-events-none opacity-0",
          )}
        />
        <Dialog.Popup
          initialFocus={openedByKeyboard}
          data-open={open}
          className={cn(
            "sheet sheet-x fixed inset-y-0 z-50 flex w-[min(20rem,88vw)] flex-col bg-popover pt-[env(safe-area-inset-top)] shadow-[var(--shadow-pop)] data-[open=true]:translate-x-0",
            side === "start" ? "inset-s-0 -translate-x-full" : "inset-e-0 translate-x-full",
          )}
        >
          <div className="flex shrink-0 items-center justify-end px-2 pt-2">
            <Dialog.Title className="sr-only">{props.label}</Dialog.Title>
            <Dialog.Close render={<Button size="icon" aria-label="Fechar" />}>
              <X />
            </Dialog.Close>
          </div>
          {props.children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
