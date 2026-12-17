import type { MarkdownStatusDefinition } from "@t3tools/shared/markdownBlocks/markdownStatus";

import { Body, Card, Chip, Details, Dot, type Tone } from "./parts";

const STATE: Record<MarkdownStatusDefinition["state"], { tone: Tone; label: string }> = {
  planned: { tone: "neutral", label: "Planejado" },
  in_progress: { tone: "info", label: "Em andamento" },
  done: { tone: "ok", label: "Concluído" },
  unknown: { tone: "neutral", label: "Estado desconhecido" },
};
const KIND = { tradeoff: "Trade-off", reversible: "Reversível", correction: "Corrigido" } as const;

export function Status({ status }: { status: MarkdownStatusDefinition }) {
  const state = STATE[status.state];
  return (
    <Card label={status.title}>
      <div className="flex items-start gap-2">
        <Dot tone={state.tone} />
        <span className="sr-only">{state.label}: </span>
        <span className="min-w-0 flex-1 font-semibold">{status.title}</span>
        {status.attention === "optional" ? <Chip tone="info">Opcional</Chip> : null}
      </div>
      <Body text={status.body} />
      {status.default ? <p className="m-0 text-fg-2">Padrão: {status.default}</p> : null}
      {status.notes?.map((note) => {
        const head = (
          <>
            <span className="font-medium text-amber-ink">{KIND[note.kind]}</span> {note.text}
          </>
        );
        return note.detail ? (
          <Details key={note.text} summary={head}>
            <Body text={note.detail} />
          </Details>
        ) : (
          <p key={note.text} className="m-0">
            {head}
          </p>
        );
      })}
    </Card>
  );
}
