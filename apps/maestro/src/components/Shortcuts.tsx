import { Dialog } from "@base-ui/react/dialog";
import { Tabs } from "@base-ui/react/tabs";
import {
  Activity,
  CalendarClock,
  Gauge,
  Inbox,
  LayoutDashboard,
  Settings,
  X,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";

import { Keys } from "~/components/parts";
import { Button } from "~/components/ui/button";
import { shortcutLabel, useRegisteredShortcuts, useShortcuts } from "~/lib/keys";
import { cn } from "~/lib/utils";
import { navigate, type Route } from "~/router";

const TOOLS: ReadonlyArray<{ label: string; Icon: LucideIcon; route: Route }> = [
  { label: "Painel", Icon: LayoutDashboard, route: { name: "home" } },
  { label: "Caixa de decisões", Icon: Inbox, route: { name: "caixa", ref: null } },
  { label: "Uso", Icon: Gauge, route: { name: "uso" } },
  { label: "Agendamentos", Icon: CalendarClock, route: { name: "agendamentos" } },
  { label: "Atividade", Icon: Activity, route: { name: "atividade" } },
  { label: "Configurações", Icon: Settings, route: { name: "config", page: "permissoes" } },
];

const OPEN_SHORTCUT = [{ key: "?", label: "Abrir esta ajuda" }] as const;

const tab =
  "h-8 cursor-default rounded-md px-3 text-[13px] text-fg-2 outline-offset-0 focus-visible:outline-2 focus-visible:outline-ring active:bg-selected data-[active]:bg-hover data-[active]:text-fg [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover";

/** The `?` dialog: every registered shortcut, and links to the main screens. */
export function Shortcuts() {
  const [open, setOpen] = useState(false);
  const registered = useRegisteredShortcuts();
  useShortcuts((event) => {
    if (event.key !== "?" || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    setOpen(true);
  }, OPEN_SHORTCUT);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/30" />
        <Dialog.Popup
          aria-modal="true"
          className="fixed inset-bs-1/4 inset-s-1/2 z-50 max-h-[70dvh] w-[28rem] max-w-[calc(100vw-2rem)] -translate-x-1/2 overflow-y-auto rounded-lg bg-popover p-4 shadow-[var(--shadow-pop)] ring-1 ring-line-strong"
        >
          <div className="mbe-3 flex items-center justify-between gap-2">
            <Dialog.Title className="text-[15px] font-semibold">Ajuda</Dialog.Title>
            <Dialog.Close render={<Button size="icon" aria-label="Fechar" />}>
              <X />
            </Dialog.Close>
          </div>
          <Tabs.Root defaultValue="atalhos">
            <Tabs.List className="mbe-3 flex gap-1">
              <Tabs.Tab value="atalhos" className={tab}>
                Atalhos
              </Tabs.Tab>
              <Tabs.Tab value="ferramentas" className={tab}>
                Ferramentas
              </Tabs.Tab>
            </Tabs.List>
            <Tabs.Panel value="atalhos">
              <ul className="m-0 flex list-none flex-col divide-y divide-line p-0">
                {registered.map((shortcut) => (
                  <li
                    key={`${shortcut.key}|${shortcut.label}`}
                    className="flex items-center gap-2 py-1.5"
                  >
                    <span className="min-w-0 flex-1 truncate">{shortcutLabel(shortcut)}</span>
                    <Keys combo={shortcut.key} decorative={false} />
                  </li>
                ))}
              </ul>
            </Tabs.Panel>
            <Tabs.Panel value="ferramentas">
              <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
                {TOOLS.map(({ label, Icon, route }) => (
                  <li key={label}>
                    <button
                      type="button"
                      onClick={() => {
                        navigate(route);
                        setOpen(false);
                      }}
                      className={cn(
                        "flex h-8 w-full cursor-default items-center gap-2.5 rounded-md px-2.5 text-start text-fg-2 outline-offset-0 focus-visible:outline-2 focus-visible:outline-ring active:bg-selected",
                        "[@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover",
                      )}
                    >
                      <Icon className="size-4 shrink-0" aria-hidden />
                      {label}
                    </button>
                  </li>
                ))}
              </ul>
            </Tabs.Panel>
          </Tabs.Root>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
