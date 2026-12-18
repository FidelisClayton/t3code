import { useState } from "react";

import { StatusGlyph } from "~/components/parts";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { navigate, type Route } from "~/router";
import { respondToApproval, sendMessage, type CommandResult } from "~/state/commands";
import type { AgentView, ProjectView } from "~/state/projects";
import { ageText } from "~/state/supervisor";

import { boardColumns, stepText, type BoardCard } from "./board";
import { detailsKey, type CardDetails, type PainelDetails } from "./details";
import { useNow } from "./useNow";

const conversa = (view: ProjectView, agent: AgentView): Route => ({
  name: "project",
  environmentId: view.project.environmentId,
  projectId: view.project.id,
  tab: agent.orchestrator ? "relatorio" : "conversa",
  threadId: agent.id,
});

function Actions({
  card,
  details,
  expanded,
}: {
  card: BoardCard;
  details: CardDetails | undefined;
  expanded: boolean;
}) {
  const { agent } = card;
  const ref = { environmentId: agent.environmentId, threadId: agent.id };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(command: Promise<CommandResult>) {
    setBusy(true);
    setError(null);
    const result = await command;
    if (!result.ok) setError(result.error);
    setBusy(false);
  }
  const approval = agent.status === "waiting" && expanded ? details?.approval : null;
  return (
    <>
      {approval && (
        <div className="flex flex-col gap-2 rounded-lg bg-amber-wash px-3 py-2 ring-1 ring-amber/35">
          {approval.detail && (
            <code className="block max-h-24 overflow-auto font-mono text-xs break-words whitespace-pre-wrap">
              {approval.detail}
            </code>
          )}
          <div className="flex gap-2">
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => void run(respondToApproval(ref, approval.requestId, "accept"))}
            >
              Aprovar
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void run(respondToApproval(ref, approval.requestId, "decline"))}
            >
              Recusar
            </Button>
          </div>
        </div>
      )}
      {agent.status === "error" && (
        <div className="flex flex-col items-start gap-2">
          {details?.error && <p className="m-0 text-xs break-words text-del">{details.error}</p>}
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => void run(sendMessage(ref, "Tente de novo."))}
          >
            Tentar de novo
          </Button>
        </div>
      )}
      {error !== null && (
        <p role="alert" className="m-0 text-xs text-del">
          {error}
        </p>
      )}
    </>
  );
}

function Card({
  view,
  card,
  details,
  expanded,
  now,
}: {
  view: ProjectView;
  card: BoardCard;
  details: CardDetails | undefined;
  expanded: boolean;
  now: number;
}) {
  const { agent } = card;
  const step = stepText(agent.planProgress);
  return (
    <li
      className={cn(
        "flex flex-col gap-1.5 rounded-xl px-4 py-3 ring-1",
        expanded ? "bg-amber-wash ring-amber/40" : "ring-line-strong",
      )}
    >
      <p className="m-0 flex items-baseline gap-2 text-xs text-fg-3">
        <span className="min-w-0 truncate font-medium text-fg-2">{card.project}</span>
        <span className="ms-auto min-w-0 truncate">
          {[details?.provider, agent.model].filter(Boolean).join(" · ")}
        </span>
      </p>
      <button
        className="block w-full rounded text-start font-medium outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring active:opacity-80"
        onClick={() => navigate(conversa(view, agent))}
      >
        {agent.title}
      </button>
      <p className="m-0 text-fg-2">{agent.now}</p>
      <Actions card={card} details={details} expanded={expanded} />
      <p className="m-0 flex gap-2 text-xs text-fg-3 tabular-nums">
        <span>{ageText(Date.parse(agent.lastRunAt ?? agent.latestActivityAt), now)}</span>
        {step && <span className="ms-auto">{step}</span>}
      </p>
    </li>
  );
}

/** Columns by status; the first card that needs you is open, the rest stay compact. */
export function Board({
  projects,
  details,
}: {
  projects: ReadonlyArray<ProjectView>;
  details: PainelDetails;
}) {
  const now = useNow();
  const views = new Map(
    projects.flatMap((view) => view.agents.map((agent) => [agent.id, view] as const)),
  );
  return (
    <div className="@container">
      <div className="grid grid-cols-1 gap-3 @min-[34rem]:grid-cols-2 @min-[56rem]:grid-cols-4">
        {boardColumns(projects).map((column, columnIndex) => (
          <section
            key={column.status}
            aria-label={column.title}
            className="flex min-w-0 flex-col gap-2"
          >
            <h3
              className={cn(
                "m-0 flex items-center gap-2 font-semibold",
                column.status === "working" && "text-running",
              )}
            >
              <StatusGlyph status={column.status} decorative />
              {column.title}
              <span className="font-normal text-fg-3 tabular-nums">{column.cards.length}</span>
            </h3>
            {column.cards.length === 0 && (
              <p className="m-0 rounded-xl border border-dashed border-line px-4 py-3 text-fg-3">
                Nada aqui
              </p>
            )}
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {column.cards.map((card, index) => (
                <Card
                  key={`${card.agent.environmentId}/${card.agent.id}`}
                  view={views.get(card.agent.id)!}
                  card={card}
                  details={details.byThread.get(
                    detailsKey(card.agent.environmentId, card.agent.id),
                  )}
                  expanded={columnIndex === 0 && index === 0}
                  now={now}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
