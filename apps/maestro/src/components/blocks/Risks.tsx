import type { MarkdownRisksDefinition } from "@t3tools/shared/markdownBlocks/markdownRisks";

import { Card, Chip, type Tone } from "./parts";

const SEVERITY: Record<"low" | "medium" | "high", { tone: Tone; label: string }> = {
  low: { tone: "info", label: "Baixo" },
  medium: { tone: "warn", label: "Médio" },
  high: { tone: "problem", label: "Alto" },
};
const EVIDENCE = { verified: "Verificado", reported: "Relatado", unverified: "Não verificado" };

export function Risks({ risks }: { risks: MarkdownRisksDefinition }) {
  return (
    <Card title={risks.title} label={risks.title ?? "Riscos"}>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {risks.items.map((item) => (
          <li key={item.title} className="flex flex-col gap-0.5">
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="font-medium">{item.title}</span>
              {item.severity ? (
                <Chip tone={SEVERITY[item.severity].tone}>{SEVERITY[item.severity].label}</Chip>
              ) : null}
              <Chip>{EVIDENCE[item.evidence]}</Chip>
            </span>
            <span className="text-fg-2">{item.impact}</span>
            {item.mitigation ? (
              <span className="text-fg-2">
                <span className="font-medium text-fg">Mitigação:</span> {item.mitigation}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}
