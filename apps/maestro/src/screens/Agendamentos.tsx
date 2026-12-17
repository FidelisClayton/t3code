import { reportedScheduledRunStatus } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { ChevronRight, FastForward, Pause, Play } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { formatDuration } from "~/lib/format";
import { cn } from "~/lib/utils";
import { buildHash } from "~/router";
import type { CommandResult } from "~/state/commands";
import { loadScheduledTaskRuns, skipNextScheduledRun } from "~/state/fork";
import {
  lineMarks,
  orderSchedules,
  relativeTime,
  rhythmText,
  type LineMarks,
} from "~/state/scheduleTimeline";
import {
  runScheduleNow,
  setScheduleEnabled,
  useSchedules,
  type ScheduleItem,
  type SchedulesState,
} from "~/state/scheduledTasks";

const STATUS = {
  never: { text: "Nunca rodou", tone: "text-fg-3" },
  running: { text: "Rodando", tone: "text-running" },
  queued: { text: "Na fila", tone: "text-fg-2" },
  succeeded: { text: "Concluída", tone: "text-working" },
  failed: { text: "Falhou", tone: "text-del" },
} as const;

const whenFormat = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

const OUTCOME = {
  succeeded: { text: "Concluída", tone: "text-working" },
  failed: { text: "Falhou", tone: "text-del" },
} as const;

type RunsResult = Awaited<ReturnType<typeof loadScheduledTaskRuns>>;

const canSkip = (item: ScheduleItem) =>
  (item.task.schedule.type === "interval" || item.task.schedule.type === "fixed_time") &&
  item.task.enabled &&
  item.task.nextRunAt !== null;

const keyOf = (item: ScheduleItem) => `${item.environmentId}:${item.task.id}`;

// shortcut: "now" is read once per visit, so relative labels do not tick; the stream rewrites them on any change.
const useNow = () => useState(() => DateTime.toEpochMillis(DateTime.nowUnsafe()))[0];

function RunStatus({ item }: { item: ScheduleItem }) {
  const status = STATUS[reportedScheduledRunStatus(item.task)];
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs", status.tone)}>
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {status.text}
    </span>
  );
}

const markClass = "flex min-w-[112px] flex-1 flex-col items-center gap-1 px-1 text-center";

