import { Button } from "~/components/ui/button";
import type { ConnectionState } from "~/state/thread";

export function ConnectionBanner({ state }: { state: ConnectionState }) {
  if (state === "refused") {
    return (
      <div role="alert" className="flex items-center gap-3 border-b border-line px-4 py-2.5">
        <p className="m-0 flex-1 text-sm">O servidor recusou esta sessão. Pareie de novo.</p>
        <Button variant="outline" onClick={() => location.reload()}>
          Recarregar
        </Button>
      </div>
    );
  }
  if (state === "reconnecting") {
    return (
      <p role="status" className="m-0 bg-amber-wash px-4 py-1.5 text-xs text-amber-ink">
        Reconectando… a conversa volta sozinha quando a conexão voltar.
      </p>
    );
  }
  return null;
}
