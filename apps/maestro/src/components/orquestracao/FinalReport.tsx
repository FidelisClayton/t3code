import type { ReactNode } from "react";

import type { MaestroRelatorio } from "~/lib/maestroRelatorio";

const label = "m-0 text-[12px] font-medium text-fg-3";

function List({ items }: { items: ReadonlyArray<string> }) {
  return (
    <ul className="m-0 flex list-disc flex-col gap-0.5 ps-5 text-fg-2">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

/** The orchestrator's closing report: what was done, what is left, where to look. */
export function FinalReport({ report, footer }: { report: MaestroRelatorio; footer?: ReactNode }) {
  return (
    <section
      aria-label="Relatório final"
      className="flex flex-col gap-3 rounded-lg bg-surface px-3 py-2.5 ring-1 ring-line-strong"
    >
      <h2 className="m-0 text-[13px] font-semibold text-fg">Relatório final</h2>
      <p className="m-0 text-[15px] text-fg">{report.resumo}</p>
      {report.feito.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className={label}>Feito</h3>
          <List items={report.feito} />
        </div>
      )}
      {report.pendente.length > 0 && (
        <div className="flex flex-col gap-1 rounded-md bg-amber-wash px-2.5 py-2 ring-1 ring-amber/40">
          <h3 className="m-0 text-[12px] font-medium text-amber-ink">Pendente</h3>
          <List items={report.pendente} />
        </div>
      )}
      {report.links.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className={label}>Links</h3>
          <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
            {report.links.map((link) => (
              <li key={link.url} className="min-w-0 truncate">
                <a href={link.url} target="_blank" rel="noopener noreferrer" className="underline">
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {report.arquivos.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className={label}>Arquivos</h3>
          <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
            {report.arquivos.map((file) => (
              <li key={file} className="font-mono text-[12px] break-all text-fg-2">
                {file}
              </li>
            ))}
          </ul>
        </div>
      )}
      {footer !== undefined && footer !== null && (
        <div className="border-t border-line pt-2 text-[12px] text-fg-3">{footer}</div>
      )}
    </section>
  );
}