function Line({ marks, now }: { marks: LineMarks<ScheduleItem>; now: number }) {
  return (
    <div className="overflow-x-auto rounded-xl bg-surface px-3 py-4 ring-1 ring-line">
      <ol
        aria-label="Linha do tempo das execuções"
        className="relative m-0 flex min-w-max list-none items-start p-0"
      >
        <span aria-hidden className="absolute inset-x-0 inset-bs-[5px] h-px bg-line-strong" />
        {marks.past.map(({ item, at }) => (
          <li key={`p${keyOf(item)}`} className={markClass}>
            <span
              aria-hidden
              className={cn(
                "relative size-[11px] rounded-full ring-2 ring-surface",
                item.task.lastRunStatus === "failed" ? "bg-del" : "bg-fg-3",
              )}
            />
            <span className="max-w-full truncate text-xs text-fg-2">{item.task.title}</span>
            <span className="text-xs text-fg-3">{relativeTime(at, now)}</span>
          </li>
        ))}
        <li className="flex min-w-[64px] flex-col items-center gap-1 px-1">
          <span aria-hidden className="relative h-[11px] w-0.5 rounded-full bg-accent" />
          <span className="text-xs font-medium text-accent-ink">agora</span>
        </li>
        {marks.next.map(({ item, at }, index) => (
          <li key={`n${keyOf(item)}`} className={markClass}>
            <span
              aria-hidden
              className={cn(
                "relative size-[11px] rounded-full ring-2 ring-surface",
                index === 0 ? "bg-accent" : "bg-fg-2",
              )}
            />
            <span className="max-w-full truncate text-xs text-fg">{item.task.title}</span>
            <span className="text-xs text-fg-3">{relativeTime(at, now)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function RunHistory({
  item,
  onLoadRuns,
}: {
  item: ScheduleItem;
  onLoadRuns: typeof loadScheduledTaskRuns;
}) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<RunsResult | null>(null);
  const toggle = async () => {
    const opening = !open;
    setOpen(opening);
    if (opening)
      setResult(await onLoadRuns(item.environmentId, { taskId: item.task.id, limit: 20 }));
  };
  return (
    <>
      <Button
        variant="ghost"
        aria-expanded={open}
        aria-label={`Histórico de ${item.task.title}`}
        onClick={toggle}
      >
        <ChevronRight
          aria-hidden
          className="size-3.5 motion-safe:transition-transform"
          style={open ? { rotate: "90deg" } : undefined}
        />
        Histórico
      </Button>
      {open ? (
        <div className="basis-full text-xs">
          {result === null ? (
            <p role="status" className="m-0 text-fg-3">
              Carregando…
            </p>
          ) : !result.ok ? (
            <p role="alert" className="m-0 text-del">
              {result.error}
            </p>
          ) : result.value.runs.length === 0 ? (
            <p className="m-0 text-fg-3">Nenhuma execução registrada ainda.</p>
          ) : (
            <ul
              aria-label={`Execuções de ${item.task.title}`}
              className="m-0 flex list-none flex-col gap-1 p-0"
            >
              {result.value.runs.map((run) => {
                const outcome = OUTCOME[run.outcome as keyof typeof OUTCOME];
                return (
                  <li key={run.startedAt} className="flex flex-wrap items-baseline gap-x-3">
                    <span className="tabular-nums text-fg-2">
                      {whenFormat.format(Date.parse(run.startedAt))}
                    </span>
                    <span className={outcome?.tone ?? "text-fg-2"}>
                      {outcome?.text ?? run.outcome}
                    </span>
                    {run.finishedAt ? (
                      <span className="tabular-nums text-fg-3">
                        {formatDuration(Date.parse(run.finishedAt) - Date.parse(run.startedAt))}
                      </span>
                    ) : null}
                    {run.threadId ? (
                      <a
                        href={buildHash({
                          name: "thread",
                          ref: { environmentId: item.environmentId, threadId: run.threadId },
                        })}
                        className="text-accent-ink underline-offset-2 [@media(hover:hover)_and_(pointer:fine)]:hover:underline focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        Abrir conversa
                      </a>
                    ) : null}
                    {run.error ? (
                      <span className="min-w-0 truncate text-del">{run.error}</span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </>
  );
}

function Actions({
  item,
  busy,
  onToggle,
  onRun,
  onSkip,
  size,
}: {
  item: ScheduleItem;
  busy: boolean;
  onToggle: () => void;
  onRun: () => void;
  onSkip: () => void;
  size?: "compact" | undefined;
}) {
  const variant = size === "compact" ? "ghost" : "outline";
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
      <Button variant={variant} disabled={busy || !item.canOperate} onClick={onRun}>
        <Play aria-hidden className="size-3.5" />
        Rodar agora
      </Button>
      {canSkip(item) ? (
        <Button variant={variant} disabled={busy || !item.canOperate} onClick={onSkip}>
          <FastForward aria-hidden className="size-3.5" />
          Pular próxima
        </Button>
      ) : null}
      <Button variant={variant} disabled={busy || !item.canOperate} onClick={onToggle}>
        {item.task.enabled ? (
          <Pause aria-hidden className="size-3.5" />
        ) : (
          <Play aria-hidden className="size-3.5" />
        )}
        {item.task.enabled ? "Pausar" : "Retomar"}
      </Button>
    </div>
  );
}

function NextCard({
  item,
  now,
  actions,
}: {
  item: ScheduleItem;
  now: number;
  actions: React.ReactNode;
}) {
  const { task } = item;
  return (
    <section
      aria-labelledby="agendamento-proximo"
      className="flex flex-col gap-3 rounded-xl bg-surface p-4 ring-1 ring-accent/50"
    >
      <p className="m-0 text-xs font-medium text-accent-ink">
        Próxima a rodar · {task.nextRunAt ? relativeTime(task.nextRunAt, now) : ""}
      </p>
      <div>
        <h2 id="agendamento-proximo" className="m-0 text-[15px] font-semibold">
          {task.title}
        </h2>
        <p className="m-0 mt-0.5 text-fg-2">
          {rhythmText(task.schedule)}
          {item.projectTitle ? ` · ${item.projectTitle}` : ""}
        </p>
      </div>
      <p className="m-0 line-clamp-3 text-fg-2">{task.prompt}</p>
      <dl className="m-0 flex flex-wrap gap-x-5 gap-y-1 text-xs text-fg-3">
        <div className="flex gap-1.5">
          <dt>Próxima</dt>
          <dd className="m-0 text-fg-2">
            {task.nextRunAt ? whenFormat.format(Date.parse(task.nextRunAt)) : "sem data"}
          </dd>
        </div>
        <div className="flex items-center gap-1.5">
          <dt>Última</dt>
          <dd className="m-0 flex items-center gap-1.5">
            <RunStatus item={item} />
            {task.lastRunAt ? (
              <span className="tabular-nums">{relativeTime(task.lastRunAt, now)}</span>
            ) : null}
          </dd>
        </div>
        <div className="flex gap-1.5">
          <dt>Execuções</dt>
          <dd className="m-0 tabular-nums text-fg-2">{task.runCount}</dd>
        </div>
      </dl>
      {task.lastRunStatus === "failed" && task.lastRunError ? (
        <p className="m-0 text-xs text-del">{task.lastRunError}</p>
      ) : null}
      {actions}
    </section>
  );
}

function CompactRow({
  item,
  now,
  actions,
}: {
  item: ScheduleItem;
  now: number;
  actions: React.ReactNode;
}) {
  const { task } = item;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 border-bs border-line px-4 py-2.5 first:border-bs-0">
      <div className="min-w-[180px] flex-1">
        <p className="m-0 truncate font-medium">{task.title}</p>
        <p className="m-0 truncate text-xs text-fg-3">
          {rhythmText(task.schedule)}
          {item.projectTitle ? ` · ${item.projectTitle}` : ""}
        </p>
      </div>
      {task.enabled ? (
        <span className="w-28 text-xs text-fg-2 tabular-nums">
          {task.nextRunAt ? relativeTime(task.nextRunAt, now) : "sem próxima"}
        </span>
      ) : (
        <span className="w-28 text-xs font-medium text-amber-ink">Pausada</span>
      )}
      <span className="w-24">
        <RunStatus item={item} />
      </span>
      {actions}
    </li>
  );
}

export function Agendamentos() {
  return (
    <AgendamentosView
      schedules={useSchedules()}
      onRun={runScheduleNow}
      onSetEnabled={setScheduleEnabled}
      onSkip={skipNextScheduledRun}
      onLoadRuns={loadScheduledTaskRuns}
    />
  );
}

export function AgendamentosView({
  schedules: { ready, failed, items },
  onRun,
  onSetEnabled,
  onSkip,
  onLoadRuns,
}: {
  schedules: SchedulesState;
  onRun: typeof runScheduleNow;
  onSetEnabled: typeof setScheduleEnabled;
  onSkip: typeof skipNextScheduledRun;
  onLoadRuns: typeof loadScheduledTaskRuns;
}) {
  const now = useNow();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const act = async (item: ScheduleItem, command: () => Promise<CommandResult>) => {
    setBusy(keyOf(item));
    setError(null);
    const result = await command();
    setBusy(null);
    if (!result.ok) setError(result.error);
  };
  const actionsFor = (item: ScheduleItem, size?: "compact") => (
    <>
      <Actions
        item={item}
        size={size}
        busy={busy === keyOf(item)}
        onRun={() => act(item, () => onRun(item.environmentId, item.task.id))}
        onSkip={() =>
          act(item, async () => {
            const result = await onSkip(item.environmentId, { taskId: item.task.id });
            return result.ok ? { ok: true, value: undefined } : result;
          })
        }
        onToggle={() =>
          act(item, () => onSetEnabled(item.environmentId, item.task.id, !item.task.enabled))
        }
      />
      <RunHistory item={item} onLoadRuns={onLoadRuns} />
    </>
  );

  const ordered = orderSchedules(items);
  const [first, ...rest] = ordered;
  const prominent = first?.task.enabled && first.task.nextRunAt !== null ? first : null;
  const others = prominent ? rest : ordered;

  return (
    <div className="h-full overflow-y-auto scrollbar-gutter-both">
      <div className="mx-auto flex max-w-[880px] flex-col gap-5 p-6">
        <header>
          <h1 className="m-0 text-lg font-semibold text-fg">Agendamentos</h1>
          <p className="m-0 mt-1 text-fg-2">
            Tarefas que rodam sozinhas. O que rodou por último fica à esquerda de agora, o que vem a
            seguir, à direita.
          </p>
        </header>
        {error ? (
          <p role="alert" className="m-0 text-xs text-del">
            {error}
          </p>
        ) : null}
        {!ready && items.length === 0 ? (
          <p role="status" className="m-0 text-fg-3">
            Carregando…
          </p>
        ) : failed && items.length === 0 ? (
          <p role="alert" className="m-0 text-del">
            Não foi possível ler os agendamentos.
          </p>
        ) : items.length === 0 ? (
          <p className="m-0 text-fg-3">Nenhum agendamento ainda.</p>
        ) : (
          <>
            <Line marks={lineMarks(items)} now={now} />
            {prominent ? (
              <NextCard item={prominent} now={now} actions={actionsFor(prominent)} />
            ) : null}
            {others.length > 0 ? (
              <ul
                aria-label="Outros agendamentos"
                className="m-0 list-none overflow-clip rounded-xl bg-surface p-0 ring-1 ring-line"
              >
                {others.map((item) => (
                  <CompactRow
                    key={keyOf(item)}
                    item={item}
                    now={now}
                    actions={actionsFor(item, "compact")}
                  />
                ))}
              </ul>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
