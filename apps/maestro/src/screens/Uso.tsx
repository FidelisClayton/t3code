import { useAtomValue } from "@effect/atom-react";
import { enabledEnvironmentIds } from "@t3tools/client-runtime/state/connections";
import { ThreadId, type EnvironmentId } from "@t3tools/contracts";
import { useEffect, useState } from "react";

import { Button } from "~/components/ui/button";
import { formatPercent, formatTokens, formatUsd } from "~/lib/format";
import { cn } from "~/lib/utils";
import { environmentCatalog, serverEnvironment } from "~/state/atoms";
import { accessHint, costLabel, loadCost, summarizeCost } from "~/state/cost";
import { useSidebar } from "~/state/shell";
import {
  dailyCost,
  dailyModelTokens,
  hasUnpriced,
  heatmap,
  hourlyInput,
  lastDaysInput,
  type LimitBar,
  limitBars,
  monthInput,
  monthLabel,
  monthWindow,
  pace,
  readBudget,
  sameDay,
  slotLabel,
  tokensByModel,
  useUsageWindow,
  writeBudget,
} from "~/state/usage";

const MODEL_DAYS = 14;
const MODEL_COLORS = ["var(--c1)", "var(--c2)", "var(--c3)", "var(--c4)"];
const OTHER_COLOR = "var(--c5)";
const CLOCK = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const WEEKDAY = new Intl.DateTimeFormat("pt-BR", { weekday: "short" });
const DAY = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "numeric", month: "short" });

const CARD = "min-w-0 rounded-xl border border-line bg-surface p-4";
const CARD_TITLE = "m-0 text-[13px] font-semibold text-fg";
const META = "text-xs text-fg-3";

export function Uso() {
  const catalog = useAtomValue(environmentCatalog.catalogValueAtom);
  const environmentId = enabledEnvironmentIds(catalog).next().value ?? null;
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4 p-6">
      <h1 className="m-0 text-lg font-semibold text-fg">Uso e gastos</h1>
      {environmentId === null ? (
        <p className="m-0 text-sm text-fg-2">Nenhum servidor pareado. Pareie um para ver o uso.</p>
      ) : (
        <UsoBody environmentId={environmentId} />
      )}
    </div>
  );
}

function Unavailable({ error }: { error: boolean }) {
  return (
    <p className="m-0 text-sm text-fg-3">
      {error ? "O servidor não conseguiu ler o uso agora." : "Lendo o uso no servidor…"}
    </p>
  );
}

function UsoBody({ environmentId }: { environmentId: EnvironmentId }) {
  const [now] = useState(Date.now);
  const [offset, setOffset] = useState<0 | -1>(0);
  const window = monthWindow(now, offset);
  const month = useUsageWindow(environmentId, monthInput(window));
  const hourly = useUsageWindow(environmentId, hourlyInput(now));
  const daily = useUsageWindow(environmentId, lastDaysInput(now, MODEL_DAYS));
  const config = useAtomValue(serverEnvironment.configValueAtom(environmentId));
  const limits = limitBars(config?.providers ?? [], now);

  return (
    <>
      <div className="flex items-center gap-3">
        <p className={cn("m-0 flex-1", META)}>Somando os provedores que o servidor lê</p>
        <select
          aria-label="Mês"
          value={offset}
          onChange={(event) => setOffset(event.target.value === "-1" ? -1 : 0)}
          className="h-7 rounded-md border border-line-strong bg-surface px-2 text-[13px] text-fg outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
        >
          <option value={0}>{monthLabel(monthWindow(now, 0))}</option>
          <option value={-1}>{monthLabel(monthWindow(now, -1))}</option>
        </select>
      </div>
      <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <SpendCard window={window} data={month} />
        <LimitsCard bars={limits} now={now} />
      </div>
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <ModelsCard data={daily} untilDay={lastDaysInput(now, 1).untilDay} />
        <HeatmapCard data={hourly} />
      </div>
      <PriciestThreadsCard environmentId={environmentId} />
    </>
  );
}

