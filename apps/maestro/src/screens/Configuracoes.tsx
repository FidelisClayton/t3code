import type { ReactNode } from "react";

import { cn } from "~/lib/utils";
import { CONFIG_PAGES, buildHash, type ConfigPage } from "~/router";
import { Diagnostico } from "./config/Diagnostico";
import { Dispositivos } from "./config/Dispositivos";
import { Mcp } from "./config/Mcp";
import { Notificacoes } from "./config/Notificacoes";
import { Permissoes } from "./config/Permissoes";
import { Provedores } from "./config/Provedores";
import { Skills } from "./config/Skills";

const LABELS: Record<ConfigPage, string> = {
  permissoes: "Permissões",
  notificacoes: "Notificações",
  provedores: "Provedores e modelos",
  dispositivos: "Dispositivos",
  skills: "Skills",
  mcp: "MCP",
  diagnostico: "Diagnóstico",
};

const PAGES: Record<ConfigPage, () => ReactNode> = {
  permissoes: () => <Permissoes />,
  notificacoes: () => <Notificacoes />,
  provedores: () => <Provedores />,
  dispositivos: () => <Dispositivos />,
  skills: () => <Skills />,
  mcp: () => <Mcp />,
  diagnostico: () => <Diagnostico />,
};

export function Configuracoes({ page }: { page: ConfigPage }) {
  return (
    <div className="grid h-full min-h-0 md:grid-cols-[13rem_minmax(0,1fr)]">
      <nav
        aria-label="Configurações"
        className="flex gap-0.5 overflow-x-auto border-be border-line bg-sidebar p-2.5 md:flex-col md:border-be-0 md:border-ie"
      >
        {CONFIG_PAGES.map((entry) => (
          <a
            key={entry}
            href={buildHash({ name: "config", page: entry })}
            aria-current={entry === page ? "page" : undefined}
            className={cn(
              "flex h-[30px] shrink-0 items-center rounded-[7px] px-2 text-[13px] whitespace-nowrap outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring active:scale-[0.98] motion-safe:transition-transform motion-safe:duration-150",
              entry === page
                ? "bg-selected font-medium text-fg"
                : "text-fg-2 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover [@media(hover:hover)_and_(pointer:fine)]:hover:text-fg",
            )}
          >
            {LABELS[entry]}
          </a>
        ))}
      </nav>
      <main className="min-h-0 overflow-y-auto scrollbar-gutter-both px-4 py-5">
        <div key={page} className="mx-auto grid max-w-[56rem] gap-4">
          {PAGES[page]()}
        </div>
      </main>
    </div>
  );
}
