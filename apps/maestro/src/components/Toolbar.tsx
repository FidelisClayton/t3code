import { Popover } from "@base-ui/react/popover";
import { Menu, Moon, PanelRight, Sun, TriangleAlert, Undo2 } from "lucide-react";

import { FocusControl } from "~/components/FocusControl";
import { Keys } from "~/components/parts";
import { Button } from "~/components/ui/button";
import { useTheme } from "~/lib/theme";
import { useNarrow } from "~/lib/useNarrow";
import { cn } from "~/lib/utils";
import { unavailableReason, useSupervisor } from "~/state/supervisor";

export function Toolbar(props: {
  title: string;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  /** Narrow screens open the sidebar sheet from a menu button. */
  onOpenMenu?: () => void;
  onResume: () => void;
}) {
  const [theme, toggleTheme] = useTheme();
  const unavailable = unavailableReason(useSupervisor());
  const narrow = useNarrow();
  return (
    <header
      className={cn(
        "@container relative z-10 flex h-[52px] shrink-0 items-center justify-between gap-2 border-b border-line bg-window",
        narrow ? "px-3" : "px-6",
      )}
    >
      {narrow && props.onOpenMenu && (
        <Button size="icon" aria-label="Abrir menu" onClick={props.onOpenMenu}>
          <Menu />
        </Button>
      )}
      <h1 className={cn("min-w-0 flex-1 truncate text-[15px] font-semibold", narrow && "ps-2")}>
        {props.title}
      </h1>
      <div className="flex shrink-0 items-center justify-end gap-1">
        {unavailable !== null && (
          <Popover.Root>
            <Popover.Trigger className="inline-flex items-center gap-1 rounded-full bg-amber-wash px-2 py-0.5 text-xs whitespace-nowrap text-amber-ink ring-1 ring-amber/40 ring-inset active:opacity-70">
              <TriangleAlert className="size-3.5" aria-hidden />
              <span className="sr-only @min-[34rem]:not-sr-only">Supervisor fora do ar</span>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Positioner sideOffset={6} collisionPadding={8} className="z-50">
                <Popover.Popup
                  aria-label="Supervisor fora do ar"
                  className="max-w-72 rounded-md bg-popover px-2 py-1 text-xs shadow-[var(--shadow-pop)] ring-1 ring-line-strong"
                >
                  {unavailable}
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        )}
        {!narrow && <FocusControl />}
        <Button
          variant="outline"
          className="gap-2"
          aria-keyshortcuts="Control+Backspace"
          onClick={props.onResume}
        >
          <Undo2 className="size-3.5" aria-hidden />
          <span className="sr-only @min-[34rem]:not-sr-only">Onde eu estava?</span>
          <span className="hidden @min-[900px]:inline-flex">
            <Keys combo="Ctrl+Backspace" />
          </span>
        </Button>
        {!narrow && (
          <Button
            size="icon"
            title={theme === "dark" ? "Tema claro" : "Tema escuro"}
            aria-label={theme === "dark" ? "Usar tema claro" : "Usar tema escuro"}
            onClick={toggleTheme}
          >
            {theme === "dark" ? <Sun /> : <Moon />}
          </Button>
        )}
        <Button
          size="icon"
          title={props.inspectorOpen ? "Ocultar Ao vivo" : "Mostrar Ao vivo"}
          aria-label="Ao vivo"
          aria-pressed={props.inspectorOpen}
          onClick={props.onToggleInspector}
        >
          <PanelRight />
        </Button>
      </div>
    </header>
  );
}