function SpendCard({
  window,
  data,
}: {
  window: ReturnType<typeof monthWindow>;
  data: ReturnType<typeof useUsageWindow>;
}) {
  const [budget, setBudget] = useState(readBudget);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const daily = dailyCost(data.buckets, window);
  const result = pace(daily, window, budget);

  const save = () => {
    const value = Number(draft.replace(",", "."));
    const next = Number.isFinite(value) && value > 0 ? value : null;
    writeBudget(next);
    setBudget(next);
    setEditing(false);
  };

  return (
    <section className={CARD} aria-labelledby="uso-gasto">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 id="uso-gasto" className={CARD_TITLE}>
          Gasto do mês
        </h2>
        <span className={META}>
          Dia {window.elapsedDays} de {window.daysInMonth}
        </span>
      </div>
      {data.pending || data.error ? (
        <Unavailable error={data.error} />
      ) : (
        <>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-3xl font-semibold tracking-tight text-fg tabular-nums">
              {formatUsd(result.spent)}
            </span>
            {budget !== null && (
              <span className="text-[13px] text-fg-2 tabular-nums">
                de {formatUsd(budget)} · {formatPercent(result.spent / budget, 0)} do orçamento
              </span>
            )}
          </div>
          <p className="mt-2 mb-3 text-[13px] text-fg-2">
            {result.projected === null ? (
              "Mês fechado."
            ) : (
              <>
                <b className="font-semibold text-fg tabular-nums">
                  No ritmo atual, fecha o mês em {formatUsd(result.projected)}.
                </b>{" "}
                Média dos últimos 7 dias: {formatUsd(result.dailyAverage)} por dia.
                {result.left !== null &&
                  (result.left >= 0
                    ? ` Sobram ${formatUsd(result.left)} do orçamento.`
                    : ` Passou ${formatUsd(-result.left)} do orçamento.`)}
              </>
            )}
          </p>
          <SpendChart window={window} result={result} budget={budget} />
          {hasUnpriced(data.buckets) && (
            <p className={cn("mt-2 mb-0", META)}>
              Parte do uso não tem preço conhecido: o total real pode ser maior.
            </p>
          )}
        </>
      )}
      <div className="mt-3 flex items-center gap-2 border-t border-line pt-3">
        {editing ? (
          <form
            className="flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            <label className="text-xs text-fg-2" htmlFor="uso-orcamento">
              Orçamento do mês (US$)
            </label>
            <input
              id="uso-orcamento"
              inputMode="decimal"
              autoFocus
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              className="h-7 w-24 rounded-md border border-line-strong bg-surface px-2 text-[13px] text-fg tabular-nums outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
            />
            <Button type="submit" variant="primary">
              Salvar
            </Button>
            <Button type="button" onClick={() => setEditing(false)}>
              Cancelar
            </Button>
          </form>
        ) : (
          <>
            <Button
              variant="outline"
              onClick={() => {
                setDraft(budget === null ? "" : String(budget));
                setEditing(true);
              }}
            >
              {budget === null ? "Definir orçamento" : "Mudar orçamento"}
            </Button>
            <span className={META}>Fica só neste navegador.</span>
          </>
        )}
      </div>
    </section>
  );
}

const W = 640;
const H = 170;
const PAD = { l: 36, r: 64, t: 12, b: 22 };

