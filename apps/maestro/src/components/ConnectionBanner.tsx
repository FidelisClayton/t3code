import { Button } from "~/components/ui/button";
import type { ConnectionState } from "~/state/thread";

const DiagnosticLink = () => (
  <a
    href="#/config/diagnostico"
    className="underline underline-offset-2 outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring active:opacity-70"
  >
    Ver diagnóstico
  </a>
);

export function ConnectionBanner({ state }: { state: ConnectionState }) {
  if (state === "refused") {
    return (
      <div role="alert" className="flex items-center gap-3 border-b border-line px-4 py-2.5">
        <p className="m-0 flex-1 text-sm">O servidor recusou esta sessão. Pareie de novo.</p>
        <DiagnosticLink />
        <Button variant="outline" onClick={() => location.reload()}>
          Recarregar
        </Button>
      </div>
    );
  }
  if (state === "reconnecting") {
    return (
      <p role="status" className="m-0 bg-amber-wash px-4 py-1.5 text-xs text-amber-ink">
        Reconectando… a conversa volta sozinha quando a conexão voltar. <DiagnosticLink />
      </p>
    );
  }
  return null;
}
