// oxlint-disable effecttsgo/global-date -- UI code runs in React render, outside an Effect runtime.
import { CircleCheck, CircleX, Flag } from "lucide-react";

import { cn } from "~/lib/utils";
import { buildHash, type Tab } from "~/router";
import { dismissMilestone, type Milestone, type MilestoneKind } from "~/state/milestones";

const KIND = {
  "parte-pronta": { label: "Parte pronta", Icon: CircleCheck, tone: "text-working" },
  "parte-falhou": { label: "Parte falhou", Icon: CircleX, tone: "text-del" },
  "objetivo-concluido": { label: "Objetivo concluído", Icon: Flag, tone: "text-accent-ink" },
} as const satisfies Record<MilestoneKind, unknown>;

function ago(at: number): string {
  const minutes = Math.max(0, Math.round((Date.now() - at) / 60_000));
  return minutes < 60 ? `há ${minutes} min` : `há ${Math.floor(minutes / 60)} h`;
}

const link =
  "text-[13px] text-accent-ink underline decoration-accent/40 underline-offset-4 active:opacity-70";

export function MilestoneCard({ milestone }: { milestone: Milestone }) {
  const { label, Icon, tone } = KIND[milestone.kind];
  const route = (tab: Tab, threadId: Milestone["threadId"]) =>
    buildHash({
      name: "project",
      environmentId: milestone.environmentId,
      projectId: milestone.projectId,
      tab,
      threadId,
    });
  return (
    <li className="flex min-w-0 flex-col gap-1 rounded-xl px-3 py-2 ring-1 ring-line">
      <div className="flex min-w-0 items-center gap-1.5 text-xs">
        <Icon className={cn("size-3.5 shrink-0", tone)} aria-hidden />
        <span className={cn("shrink-0 font-medium", tone)}>{label}</span>
        <span className="min-w-0 truncate text-fg-3">
          {milestone.orchestratorTitle}
          {milestone.partTitle !== null && ` → ${milestone.partTitle}`}
        </span>
        <span className="ms-auto shrink-0 text-fg-3">{ago(milestone.at)}</span>
      </div>
      <p className="m-0 line-clamp-2 text-[13px] text-fg-2">{milestone.text}</p>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        <a href={route("relatorio", milestone.orchestratorId)} className={link}>
          Abrir relatório
        </a>
        {milestone.kind !== "objetivo-concluido" && (
          <a href={route("conversa", milestone.threadId)} className={link}>
            Abrir conversa
          </a>
        )}
        <button
          type="button"
          onClick={() => dismissMilestone(milestone.id)}
          className="cursor-default text-[13px] text-fg-3 active:opacity-70 [@media(hover:hover)_and_(pointer:fine)]:hover:text-fg"
        >
          Dispensar
        </button>
      </div>
    </li>
  );
}

export function MilestoneList({ milestones }: { milestones: ReadonlyArray<Milestone> }) {
  if (milestones.length === 0) return null;
  return (
    <section aria-label="Marcos" className="flex flex-col gap-2 p-3">
      <h3 className="m-0 px-1 text-xs font-medium text-fg-3">Marcos</h3>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {milestones.map((milestone) => (
          <MilestoneCard key={milestone.id} milestone={milestone} />
        ))}
      </ul>
    </section>
  );
}
