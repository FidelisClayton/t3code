import type { ReactNode } from "react";

import { cn } from "~/lib/utils";
import { CONFIG_PAGES, buildHash, type ConfigPage } from "~/router";
import { Conversa } from "./config/Conversa";
import { Diagnostico } from "./config/Diagnostico";
import { Dispositivos } from "./config/Dispositivos";
import { Historico } from "./config/Historico";
import { Mcp } from "./config/Mcp";
import { Memoria } from "./config/Memoria";
import { Permissoes } from "./config/Permissoes";
import { Provedores } from "./config/Provedores";
import { Skills } from "./config/Skills";

const LABELS: Record<ConfigPage, string> = {
  permissoes: "Permissões",
  conversa: "Conversa",
  provedores: "Provedores e modelos",
  dispositivos: "Dispositivos",
  skills: "Skills",
  mcp: "MCP",
  diagnostico: "Diagnóstico",
  memoria: "Memória",
  historico: "Histórico de ajustes",
};

const PAGES: Record<ConfigPage, () => ReactNode> = {
  permissoes: () => <Permissoes />,
  conversa: () => <Conversa />,
  provedores: () => <Provedores />,
  dispositivos: () => <Dispositivos />,
  skills: () => <Skills />,
  mcp: () => <Mcp />,
  diagnostico: () => <Diagnostico />,
  memoria: () => <Memoria />,
  historico: () => <Historico />,
};

export function Configuracoes({ page }: { page: ConfigPage }) {
  return (
    <div className="grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)] md:grid-cols-[13rem_minmax(0,1fr)] md:grid-rows-1">
      <nav
        aria-label="Configurações"
        className="flex gap-0.5 overflow-x-auto border-be border-line bg-window py-2.5 ps-2.5 pe-6 [mask-image:linear-gradient(to_right,black_calc(100%-1.5rem),transparent)] md:flex-col md:border-be-0 md:border-e md:py-5 md:pe-2.5 md:[mask-image:none]"
      >
        {CONFIG_PAGES.map((entry) => (
          <a
            key={entry}
            href={buildHash({ name: "config", page: entry })}
            aria-current={entry === page ? "page" : undefined}
            ref={
              entry === page
                ? (link) => link?.scrollIntoView({ block: "nearest", inline: "nearest" })
                : undefined
            }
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
      <div className="min-h-0 overflow-y-auto px-4 py-5 [scrollbar-gutter:stable] md:px-6">
        <div key={page} className="mx-auto grid max-w-[56rem] gap-4">
          {PAGES[page]()}
        </div>
      </div>
    </div>
  );
}
