import { ChevronRight, LoaderCircle, TriangleAlert } from "lucide-react";

import { Card, ToneIcon } from "./parts";

/** Pending while the fence streams in: the fence has no closing line yet. */
export function Pending() {
  return (
    <Card className="bg-hover text-fg-3" label="Componente em preparo">
      <p role="status" className="m-0 flex items-center gap-2">
        <LoaderCircle aria-hidden className="size-3.5 shrink-0" />
        Preparando componente…
      </p>
    </Card>
  );
}

/** A closed fence that failed to parse: the raw source stays one click away. */
export function Invalid({ language, source }: { language: string; source: string }) {
  return (
    <Card tone="warn">
      <p className="m-0 flex items-start gap-2 text-amber-ink">
        <ToneIcon tone="warn" icon={TriangleAlert} />
        Não foi possível mostrar este bloco “{language}”
      </p>
      <details className="block-details">
        <summary className="flex w-fit cursor-default list-none items-center gap-1 rounded-md text-xs text-fg-3 outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring active:opacity-70 [&::-webkit-details-marker]:hidden [@media(hover:hover)_and_(pointer:fine)]:hover:text-fg-2">
          <ChevronRight aria-hidden className="block-chevron size-3.5" />
          Mostrar original
        </summary>
        <pre className="mbs-1.5 max-h-64 overflow-auto rounded-md bg-hover p-2 font-mono text-xs">
          <code>{source}</code>
        </pre>
      </details>
    </Card>
  );
}
