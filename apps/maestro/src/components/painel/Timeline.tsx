import { navigate, type Route } from "~/router";
import { cn } from "~/lib/utils";
import { historyUnavailableReason, type SupervisorState } from "~/state/supervisor";

import { axisFor, deriveSegments, percentOf, TRANSITION_LIMIT, type Segment } from "./timeline";
import { useNow } from "./useNow";

const CLOCK = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });

const SEGMENT_STYLE = {
  work: { open: "bg-running", done: "bg-working", failed: "bg-del", stopped: "bg-line-strong" },
  wait: { open: "bg-amber", done: "bg-amber", failed: "bg-amber", stopped: "bg-amber" },
} as const;

export interface TimelineThread {
  readonly title: string;
  readonly project: string;
  readonly route: Route;
}

const KEY = [
  ["bg-running", "trabalhando"],
  ["bg-amber", "esperando você"],
  ["bg-working", "concluída"],
  ["bg-del", "falhou"],
] as const;

function Bar({
  segment,
  axis,
  now,
}: {
  segment: Segment;
  axis: ReturnType<typeof axisFor>;
  now: number;
}) {
  const start = percentOf(axis, segment.start);
  const width = Math.max(percentOf(axis, segment.end ?? now) - start, 0.6);
  return (
    <span
      className={cn(
        "absolute inset-block-[5px] rounded-[3px]",
        segment.kind === "wait" && "inset-block-[9px]",
        SEGMENT_STYLE[segment.kind][segment.outcome],
      )}
      style={{ insetInlineStart: `${start}%`, inlineSize: `${width}%` }}
    />
  );
}

/** One row per agent: blue work, green done, amber waiting on you. Bars are plain HTML positioned in %. */
export function Timeline({
  supervisor,
  threads,
}: {
  supervisor: SupervisorState;
  threads: ReadonlyMap<string, TimelineThread>;
}) {
  const now = useNow();
  const unavailable = historyUnavailableReason(supervisor);
  const rows = deriveSegments(supervisor.transitions).filter((row) => threads.has(row.threadId));
  const axis = axisFor(supervisor.transitions, now);
  const cut = supervisor.transitions.length >= TRANSITION_LIMIT;
  return (
    <section aria-labelledby="linha-do-tempo">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 id="linha-do-tempo" className="text-[15px] font-semibold">
          Linha do tempo
        </h2>
        {unavailable === null && rows.length > 0 && (
          <ul className="m-0 flex list-none flex-wrap gap-x-3 gap-y-1 p-0 text-xs text-fg-3">
            {KEY.map(([color, label]) => (
              <li key={label} className="flex items-center gap-1.5">
                <span className={cn("size-2 rounded-[2px]", color)} aria-hidden />
                {label}
              </li>
            ))}
          </ul>
        )}
      </div>
      {unavailable !== null ? (
        <p role="status" className="rounded-xl px-4 py-3 text-fg-2 ring-1 ring-line-strong">
          <span className="font-medium text-fg">Supervisor fora do ar</span> · {unavailable}. A
          linha do tempo volta quando ele responder.
        </p>
      ) : rows.length === 0 ? (
        <p className="text-fg-3">Nenhuma atividade registrada ainda.</p>
      ) : (
        <>
          <div className="grid grid-cols-[minmax(0,12rem)_minmax(0,1fr)] gap-x-3">
            <span />
            <div className="relative h-5 text-xs text-fg-3 tabular-nums" aria-hidden>
              {axis.ticks.map((tick) => (
                <span
                  key={tick}
                  className="absolute -translate-x-1/2"
                  style={{ insetInlineStart: `${percentOf(axis, tick)}%` }}
                >
                  {CLOCK.format(tick)}
                </span>
              ))}
            </div>
            <ul className="col-span-2 m-0 list-none divide-y divide-line border-y border-line p-0">
              {rows.map((row) => {
                const thread = threads.get(row.threadId)!;
                return (
                  <li key={row.threadId}>
                    <button
                      onClick={() => navigate(thread.route)}
                      aria-label={`Abrir conversa: ${thread.title}`}
                      className="grid w-full grid-cols-[minmax(0,12rem)_minmax(0,1fr)] items-center gap-x-3 rounded py-1.5 text-start outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring active:bg-hover [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{thread.title}</span>
                        <span className="block truncate text-xs text-fg-3">{thread.project}</span>
                      </span>
                      <span className="relative h-6 overflow-clip">
                        {row.segments.map((segment) => (
                          <Bar
                            key={`${segment.kind}-${segment.start}`}
                            segment={segment}
                            axis={axis}
                            now={now}
                          />
                        ))}
                        <span
                          aria-hidden
                          className="absolute inset-block-0 w-px bg-fg-3"
                          style={{ insetInlineStart: `${percentOf(axis, now)}%` }}
                        />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
          <p className="mt-1 text-xs text-fg-3">
            <span aria-hidden className="me-1 inline-block h-2.5 w-px bg-fg-3 align-middle" />
            agora, {CLOCK.format(now)}
            {cut &&
              ` · O supervisor guarda só as últimas ${TRANSITION_LIMIT} transições; o início do histórico foi cortado.`}
          </p>
        </>
      )}
    </section>
  );
}
