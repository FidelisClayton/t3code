import { Plus } from "lucide-react";

import { StatusIcon } from "~/components/StatusIcon";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { navigate } from "~/router";
import type { ProjectWithThreads } from "~/state/shell";
import type { ThreadRef } from "~/state/thread";

export const ADD_PROJECT_COMMAND =
  "node apps/server/src/bin.ts project add <caminho> --base-dir ~/.t3/worktrees/t3code/maestro/.t3";

export function Sidebar(props: {
  ready: boolean;
  projects: readonly ProjectWithThreads[];
  selected: ThreadRef | null;
  onNewThread: (target: {
    environmentId: ProjectWithThreads["project"]["environmentId"];
    projectId: ProjectWithThreads["project"]["id"];
  }) => void;
}) {
  const { ready, projects, selected, onNewThread } = props;
  return (
    <aside
      aria-label="Barra lateral"
      className="flex h-full w-[260px] shrink-0 flex-col overflow-y-auto border-r border-line bg-sidebar px-3 py-3"
    >
      {!ready ? (
        <p className="px-2 text-fg-3">Carregando…</p>
      ) : projects.length === 0 ? (
        <div className="space-y-2 px-2 text-fg-2">
          <p>Nenhum projeto ainda. Adicione um com:</p>
          <pre className="overflow-x-auto rounded-md bg-hover p-2 text-xs whitespace-pre-wrap">
            <code>{ADD_PROJECT_COMMAND}</code>
          </pre>
        </div>
      ) : (
        projects.map(({ project, threads }) => (
          <section key={`${project.environmentId}/${project.id}`} className="mb-4">
            <div className="flex items-center justify-between pl-2">
              <h2 className="truncate text-xs font-medium text-fg-3">{project.title}</h2>
              <Button
                size="icon"
                aria-label={`Nova conversa em ${project.title}`}
                onClick={() =>
                  onNewThread({ environmentId: project.environmentId, projectId: project.id })
                }
              >
                <Plus className="size-3.5" aria-hidden />
              </Button>
            </div>
            {threads.length === 0 ? (
              <button
                className="mt-1 w-full rounded-md px-2.5 py-1.5 text-left text-fg-3 outline-offset-0 focus-visible:outline-2 focus-visible:outline-ring hover:bg-hover"
                onClick={() =>
                  onNewThread({ environmentId: project.environmentId, projectId: project.id })
                }
              >
                Nova conversa
              </button>
            ) : (
              <ul className="space-y-0.5">
                {threads.map((t) => {
                  const isSelected =
                    selected?.environmentId === t.environmentId && selected.threadId === t.id;
                  return (
                    <li key={t.id}>
                      <button
                        aria-current={isSelected ? "true" : undefined}
                        className={cn(
                          "flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-fg outline-offset-0 focus-visible:outline-2 focus-visible:outline-ring hover:bg-hover",
                          isSelected && "bg-accent-wash",
                        )}
                        onClick={() =>
                          navigate({
                            name: "thread",
                            ref: { environmentId: t.environmentId, threadId: t.id },
                          })
                        }
                      >
                        <StatusIcon status={t.status} />
                        <span className="truncate">{t.title}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ))
      )}
    </aside>
  );
}
