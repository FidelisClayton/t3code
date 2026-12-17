import type { MarkdownStatusDefinition } from "@t3tools/shared/markdownBlocks/markdownStatus";
import {
  CircleDashed,
  CircleDot,
  CircleHelp,
  Pencil,
  RotateCcw,
  TriangleAlert,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { Body, Card, Chip, Details, Plain, ToneIcon, type Tone } from "./parts";

const STATE: Record<
  MarkdownStatusDefinition["state"],
  { tone: Tone; label: string; icon: LucideIcon | undefined }
> = {
  planned: { tone: "neutral", label: "Planejado", icon: CircleDashed },
  in_progress: { tone: "info", label: "Em andamento", icon: CircleDot },
  done: { tone: "ok", label: "Concluído", icon: undefined },
  unknown: { tone: "neutral", label: "Estado desconhecido", icon: CircleHelp },
};
const KIND = {
  tradeoff: { label: "Trade-off", tone: "warn", icon: TriangleAlert },
  reversible: { label: "Reversível", tone: "info", icon: RotateCcw },
  correction: { label: "Corrigido", tone: "info", icon: Pencil },
} as const;

export function Status({ status }: { status: MarkdownStatusDefinition }) {
  const state = STATE[status.state];
  return (
    <Card label={status.title} tone={state.tone}>
      <div className="flex items-start gap-2">
        <ToneIcon tone={state.tone} icon={state.icon} />
        <span className="sr-only">{state.label}: </span>
        <span className="min-w-0 flex-1 text-sm leading-snug font-semibold">{status.title}</span>
        {status.attention === "optional" ? <Chip tone="info">Opcional</Chip> : null}
      </div>
      <div className="ps-5.5 text-fg-2">
        <Body text={status.body} />
      </div>
      {status.default ? (
        <p className="m-0 ps-5.5 text-xs text-fg-3">Padrão: {status.default}</p>
      ) : null}
      {status.notes?.length ? (
        <div className="flex flex-col gap-1.5 border-t border-line pbs-2.5">
          {status.notes.map((note) => {
            const kind = KIND[note.kind];
            const head = (
              <span className="flex items-start gap-2">
                <ToneIcon tone={kind.tone} icon={kind.icon} />
                <span className="min-w-0">
                  <span
                    className={`font-medium ${kind.tone === "warn" ? "text-amber-ink" : "text-fg"}`}
                  >
                    {kind.label}
                  </span>{" "}
                  <span className="text-fg-2">{note.text}</span>
                </span>
              </span>
            );
            return note.detail ? (
              <Details key={note.text} summary={head}>
                <Body text={note.detail} />
              </Details>
            ) : (
              <p key={note.text} className="m-0">
                {status.notes?.some((other) => other.detail) ? <Plain>{head}</Plain> : head}
              </p>
            );
          })}
        </div>
      ) : null}
    </Card>
  );
}
