import { reportedScheduledRunStatus } from "@t3tools/contracts/scheduledTask";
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
    <div className="rounded-xl bg-surface ring-1 ring-line">
      <div className="flex justify-between px-4 pt-3 text-xs text-fg-3">
        <span>Últimas</span>
        <span>Próximas</span>
      </div>
      <div className="overflow-x-auto px-3 pb-4 pt-3">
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
    </div>
  );
}

const REASON = "Só o dono deste servidor pode operar.";

type Pending = "run" | "skip" | "toggle";
type Controls = {
  busy: Pending | null;
  onToggle: () => void;
  onRun: () => void;
  onSkip: () => void;
};

function useRunHistory(item: ScheduleItem, onLoadRuns: typeof loadScheduledTaskRuns) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<RunsResult | null>(null);
  const toggle = async () => {
    const opening = !open;
    setOpen(opening);
    if (opening)
      setResult(await onLoadRuns(item.environmentId, { taskId: item.task.id, limit: 20 }));
  };
  const button = (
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
  );
  const blank = <span aria-hidden className="@max-[34rem]:hidden" />;
  const panel = open ? (
    <div className="col-span-full text-xs">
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
          className="@container m-0 flex list-none flex-col gap-1.5 p-0"
        >
          {result.value.runs.map((run) => {
            const outcome = OUTCOME[run.outcome as keyof typeof OUTCOME];
            return (
              <li
                key={run.startedAt}
                className="flex flex-wrap items-baseline gap-x-3 @[34rem]:grid @[34rem]:grid-cols-[9.5rem_5rem_4.5rem_auto_minmax(0,1fr)]"
              >
                <span className="tabular-nums text-fg-2">
                  {whenFormat.format(Date.parse(run.startedAt))}
                </span>
                <span className={outcome?.tone ?? "text-fg-2"}>{outcome?.text ?? run.outcome}</span>
                {run.finishedAt ? (
                  <span className="tabular-nums text-fg-3">
                    {formatDuration(Date.parse(run.finishedAt) - Date.parse(run.startedAt))}
                  </span>
                ) : (
                  blank
                )}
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
                ) : (
                  blank
                )}
                {run.error ? (
                  <span
                    // oxlint-disable-next-line t3code/no-native-title-tooltip -- Maestro has no Tooltip component; the title only reveals text the row truncates
                    title={run.error}
                    className="min-w-0 truncate text-del"
                  >
                    {run.error}
                  </span>
                ) : (
                  blank
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  ) : null;
  return { button, panel };
}

function Actions({
  item,
  controls,
  history,
  size,
}: {
  item: ScheduleItem;
  controls: Controls;
  history: React.ReactNode;
  size?: "compact" | undefined;
}) {
  const variant = size === "compact" ? "ghost" : "outline";
  const { busy } = controls;
  const disabled = busy !== null || !item.canOperate;
  return (
    <div
      // oxlint-disable-next-line t3code/no-native-title-tooltip -- Maestro has no Tooltip component; a disabled button takes no hover, so the title on its wrapper says why
      title={item.canOperate ? undefined : REASON}
      className="flex shrink-0 flex-wrap items-center gap-1.5"
    >
      <Button variant={variant} disabled={disabled} onClick={controls.onRun}>
        <Play aria-hidden className="size-3.5" />
        {busy === "run" ? "Rodando…" : "Rodar agora"}
      </Button>
      {canSkip(item) ? (
        <Button variant={variant} disabled={disabled} onClick={controls.onSkip}>
          <FastForward aria-hidden className="size-3.5" />
          {busy === "skip" ? "Pulando…" : "Pular próxima"}
        </Button>
      ) : null}
      <Button variant={variant} disabled={disabled} onClick={controls.onToggle}>
        {item.task.enabled ? (
          <Pause aria-hidden className="size-3.5" />
        ) : (
          <Play aria-hidden className="size-3.5" />
        )}
        {busy === "toggle"
          ? item.task.enabled
            ? "Pausando…"
            : "Retomando…"
          : item.task.enabled
            ? "Pausar"
            : "Retomar"}
      </Button>
      {history}
    </div>
  );
}

type RowProps = {
  item: ScheduleItem;
  now: number;
  controls: Controls;
  error: string | null;
  onLoadRuns: typeof loadScheduledTaskRuns;
};

function NextCard({ item, now, controls, error, onLoadRuns }: RowProps) {
  const { task } = item;
  const history = useRunHistory(item, onLoadRuns);
  return (
    <section
      aria-labelledby="agendamento-proximo"
      className="grid gap-3 rounded-xl bg-surface p-4 ring-1 ring-accent/50"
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
      <Actions item={item} controls={controls} history={history.button} />
      {error ? (
        <p role="alert" className="m-0 text-xs text-del">
          {error}
        </p>
      ) : null}
      {history.panel}
    </section>
  );
}

function CompactRow({ item, now, controls, error, onLoadRuns }: RowProps) {
  const { task } = item;
  const history = useRunHistory(item, onLoadRuns);
  return (
    <li className="@container border-bs border-line px-4 py-2.5 first:border-bs-0">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 @[52rem]:grid-cols-[minmax(0,1fr)_7rem_6rem_auto]">
        <div className="col-span-2 min-w-0 @[52rem]:col-span-1">
          <p className="m-0 truncate font-medium">{task.title}</p>
          <p className="m-0 truncate text-xs text-fg-3">
            {rhythmText(task.schedule)}
            {item.projectTitle ? ` · ${item.projectTitle}` : ""}
          </p>
        </div>
        {task.enabled ? (
          <span className="text-xs text-fg-2 tabular-nums">
            {task.nextRunAt ? relativeTime(task.nextRunAt, now) : "sem próxima"}
          </span>
        ) : (
          <span className="text-xs font-medium text-amber-ink">Pausada</span>
        )}
        <RunStatus item={item} />
        <div className="col-span-2 @[52rem]:col-span-1">
          <Actions item={item} controls={controls} history={history.button} size="compact" />
        </div>
        {error ? (
          <p role="alert" className="col-span-full m-0 text-xs text-del">
            {error}
          </p>
        ) : null}
        {history.panel}
      </div>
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
  const [busy, setBusy] = useState<{ key: string; action: Pending } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);

  const act = async (
    item: ScheduleItem,
    action: Pending,
    command: () => Promise<CommandResult>,
  ) => {
    setBusy({ key: keyOf(item), action });
    setError(null);
    const result = await command();
    setBusy(null);
    if (!result.ok) setError({ key: keyOf(item), message: result.error });
  };
  const rowProps = (item: ScheduleItem): RowProps => ({
    item,
    now,
    onLoadRuns,
    error: error?.key === keyOf(item) ? error.message : null,
    controls: {
      busy: busy?.key === keyOf(item) ? busy.action : null,
      onRun: () => act(item, "run", () => onRun(item.environmentId, item.task.id)),
      onSkip: () =>
        act(item, "skip", async () => {
          const result = await onSkip(item.environmentId, { taskId: item.task.id });
          return result.ok ? { ok: true, value: undefined } : result;
        }),
      onToggle: () =>
        act(item, "toggle", () =>
          onSetEnabled(item.environmentId, item.task.id, !item.task.enabled),
        ),
    },
  });

  const ordered = orderSchedules(items);
  const [first, ...rest] = ordered;
  const prominent = first?.task.enabled && first.task.nextRunAt !== null ? first : null;
  const others = prominent ? rest : ordered;

  return (
    <div className="h-full overflow-y-auto [scrollbar-gutter:stable] min-[52rem]:scrollbar-gutter-both">
      <div className="mx-auto flex w-full max-w-[880px] flex-col gap-4 p-4 min-[52rem]:p-6">
        <header>
          <h1 className="m-0 text-lg font-semibold text-fg">Agendamentos</h1>
          <p className="m-0 mt-1 text-fg-2">Tarefas que rodam sozinhas.</p>
        </header>
        {!ready && items.length === 0 ? (
          <p role="status" className="m-0 text-fg-3">
            Carregando…
          </p>
        ) : failed && items.length === 0 ? (
          <p role="alert" className="m-0 text-del">
            Não foi possível ler os agendamentos.
          </p>
        ) : items.length === 0 ? (
          <p className="m-0 max-w-prose text-fg-3">
            Nenhum agendamento ainda. Peça a um agente em uma conversa, por exemplo “rode a revisão
            dos PRs toda manhã às 9h”, e a tarefa aparece aqui.
          </p>
        ) : (
          <>
            <Line marks={lineMarks(items)} now={now} />
            {prominent ? <NextCard key={keyOf(prominent)} {...rowProps(prominent)} /> : null}
            {others.length > 0 ? (
              <ul
                aria-label="Outros agendamentos"
                className="m-0 list-none overflow-clip rounded-xl bg-surface p-0 ring-1 ring-line"
              >
                {others.map((item) => (
                  <CompactRow key={keyOf(item)} {...rowProps(item)} />
                ))}
              </ul>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