function SpendChart({
  window,
  result,
  budget,
}: {
  window: ReturnType<typeof monthWindow>;
  result: ReturnType<typeof pace>;
  budget: number | null;
}) {
  const top = Math.max(budget ?? 0, result.projected ?? 0, result.spent, 1) * 1.1;
  const x = (day: number) => PAD.l + ((day - 1) / (window.daysInMonth - 1)) * (W - PAD.l - PAD.r);
  const y = (value: number) => PAD.t + (1 - value / top) * (H - PAD.t - PAD.b);
  const points = result.cumulative.map(
    (value, i) => `${x(i + 1).toFixed(1)},${y(value).toFixed(1)}`,
  );
  const last = result.cumulative.length;
  const ticks = [0, Math.round(top / 2 / 10) * 10 || top / 2];
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label="Gasto acumulado no mês, com a projeção até o fim"
      className="block h-auto w-full [&_text]:fill-fg-3 [&_text]:text-[11px] [&_text]:tabular-nums"
    >
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(tick)} y2={y(tick)} className="stroke-line" />
          <text x={PAD.l - 6} y={y(tick) + 4} textAnchor="end">
            {Math.round(tick)}
          </text>
        </g>
      ))}
      {budget !== null && (
        <>
          <line
            x1={PAD.l}
            x2={W - PAD.r}
            y1={y(budget)}
            y2={y(budget)}
            strokeDasharray="5 4"
            className="stroke-amber"
          />
          <text x={W - PAD.r + 6} y={y(budget) + 4} className="!fill-amber-ink">
            Orçamento
          </text>
        </>
      )}
      {last > 0 && (
        <>
          <polyline
            points={points.join(" ")}
            fill="none"
            strokeWidth={2}
            strokeLinejoin="round"
            className="stroke-accent-ink"
          />
          {result.projected !== null && last < window.daysInMonth && (
            <line
              x1={x(last)}
              y1={y(result.spent)}
              x2={x(window.daysInMonth)}
              y2={y(result.projected)}
              strokeWidth={2}
              strokeDasharray="2 5"
              strokeLinecap="round"
              className="stroke-accent-ink"
            />
          )}
          <circle
            cx={x(last)}
            cy={y(result.spent)}
            r={4}
            className="fill-accent-ink stroke-surface"
            strokeWidth={2}
          />
          {result.projected !== null && (
            <text x={W - PAD.r + 6} y={y(result.projected) + 4} className="!fill-fg font-semibold">
              {formatUsd(result.projected)}
            </text>
          )}
        </>
      )}
      <text x={PAD.l} y={H - 4}>
        1
      </text>
      <text x={W - PAD.r} y={H - 4} textAnchor="end">
        {window.daysInMonth}
      </text>
    </svg>
  );
}

