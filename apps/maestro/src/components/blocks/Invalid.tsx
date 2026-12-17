import { TriangleAlert } from "lucide-react";

import { Card } from "./parts";

/** Pending while the fence streams in: the fence has no closing line yet. */
export function Pending() {
  return (
    <Card className="text-fg-3" label="Componente em preparo">
      <p role="status" className="m-0">
        Preparando componente…
      </p>
    </Card>
  );
}

/** A closed fence that failed to parse: the raw source stays one click away. */
export function Invalid({ language, source }: { language: string; source: string }) {
  return (
    <Card>
      <p className="m-0 flex items-center gap-1.5 text-amber-ink">
        <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
        Não foi possível mostrar este bloco “{language}”
      </p>
      <details>
        <summary className="w-fit cursor-default text-xs text-fg-3 outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring active:opacity-70">
          Mostrar original
        </summary>
        <pre className="mbs-1.5 max-h-64 overflow-auto rounded-md bg-hover p-2 font-mono text-xs">
          <code>{source}</code>
        </pre>
      </details>
    </Card>
  );
}
