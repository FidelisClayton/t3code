import type { MarkdownRisksDefinition } from "@t3tools/shared/markdownBlocks/markdownRisks";
import { ShieldCheck } from "lucide-react";

import { cn } from "~/lib/utils";

import { Card, Chip, TONE, ToneIcon, type Tone } from "./parts";

const SEVERITY: Record<"low" | "medium" | "high", { tone: Tone; label: string }> = {
  low: { tone: "info", label: "Baixo" },
  medium: { tone: "warn", label: "Médio" },
  high: { tone: "problem", label: "Alto" },
};
const EVIDENCE = { verified: "Verificado", reported: "Relatado", unverified: "Não verificado" };

type Item = MarkdownRisksDefinition["items"][number];

/** The first risk leads: tinted by its severity. The rest are compact. */
function Risk({ item, lead }: { item: Item; lead: boolean }) {
  const tone = item.severity ? SEVERITY[item.severity].tone : "neutral";
  return (
    <li
      className={cn(
        "flex items-start gap-2",
        lead && cn("rounded-lg px-2.5 py-2", TONE[tone].soft),
      )}
    >
      <ToneIcon tone={tone} />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className={cn("font-medium", lead && "text-sm font-semibold")}>{item.title}</span>
          {item.severity ? (
            <Chip tone={SEVERITY[item.severity].tone}>{SEVERITY[item.severity].label}</Chip>
          ) : null}
          <Chip>{EVIDENCE[item.evidence]}</Chip>
        </span>
        <span className="text-fg-2">{item.impact}</span>
        {item.mitigation ? (
          <span className="flex items-start gap-1.5 text-fg-2">
            <ShieldCheck
              aria-hidden
              className="size-3.5 shrink-0 text-working mbs-[calc((1lh-14px)/2)]"
            />
            <span>
              <span className="font-medium text-fg">Mitigação:</span> {item.mitigation}
            </span>
          </span>
        ) : null}
      </span>
    </li>
  );
}

export function Risks({ risks }: { risks: MarkdownRisksDefinition }) {
  return (
    <Card title={risks.title} label={risks.title ?? "Riscos"}>
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
        {risks.items.map((item, index) => (
          <Risk key={item.title} item={item} lead={index === 0 && risks.items.length > 1} />
        ))}
      </ul>
    </Card>
  );
}
