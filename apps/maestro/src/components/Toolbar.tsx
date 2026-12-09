import { Moon, PanelRight, Sun, Undo2 } from "lucide-react";

import { Keys } from "~/components/parts";
import { Button } from "~/components/ui/button";
import { useTheme } from "~/lib/theme";

export function Toolbar(props: {
  title: string;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  onResume: () => void;
}) {
  const [theme, toggleTheme] = useTheme();
  return (
    <header className="@container relative z-10 flex h-[52px] shrink-0 items-center justify-between gap-4 border-b border-line bg-window px-3">
      <h1 className="truncate pl-2 text-[15px] font-semibold">{props.title}</h1>
      <div className="flex items-center justify-end gap-1">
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
