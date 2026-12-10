import { Tooltip } from "@base-ui/react/tooltip";
import { Moon, PanelRight, Sun, Undo2 } from "lucide-react";

import { FocusControl } from "~/components/FocusControl";
import { Keys } from "~/components/parts";
import { Button } from "~/components/ui/button";
import { useTheme } from "~/lib/theme";
import { unavailableReason, useSupervisor } from "~/state/supervisor";

export function Toolbar(props: {
  title: string;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  onResume: () => void;
}) {
  const [theme, toggleTheme] = useTheme();
  const unavailable = unavailableReason(useSupervisor());
  return (
    <header className="@container relative z-10 flex h-[52px] shrink-0 items-center justify-between gap-4 border-b border-line bg-window px-3">
      <h1 className="truncate pl-2 text-[15px] font-semibold">{props.title}</h1>
      <div className="flex items-center justify-end gap-1">
        {unavailable !== null && (
          <Tooltip.Root>
            <Tooltip.Trigger
              render={<span tabIndex={0} />}
              className="rounded-full bg-amber-wash px-2 py-0.5 text-xs text-amber-ink ring-1 ring-amber/40 ring-inset"
            >
              Supervisor fora do ar
            </Tooltip.Trigger>
            <Tooltip.Portal>
              <Tooltip.Positioner sideOffset={6}>
                <Tooltip.Popup className="z-50 rounded-md bg-popover px-2 py-1 text-xs shadow-[var(--shadow-pop)] ring-1 ring-line-strong">
                  {unavailable}
                </Tooltip.Popup>
              </Tooltip.Positioner>
            </Tooltip.Portal>
          </Tooltip.Root>
        )}
        <FocusControl />
        <Button
          variant="outline"
          className="gap-2"
          aria-keyshortcuts="Control+Backspace"
          onClick={props.onResume}
        >
          <Undo2 className="size-3.5" aria-hidden />
          Onde eu estava?
          <span className="hidden @min-[900px]:inline-flex">
            <Keys />
          </span>
        </Button>
        <Button
          size="icon"
          title={theme === "dark" ? "Tema claro" : "Tema escuro"}
          aria-label={theme === "dark" ? "Usar tema claro" : "Usar tema escuro"}
          onClick={toggleTheme}
        >
          {theme === "dark" ? <Sun /> : <Moon />}
        </Button>
        <Button
          size="icon"
          title={props.inspectorOpen ? "Ocultar painel ao vivo" : "Mostrar painel ao vivo"}
          aria-label="Alternar painel ao vivo"
          aria-pressed={props.inspectorOpen}
          onClick={props.onToggleInspector}
        >
          <PanelRight />
        </Button>
      </div>
    </header>
  );
}
