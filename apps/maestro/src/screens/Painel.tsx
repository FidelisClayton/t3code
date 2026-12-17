import { useAtomValue } from "@effect/atom-react";
import { enabledEnvironmentIds } from "@t3tools/client-runtime/state/connections";
import * as DateTime from "effect/DateTime";
import { Bookmark } from "lucide-react";
import { useState } from "react";

import { Keys, EventMark, Segments, StatusGlyph } from "~/components/parts";
import { STATUS_LABEL } from "~/components/StatusIcon";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { navigate, parseHash, type Route } from "~/router";
import { Board } from "~/components/painel/Board";
import { usePainelDetails } from "~/components/painel/details";
import { FirstRun } from "~/components/painel/FirstRun";
import { Timeline, type TimelineThread } from "~/components/painel/Timeline";
import { useConnection } from "~/state/connection";
import { deriveFirstRun, readDismissed, writeDismissed } from "~/state/firstRun";
import { useProjects, type ProjectView } from "~/state/projects";
import { environmentCatalog } from "~/state/atoms";
import { useProviders } from "~/state/providers";
import { useResume, type SinceEntry } from "~/state/resume";
import { ageText, useSupervisor } from "~/state/supervisor";

const VIEW_KEY = "maestro.painel.view";
type TasksView = "tabela" | "quadro";

/** localStorage can throw (blocked site data, private windows), so every access is guarded. */
function readView(): TasksView {
  try {
    return globalThis.localStorage?.getItem(VIEW_KEY) === "quadro" ? "quadro" : "tabela";
  } catch {
    return "tabela";
  }
}

function writeView(view: TasksView) {
  try {
    globalThis.localStorage.setItem(VIEW_KEY, view);
  } catch {
    // Storage is unavailable: the choice lasts until reload.
  }
}

const SINCE_LABEL: Record<SinceEntry["change"], string> = {
  waiting: "espera você",
  failed: "falhou",
  finished: "terminou",
};

const conversa = (view: ProjectView, threadId = view.agents[0]?.id ?? null): Route => ({
  name: "project",
  environmentId: view.project.environmentId,
  projectId: view.project.id,
  tab: "conversa",
  threadId,
});

const CLOCK = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });

function minutesSince(iso: string): string {
  const min = Math.max(
    0,
    Math.round((DateTime.toEpochMillis(DateTime.nowUnsafe()) - Date.parse(iso)) / 60_000),
  );
  if (min < 60) return `${min} min`;
  return min < 1440 ? `${Math.floor(min / 60)} h` : `${Math.floor(min / 1440)} d`;
}

function Resume({ projects }: { projects: ReadonlyArray<ProjectView> }) {
  const { target } = useResume();
  const route = target === null ? null : parseHash(target.route);
  let names: string[] = [];
  if (route?.name === "project") {
    const view = projects.find(
      (p) => p.project.environmentId === route.environmentId && p.project.id === route.projectId,
    );
    const agent = view?.agents.find((a) => a.id === route.threadId);
    names = [view?.project.title, agent?.title].filter((n): n is string => n !== undefined);
  } else if (route?.name === "caixa") names = ["Caixa de decisões"];
  const away = target !== null;
  const heading = away ? "Você parou aqui" : "Você está aqui";
  return (
    <section
      aria-label={heading}
      className={cn(
        "flex items-center gap-3 rounded-xl px-4 py-3 ring-1",
        away ? "bg-amber-wash ring-amber/35" : "ring-line-strong",
      )}
    >
      {away ? (
        <Bookmark className="size-4 shrink-0 fill-amber text-amber" aria-hidden />
      ) : (
        <StatusGlyph status="working" />
      )}
      <p className="min-w-0 flex-1 truncate">
        <span className={cn("font-semibold", away && "text-amber-ink")}>{heading}</span>
        {names.map((name) => (
          <span key={name}>
            <span className="text-fg-3"> · </span>
            <span className="font-medium">{name}</span>
          </span>
        ))}
      </p>
      {route !== null && (
        <Button variant="outline" className="gap-2" onClick={() => navigate(route)}>
          Retomar <Keys />
        </Button>
      )}
    </section>
  );
}

function Row({ view }: { view: ProjectView }) {
  const waiting = view.status === "waiting";
  const go = () => navigate(conversa(view));
  const first = view.agents[0];
  // The supervisor's tarefa line, else the first agent's line (with its age when the supervisor wrote it).
  const line =
    view.line ?? (first?.nowSource === "supervisor" ? { text: first.now, at: first.nowAt! } : null);
  return (
    <tr
      onClick={go}
      className="cursor-default border-b border-line [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover"
    >
      <td className="py-3 pr-4 whitespace-nowrap">
        <button
          className="rounded font-medium"
          onClick={(e) => {
            e.stopPropagation();
            go();
          }}
        >
          {view.project.title}
        </button>
      </td>
      <td className="py-3 pr-4">
        {view.agents.length === 0 ? (
          <span className="text-fg-3">Nenhum</span>
        ) : (
          <Segments statuses={view.segments.shown} more={view.segments.more} />
        )}
      </td>
      <td className="max-w-44 truncate py-3 pr-4 text-fg-2">
        {line ? (
          <>
            <span>{line.text}</span>
            <span className="text-fg-3"> · {ageText(line.at)}</span>
          </>
        ) : (
          (view.agents[0]?.now ?? "–")
        )}
      </td>
      <td className="py-3 pr-4 text-right whitespace-nowrap text-fg-2">
        {view.agents[0] ? minutesSince(view.agents[0].latestActivityAt) : "–"}
      </td>
      <td className="py-3">
        <button
          className={cn(
            "inline-flex items-center gap-2 whitespace-nowrap",
            waiting &&
              "rounded-full bg-amber-wash px-2 py-0.5 text-amber-ink ring-1 ring-amber/40 ring-inset",
          )}
          onClick={(e) => {
            e.stopPropagation();
            if (waiting) navigate({ name: "caixa", ref: null });
            else go();
          }}
        >
          <span aria-hidden>
            <StatusGlyph status={view.status} />
          </span>
          {STATUS_LABEL[view.status]}
        </button>
      </td>
    </tr>
  );
}

