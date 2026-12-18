import { Dialog } from "@base-ui/react/dialog";
import { useState, type KeyboardEvent } from "react";

import { EventMark, Keys } from "~/components/parts";
import { TaskRing } from "~/components/Sidebar";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { navigate, parseHash } from "~/router";
import { useInboxCount } from "~/state/inbox";
import { useProjects } from "~/state/projects";
import type { ThreadStatus } from "~/state/status";
import { useResume, type SinceEntry } from "~/state/resume";

const CHANGES: ReadonlyArray<{ kind: SinceEntry["change"]; one: string; many: string }> = [
  { kind: "waiting", one: "esperando você", many: "esperando você" },
  { kind: "failed", one: "com erro", many: "com erro" },
  { kind: "finished", one: "concluído", many: "concluídos" },
];

const CHANGE_STATUS: Record<SinceEntry["change"], ThreadStatus> = {
  waiting: "waiting",
  failed: "error",
  finished: "done",
};

const CLOCK = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const hhmm = (iso: string) => CLOCK.format(Date.parse(iso));

function Card({ onClose }: { onClose: () => void }) {
  const { since, target, minutes, recap, leftAt } = useResume();
  const { projects } = useProjects();
  const inboxCount = useInboxCount();
  const [filter, setFilter] = useState<string | null>(null);

  const route = target ? parseHash(target.route) : null;
  const projectView =
    route?.name === "project"
      ? projects.find(
          (p) =>
            p.project.id === route.projectId && p.project.environmentId === route.environmentId,
        )
      : undefined;
  const agent =
    route?.name === "project"
      ? projectView?.agents.find((a) => a.id === route.threadId)
      : undefined;
  const projectTitle = (entry: SinceEntry) =>
    projects.find(
      (p) => p.project.id === entry.projectId && p.project.environmentId === entry.environmentId,
    )?.project.title ?? "Projeto";

  const chips = [...new Map(since.map((e) => [e.projectId, projectTitle(e)]))];
  const shown = filter === null ? since : since.filter((e) => e.projectId === filter);

  const resume = () => {
    if (route) navigate(route);
    onClose();
  };
  // Enter resumes, except on a button, where Enter already clicks it.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter" && !(event.target as HTMLElement).closest("button")) resume();
  };

  return (
    <div onKeyDown={onKeyDown} className="flex flex-col gap-4">
      <header>
        <Dialog.Title className="text-[15px] font-semibold">
          {target ? "Você parou aqui" : "Você está aqui"}
        </Dialog.Title>
        {target && (
          <Dialog.Description className="mt-0.5 text-fg-2">
            {[projectView?.project.title, agent?.title].filter(Boolean).join(" · ") || "Projeto"}
            {leftAt && <span className="text-fg-3"> · {hhmm(leftAt)}</span>}
          </Dialog.Description>
        )}
      </header>

      {target && (
        <section aria-labelledby="rc-desde" className="flex flex-col gap-2">
          <h3 id="rc-desde" className="font-semibold">
            Desde que você saiu · {minutes} min
          </h3>
          {recap !== null && <p className="text-fg-2">{recap}</p>}
          {since.length === 0 ? (
            recap === null && <p className="text-fg-2">Nada mudou.</p>
          ) : (
            <>
              <ul className="flex flex-wrap gap-x-4 gap-y-1 text-fg-2">
                {CHANGES.map(({ kind, one, many }) => {
                  const n = shown.filter((e) => e.change === kind).length;
                  return (
                    n > 0 && (
                      <li key={kind} className="flex items-center gap-1.5">
                        <EventMark kind={kind} />
                        {n} {n === 1 ? one : many}
                      </li>
                    )
                  );
                })}
              </ul>
              <div role="group" aria-label="Filtrar por projeto" className="flex flex-wrap gap-1.5">
                {[[null, "Todos"] as const, ...chips].map(([id, label]) => (
                  <button
                    key={id ?? "all"}
                    type="button"
                    aria-pressed={filter === id}
                    onClick={() => setFilter(id)}
                    className={cn(
                      "cursor-default rounded-md px-2 py-0.5 text-xs ring-1",
                      filter === id
                        ? "bg-accent-wash text-accent-ink ring-accent/40"
                        : "text-fg-2 ring-line",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <ul className="divide-y divide-line border-y border-line">
                {shown.map((entry) => {
                  const live = projects
                    .flatMap((p) => p.agents)
                    .find(
                      (a) => a.environmentId === entry.environmentId && a.id === entry.threadId,
                    );
                  return (
                    <li
                      key={`${entry.environmentId}/${entry.threadId}`}
                      className="flex items-start gap-2 py-1.5"
                    >
                      <span className="mt-[3px] flex w-3.5 shrink-0 justify-center">
                        <TaskRing
                          status={live?.status ?? CHANGE_STATUS[entry.change]}
                          plan={live?.planProgress ?? null}
                        />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">
                          {entry.title}
                          <span className="text-fg-3"> · {projectTitle(entry)}</span>
                        </span>
                        {live && live.now !== "" && (
                          <span className="block truncate text-xs text-fg-3">{live.now}</span>
                        )}
                      </span>
                      <span className="shrink-0 text-fg-3">{hhmm(entry.at)}</span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      )}

      <footer className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
        {target && (
          <Button variant="primary" className="h-8 gap-2 px-3" onClick={resume}>
            Retomar <Keys combo="Enter" />
          </Button>
        )}
        {inboxCount > 0 && (
          <Button
            variant="outline"
            className="h-8 px-3"
            onClick={() => {
              navigate({ name: "caixa", ref: null });
              onClose();
            }}
          >
            Ver Caixa de decisões ({inboxCount})
          </Button>
        )}
        <Button className="ms-auto h-8 gap-2 px-3" onClick={onClose}>
          Fechar <Keys combo="Escape" />
        </Button>
      </footer>
    </div>
  );
}

export function ResumeCard({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40" />
        <Dialog.Popup
          aria-modal="true"
          className="fixed inset-bs-16 inset-e-4 z-50 max-h-[calc(100dvh-5rem)] w-[28rem] overflow-y-auto max-w-[calc(100vw-2rem)] rounded-lg bg-popover p-4 shadow-[var(--shadow-pop)] ring-1 ring-line-strong"
        >
          <Card onClose={onClose} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