function LimitsCard({ bars, now }: { bars: LimitBar[]; now: number }) {
  return (
    <section className={CARD} aria-labelledby="uso-limites">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 id="uso-limites" className={CARD_TITLE}>
          Limites dos provedores
        </h2>
        <span className={META}>da sua assinatura</span>
      </div>
      {bars.length === 0 ? (
        <p className="m-0 text-sm text-fg-3">
          Nenhum provedor informou limites. Provedores com chave de API ou sem leitura liberada não
          aparecem aqui.
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {bars.map((bar) => (
            <li
              key={bar.key}
              className="grid gap-1.5 border-t border-line py-2.5 first:border-t-0 first:pt-0"
            >
              <div className="flex items-baseline justify-between gap-2 text-[13px]">
                <span className="min-w-0 truncate font-medium text-fg">{bar.label}</span>
                <span
                  className={cn(
                    "text-[15px] font-semibold tabular-nums",
                    bar.usedPercent >= 100
                      ? "text-del"
                      : bar.usedPercent >= 80
                        ? "text-amber-ink"
                        : "text-fg",
                  )}
                >
                  {Math.round(bar.usedPercent)}%
                </span>
              </div>
              <div
                role="meter"
                aria-label={bar.label}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(bar.usedPercent)}
                className="h-1.5 overflow-clip rounded-full bg-hover"
              >
                <div
                  className={cn(
                    "h-full rounded-full",
                    bar.usedPercent >= 100
                      ? "bg-del"
                      : bar.usedPercent >= 80
                        ? "bg-amber"
                        : "bg-accent",
                  )}
                  style={{ inlineSize: `${Math.min(100, bar.usedPercent)}%` }}
                />
              </div>
              <div className={cn("flex justify-between gap-2", META)}>
                <span>
                  {bar.resetsAt === null
                    ? "Sem data de renovação"
                    : `Renova ${resetText(bar.resetsAt, now)}`}
                </span>
                {bar.runsOutAt !== null && (
                  <span className="text-amber-ink">acaba {clockText(bar.runsOutAt, now)}</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const clockText = (at: number, now: number) =>
  sameDay(at, now) ? `às ${CLOCK.format(at)}` : `${WEEKDAY.format(at)}, ${CLOCK.format(at)}`;

function resetText(iso: string, now: number): string {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return "em data desconhecida";
  return sameDay(at, now) ? `às ${CLOCK.format(at)}` : `${DAY.format(at)}, ${CLOCK.format(at)}`;
}

function ModelsCard({
  data,
  untilDay,
}: {
  data: ReturnType<typeof useUsageWindow>;
  untilDay: string;
}) {
  const models = tokensByModel(data.buckets);
  const shown = models.slice(0, MODEL_COLORS.length).map((entry) => entry.model);
  const color = (model: string) => MODEL_COLORS[shown.indexOf(model)] ?? OTHER_COLOR;
  const series = dailyModelTokens(data.buckets, untilDay, MODEL_DAYS);
  const peak = Math.max(
    1,
    ...series.map((entry) => [...entry.byModel.values()].reduce((a, b) => a + b, 0)),
  );
  const total = models.reduce((sum, entry) => sum + entry.tokens, 0);
  const other = models.slice(shown.length).reduce((sum, entry) => sum + entry.tokens, 0);
  return (
    <section className={CARD} aria-labelledby="uso-modelos">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 id="uso-modelos" className={CARD_TITLE}>
          Tokens por modelo
        </h2>
        <span className={cn(META, "tabular-nums")}>
          últimos {MODEL_DAYS} dias{total > 0 ? ` · ${formatTokens(total)}` : ""}
        </span>
      </div>
      {data.pending || data.error ? (
        <Unavailable error={data.error} />
      ) : total === 0 ? (
        <p className="m-0 text-sm text-fg-3">
          Nenhum token registrado nos últimos {MODEL_DAYS} dias.
        </p>
      ) : (
        <>
          <div
            role="img"
            aria-label="Tokens por dia, separados por modelo"
            className="flex h-28 items-end gap-1"
          >
            {series.map((entry) => (
              <div
                key={entry.day}
                className="flex h-full flex-1 flex-col-reverse overflow-clip rounded-[2px]"
              >
                {[...entry.byModel].map(([model, tokens]) => (
                  <div
                    key={model}
                    style={{ blockSize: `${(tokens / peak) * 100}%`, background: color(model) }}
                  />
                ))}
              </div>
            ))}
          </div>
          <ul className="m-0 mt-3 flex list-none flex-wrap gap-x-4 gap-y-1.5 p-0 text-xs text-fg-2">
            {[
              ...models.slice(0, shown.length),
              ...(other > 0 ? [{ model: "Outros", tokens: other }] : []),
            ].map((entry) => (
              <li key={entry.model} className="flex items-center gap-1.5">
                <span
                  aria-hidden
                  className="size-2 rounded-[2px]"
                  style={{
                    background: entry.model === "Outros" ? OTHER_COLOR : color(entry.model),
                  }}
                />
                {entry.model}{" "}
                <b className="font-medium text-fg tabular-nums">{formatTokens(entry.tokens)}</b>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function HeatmapCard({ data }: { data: ReturnType<typeof useUsageWindow> }) {
  const map = heatmap(data.buckets);
  const weekdays = Array.from({ length: 7 }, (_, i) => slotLabel(i, 0).split(",")[0]);
  return (
    <section className={CARD} aria-labelledby="uso-ritmo">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 id="uso-ritmo" className={CARD_TITLE}>
          Horários de maior uso
        </h2>
        <span className={META}>últimos 14 dias, por hora local</span>
      </div>
      {data.pending || data.error ? (
        <Unavailable error={data.error} />
      ) : map.busiest === null ? (
        <p className="m-0 text-sm text-fg-3">Sem uso por hora nos últimos 14 dias.</p>
      ) : (
        <>
          <p className="m-0 mb-3 text-[13px] text-fg-2">
            Maior espera:{" "}
            <b className="font-semibold text-fg">
              {slotLabel(map.busiest.weekday, map.busiest.hour)}
            </b>
            <span className="tabular-nums"> · {formatTokens(map.busiest.tokens)} tokens</span>
          </p>
          <div
            role="img"
            aria-label={`Uso por dia da semana e hora. Maior uso: ${slotLabel(map.busiest.weekday, map.busiest.hour)}.`}
            className="grid grid-cols-[auto_repeat(24,minmax(0,1fr))] gap-[2px] text-[10px] text-fg-3"
          >
            {map.cells.map((row, weekday) => (
              <div key={weekdays[weekday]} className="contents">
                <span className="pe-1.5 leading-4">{weekdays[weekday]}</span>
                {row.map((tokens, hour) => (
                  <span
                    key={slotLabel(weekday, hour)}
                    className="h-4 rounded-[2px] bg-hover"
                    style={
                      tokens === 0
                        ? undefined
                        : {
                            background: `color-mix(in oklch, var(--accent) ${Math.round(15 + (tokens / map.max) * 80)}%, transparent)`,
                          }
                    }
                  />
                ))}
              </div>
            ))}
            <span />
            {Array.from({ length: 24 }, (_, hour) => (
              <span key={`h${hour}`} className="text-center tabular-nums">
                {hour % 6 === 0 ? hour : ""}
              </span>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

const PRICIEST_THREADS = 10;

/** Costs of the 10 most recent threads, dearest first; the server prices them from provider transcripts. */
function PriciestThreadsCard({ environmentId }: { environmentId: EnvironmentId }) {
  const { projects } = useSidebar();
  const recent = projects
    .flatMap(({ threads }) => threads)
    .filter((thread) => thread.environmentId === environmentId)
    .toSorted((a, b) => b.latestActivityAt.localeCompare(a.latestActivityAt))
    .slice(0, PRICIEST_THREADS);
  const recentKey = recent.map((thread) => thread.id).join(",");
  const [loaded, setLoaded] = useState<{
    readonly key: string;
    readonly costs: ReadonlyArray<Awaited<ReturnType<typeof loadCost>>>;
  } | null>(null);

  useEffect(() => {
    let live = true;
    const ids = recentKey === "" ? [] : recentKey.split(",");
    void Promise.all(
      ids.map((id) => loadCost({ environmentId, threadId: ThreadId.make(id) })),
    ).then((costs) => {
      if (live) setLoaded({ key: recentKey, costs });
    });
    return () => {
      live = false;
    };
  }, [environmentId, recentKey]);

  const rows =
    loaded?.key === recentKey
      ? recent
          .map((thread, index) => ({ thread, result: loaded.costs[index] ?? null }))
          .flatMap(({ thread, result }) => {
            const cost = summarizeCost(result);
            return cost === null || result === null ? [] : [{ thread, result, cost }];
          })
          .toSorted((a, b) => b.cost.usd - a.cost.usd)
      : null;

  const hint =
    loaded?.key === recentKey
      ? (loaded.costs.map(accessHint).find((text) => text !== null) ?? null)
      : null;

  return (
    <section className={CARD} aria-labelledby="uso-conversas">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 id="uso-conversas" className={CARD_TITLE}>
          Conversas mais caras
        </h2>
        <span className={META}>entre as {PRICIEST_THREADS} conversas mais recentes</span>
      </div>
      {rows === null ? (
        <p className="m-0 text-sm text-fg-3">Lendo os custos no servidor…</p>
      ) : rows.length === 0 && hint !== null ? (
        <p className="m-0 text-sm text-fg-3">{hint}</p>
      ) : rows.length === 0 ? (
        <p className="m-0 text-sm text-fg-3">
          Nenhuma conversa recente com uso do Claude ou do Codex.
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {rows.map(({ thread, cost }) => (
            <li
              key={thread.id}
              className="flex items-baseline gap-3 border-t border-line py-1.5 text-[13px] first:border-t-0"
            >
              <span className="min-w-0 flex-1 truncate text-fg">{thread.title}</span>
              <span className="shrink-0 text-fg-2 tabular-nums">{costLabel(cost)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
