import type { MarkdownRecapDefinition } from "@t3tools/shared/markdownBlocks/markdownRecap";

import { buildHash, resolveThreadRoute } from "~/router";
import { useSidebar } from "~/state/shell";

import { Body, Card, Details, Dot } from "./parts";
import { ReferenceLabel } from "./references";

const STATUS = { running: "Em execução", building: "Construindo" };
type Entry = { label: string; reference?: string | undefined };

const Label = ({ entry }: { entry: Entry }) =>
  entry.reference ? (
    <ReferenceLabel id={entry.reference}>{entry.label}</ReferenceLabel>
  ) : (
    <>{entry.label}</>
  );

export function Recap({ recap }: { recap: MarkdownRecapDefinition }) {
  const sidebar = useSidebar();
  return (
    <Card label="Resumo">
      <p className="m-0 font-medium">{recap.lead}</p>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {recap.items.map((item) => {
          const route = item.work ? resolveThreadRoute(item.work.ref, sidebar) : null;
          const summary = (
            <span className="flex items-start gap-2">
              <Dot tone={item.status === "running" ? "info" : "warn"} />
              <span className="sr-only">{STATUS[item.status]}: </span>
              <span className="min-w-0">
                <span className="font-medium">
                  <Label entry={item} />
                </span>
                <span className="text-fg-2"> · {item.summary}</span>
              </span>
            </span>
          );
          return (
            <li key={item.label} className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                {item.details ? (
                  <Details summary={summary}>
                    <Body text={item.details} />
                  </Details>
                ) : (
                  summary
                )}
              </div>
              {item.work && route?.name === "project" ? (
                <a href={buildHash(route)} className="shrink-0 text-xs">
                  {item.work.kind === "thread" ? "Abrir conversa" : "Abrir subagente"}
                </a>
              ) : null}
            </li>
          );
        })}
      </ul>
      {recap.next ? (
        <p className="m-0 text-fg-2">
          <span className="font-medium text-fg">Depois, uma por vez:</span>{" "}
          {recap.next.map((entry, index) => (
            <span key={entry.label}>
              {index > 0 ? ", depois " : ""}
              <Label entry={entry} />
            </span>
          ))}
        </p>
      ) : null}
    </Card>
  );
}