export function Painel() {
  const { ready, projects } = useProjects();
  const { since, recap } = useResume();
  const supervisor = useSupervisor();
  const details = usePainelDetails();
  const catalog = useAtomValue(environmentCatalog.catalogValueAtom);
  const providers = useProviders(enabledEnvironmentIds(catalog).next().value ?? null);
  const connection = useConnection();
  const [dismissed, setDismissed] = useState(readDismissed);
  const [view, setView] = useState(readView);
  const inProgress = projects.filter((view) => view.agents.length > 0);
  const firstRun = deriveFirstRun({
    paired: connection === "connected",
    providers: providers.filter((provider) => provider.available).length,
    projects: projects.length,
    threads: details.threadCount,
  });
  const checklist =
    ready && !dismissed && !firstRun.complete ? (
      <FirstRun
        steps={firstRun.steps}
        onDismiss={() => {
          writeDismissed();
          setDismissed(true);
        }}
      />
    ) : null;
  const timelineThreads = new Map<string, TimelineThread>(
    projects.flatMap((project) =>
      project.agents.map((agent) => [
        agent.id,
        { title: agent.title, project: project.project.title, route: conversa(project, agent.id) },
      ]),
    ),
  );
  if (ready && projects.length === 0) {
    return (
      <div className="mx-auto w-full max-w-[1000px] space-y-3 px-6">
        {checklist}
        <h2 className="text-sm font-semibold">Nenhuma tarefa ainda</h2>
        <p className="text-fg-2">
          Adicione um projeto pelo terminal, a partir da raiz do repositório:
        </p>
        <pre className="rounded-lg bg-hover p-3">
          node apps/server/src/bin.ts project add {"<caminho>"} --base-dir $B
        </pre>
        <p className="text-fg-3">
          O `$B` e o resto do passo a passo estão em apps/maestro/README.md.
        </p>
      </div>
    );
  }
  return (
    <div className="mx-auto w-full max-w-[1000px] space-y-8 px-6">
      {checklist}
      <Resume projects={projects} />
      <section aria-labelledby="tarefas">
        <div className="mb-2 flex items-center gap-3">
          <h2 id="tarefas" className="text-sm font-semibold">
            Tarefas em andamento
          </h2>
          <div role="group" aria-label="Visão das tarefas" className="ms-auto flex gap-1">
            {(["tabela", "quadro"] as const).map((option) => (
              <Button
                key={option}
                aria-pressed={view === option}
                className={cn(view === option && "bg-hover text-fg")}
                onClick={() => {
                  writeView(option);
                  setView(option);
                }}
              >
                {option === "tabela" ? "Tabela" : "Quadro"}
              </Button>
            ))}
          </div>
        </div>
        {view === "quadro" ? (
          <Board projects={inProgress} details={details} />
        ) : (
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-line text-xs text-fg-3">
                {["Tarefa", "Agentes", "Agora", "Tempo", "Status"].map((h) => (
                  <th
                    key={h}
                    scope="col"
                    className={cn("py-2 pr-4 font-medium", h === "Tempo" && "text-right")}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {inProgress.map((view) => (
                <Row key={`${view.project.environmentId}/${view.project.id}`} view={view} />
              ))}
              {inProgress.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-3 text-sm text-fg-3">
                    Nenhuma tarefa em andamento.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </section>
      <Timeline supervisor={supervisor} threads={timelineThreads} />
      {(since.length > 0 || recap !== null) && (
        <section aria-labelledby="desde">
          <h2 id="desde" className="mb-2 text-sm font-semibold">
            Desde que você saiu
          </h2>
          {recap !== null && <p className="mb-3 text-fg-2">{recap}</p>}
          <ul className="divide-y divide-line border-y border-line">
            {since.map((entry) => (
              <li key={`${entry.environmentId}/${entry.threadId}`}>
                <button
                  className="flex w-full items-center gap-3 py-2.5 text-left"
                  onClick={() =>
                    navigate({
                      name: "project",
                      environmentId: entry.environmentId,
                      projectId: entry.projectId,
                      tab: "conversa",
                      threadId: entry.threadId,
                    })
                  }
                >
                  <span className="w-24 shrink-0 text-fg-3">
                    {CLOCK.format(Date.parse(entry.at))}
                  </span>
                  <span className="grid w-3 shrink-0 place-items-center">
                    <EventMark kind={entry.change} />
                  </span>
                  <span>
                    <span className="font-medium">{entry.title}</span> {SINCE_LABEL[entry.change]}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
