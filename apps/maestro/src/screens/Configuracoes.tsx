import type { ConfigPage } from "~/router";

export function Configuracoes({ page }: { page: ConfigPage }) {
  return (
    <div className="p-6">
      <h1 className="text-lg font-semibold text-fg">Configurações</h1>
      <p className="mt-1 text-fg-3">{page}</p>
      <p className="mt-1 text-fg-3">Em construção</p>
    </div>
  );
}
