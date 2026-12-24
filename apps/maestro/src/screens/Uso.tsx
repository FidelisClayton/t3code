import { useAtomValue } from "@effect/atom-react";
import { enabledEnvironmentIds } from "@t3tools/client-runtime/state/connections";
import { ThreadId, type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useEffect, useState } from "react";

import { CostTip } from "~/components/orquestracao/CostTip";
import { Button } from "~/components/ui/button";
import { formatPercent, formatTokens, formatUsd } from "~/lib/format";
import { cn } from "~/lib/utils";
import { buildHash } from "~/router";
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

const CARD = "min-w-0 rounded-xl bg-surface p-4 ring-1 ring-line";
const CARD_TITLE = "m-0 text-[13px] font-semibold text-fg";
const META = "text-xs text-fg-3";
const EMPTY = "m-0 text-[13px] text-fg-3";

const cap = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
/** "claude-opus-5-5" reads "Opus 5.5"; names this pattern does not cover stay as the server sent them. */
const modelName = (model: string) => {
  const match = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/.exec(model);
  return match ? `${cap(match[1] ?? "")} ${match[2]}${match[3] ? `.${match[3]}` : ""}` : model;
};
const limitName = (label: string) =>
  label.replace(/\bweekly\b/i, "Semanal").replace(/\b(\d+)[ -]?hours?\b/i, "$1 horas");
const shortDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

export function Uso() {
  const catalog = useAtomValue(environmentCatalog.catalogValueAtom);
  const environmentId = enabledEnvironmentIds(catalog).next().value ?? null;
  return (
    <div className="h-full overflow-y-auto [scrollbar-gutter:stable] min-[52rem]:scrollbar-gutter-both">
      <div className="mx-auto flex w-full max-w-[880px] flex-col gap-4 p-4 min-[52rem]:p-6">
        <h1 className="m-0 text-lg font-semibold text-fg">Uso e gastos</h1>
        {environmentId === null ? (
          <p className="m-0 text-[13px] text-fg-2">
            Nenhum servidor pareado. Pareie um para ver o uso.
          </p>
        ) : (
          <UsoBody environmentId={environmentId} />
        )}
      </div>
    </div>
  );
}

function Unavailable({ error }: { error: boolean }) {
  return (
    <p className={cn(EMPTY, "min-h-24")}>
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
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className={cn("m-0 min-w-0 flex-1", META)}>Somando os provedores que o servidor lê</p>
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
      <div className="grid gap-4 min-[64rem]:grid-cols-3">
        <SpendCard window={window} data={month} />
        <LimitsCard bars={limits} now={now} />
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
  const [invalid, setInvalid] = useState(false);
  const daily = dailyCost(data.buckets, window);
  const result = pace(daily, window, budget);

  const save = () => {
    const value = Number(draft.replace(",", "."));
    if (!Number.isFinite(value) || value <= 0) {
      setInvalid(true);
      return;
    }
    writeBudget(value);
    setBudget(value);
    setEditing(false);
  };
  const remove = () => {
    writeBudget(null);
    setBudget(null);
    setEditing(false);
  };

  return (
    <section className={cn(CARD, "min-[64rem]:col-span-2")} aria-labelledby="uso-gasto">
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
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
        {editing ? (
          <form
            className="flex flex-wrap items-center gap-x-2 gap-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") setEditing(false);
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
              aria-invalid={invalid}
              aria-describedby={invalid ? "uso-orcamento-erro" : undefined}
              onChange={(event) => {
                setDraft(event.target.value);
                setInvalid(false);
              }}
              className="h-7 w-24 rounded-md border border-line-strong bg-surface px-2 text-[13px] text-fg tabular-nums outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
            />
            <Button type="submit" variant="primary">
              Salvar
            </Button>
            <Button type="button" onClick={() => setEditing(false)}>
              Cancelar
            </Button>
            {budget !== null && (
              <Button type="button" onClick={remove}>
                Remover orçamento
              </Button>
            )}
            {invalid && (
              <p id="uso-orcamento-erro" role="alert" className="m-0 basis-full text-xs text-del">
                Digite um valor maior que zero.
              </p>
            )}
          </form>
        ) : (
          <>
            <Button
              variant="outline"
              onClick={() => {
                setDraft(budget === null ? "" : String(budget));
                setInvalid(false);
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
const PAD = { t: 8, b: 4 };
const LABEL = "absolute text-xs leading-none tabular-nums";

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
  const x = (day: number) => ((day - 1) / (window.daysInMonth - 1)) * W;
  const y = (value: number) => PAD.t + (1 - value / top) * (H - PAD.t - PAD.b);
  const pct = (at: number) => `${((at / H) * 100).toFixed(2)}%`;
  const points = result.cumulative.map(
    (value, i) => `${x(i + 1).toFixed(1)},${y(value).toFixed(1)}`,
  );
  const last = result.cumulative.length;
  const midTick = Math.round(top / 2 / 10) * 10 || top / 2;
  // A tick label that would sit on the budget label is dropped.
  const ticks = [0, midTick].filter(
    (tick) => budget === null || tick === 0 || Math.abs(y(tick) - y(budget)) > 24,
  );
  return (
    <div className="pt-5">
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label="Gasto acumulado no mês, com a projeção até o fim"
          className="block h-auto w-full overflow-visible"
        >
          {ticks.map((tick) => (
            <line key={tick} x1={0} x2={W} y1={y(tick)} y2={y(tick)} className="stroke-line" />
          ))}
          {budget !== null && (
            <line
              x1={0}
              x2={W}
              y1={y(budget)}
              y2={y(budget)}
              strokeDasharray="5 4"
              className="stroke-amber"
            />
          )}
          {last > 0 && (
            <>
              <polyline
                points={points.join(" ")}
                fill="none"
                strokeWidth={2}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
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
                  vectorEffect="non-scaling-stroke"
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
            </>
          )}
        </svg>
        {ticks.map((tick) => (
          <span
            key={tick}
            className={cn(LABEL, "start-0 -translate-y-full pb-0.5 text-fg-3")}
            style={{ insetBlockStart: pct(y(tick)) }}
          >
            {formatUsd(tick)}
          </span>
        ))}
        {budget !== null && (
          <span
            className={cn(LABEL, "end-0 -translate-y-full pb-0.5 text-amber-ink")}
            style={{ insetBlockStart: pct(y(budget)) }}
          >
            Orçamento {formatUsd(budget)}
          </span>
        )}
        {last > 0 && result.projected !== null && (
          <span
            className={cn(LABEL, "end-0 -translate-y-full pb-1.5 font-semibold text-fg")}
            style={{ insetBlockStart: pct(y(result.projected)) }}
          >
            Projeção {formatUsd(result.projected)}
          </span>
        )}
      </div>
      <div className={cn("mt-1 flex justify-between tabular-nums", META)}>
        <span>1</span>
        <span>{window.daysInMonth}</span>
      </div>
    </div>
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
        <p className={EMPTY}>
          Nenhum provedor informou limites. Provedores com chave de API ou sem leitura liberada não
          aparecem aqui.
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {bars.map((bar) => (
            <li
              key={bar.key}
              className="grid gap-1.5 border-t border-line py-2.5 first:border-t-0 first:pt-0 last:pb-0"
            >
              <div className="flex items-baseline justify-between gap-2 text-[13px]">
                <span className="min-w-0 truncate font-medium text-fg">{limitName(bar.label)}</span>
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
                aria-label={limitName(bar.label)}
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
              <div className={cn("flex flex-col gap-0.5", META)}>
                <span>
                  {bar.resetsAt === null
                    ? "Sem data de renovação"
                    : `Renova ${resetText(bar.resetsAt, now)}`}
                </span>
                {bar.runsOutAt !== null && (
                  <span className="text-amber-ink">
                    No ritmo atual, acaba {clockText(bar.runsOutAt, now)}
                  </span>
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
        <p className={EMPTY}>Nenhum token registrado nos últimos {MODEL_DAYS} dias.</p>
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
                // oxlint-disable-next-line t3code/no-native-title-tooltip -- Maestro has no Tooltip component; the per-bar value has no other hover target
                title={`${shortDay(entry.day)}: ${formatTokens([...entry.byModel.values()].reduce((a, b) => a + b, 0))}`}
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
          <div className={cn("mt-1 flex justify-between tabular-nums", META)} aria-hidden>
            <span>{series[0] ? shortDay(series[0].day) : ""}</span>
            <span>{series.at(-1) ? shortDay(series.at(-1)?.day ?? "") : ""}</span>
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
                {entry.model === "Outros" ? entry.model : modelName(entry.model)}{" "}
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
    <section className={cn(CARD, "min-[64rem]:col-span-2")} aria-labelledby="uso-ritmo">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 id="uso-ritmo" className={CARD_TITLE}>
          Horários de maior uso
        </h2>
        <span className={META}>últimos 14 dias, por hora local</span>
      </div>
      {data.pending || data.error ? (
        <Unavailable error={data.error} />
      ) : map.busiest === null ? (
        <p className={EMPTY}>Sem uso por hora nos últimos 14 dias.</p>
      ) : (
        <>
          <p className="m-0 mb-3 text-[13px] text-fg-2">
            Pico:{" "}
            <b className="font-semibold text-fg">
              {slotLabel(map.busiest.weekday, map.busiest.hour)}
            </b>
            <span className="tabular-nums"> · {formatTokens(map.busiest.tokens)} tokens</span>
          </p>
          <div
            role="img"
            aria-label={`Uso por dia da semana e hora. Maior uso: ${slotLabel(map.busiest.weekday, map.busiest.hour)}.`}
            className="grid grid-cols-[auto_repeat(24,minmax(0,1fr))] gap-[2px] text-[11px] text-fg-3"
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
                            background: `color-mix(in oklch, var(--accent) ${Math.round(25 + (tokens / map.max) * 70)}%, transparent)`,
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
        <span className={META}>
          {rows === null
            ? `entre as ${PRICIEST_THREADS} conversas mais recentes`
            : `${rows.length} das ${recent.length} conversas mais recentes têm custo`}
        </span>
      </div>
      {rows === null ? (
        <p className={EMPTY}>Lendo o uso no servidor…</p>
      ) : rows.length === 0 && hint !== null ? (
        <p className={EMPTY}>{hint}</p>
      ) : rows.length === 0 ? (
        <p className={EMPTY}>Nenhuma conversa recente com uso do Claude ou do Codex.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {rows.map(({ thread, result, cost }) => (
            <li
              key={thread.id}
              className="flex items-baseline gap-3 border-t border-line py-2 text-[13px] first:border-t-0"
            >
              <a
                href={buildHash({
                  name: "thread",
                  ref: { environmentId: thread.environmentId, threadId: thread.id },
                })}
                // oxlint-disable-next-line t3code/no-native-title-tooltip -- Maestro has no Tooltip component; the title only reveals text the row truncates
                title={thread.title}
                className="min-w-0 flex-1 truncate text-fg outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring [@media(hover:hover)_and_(pointer:fine)]:hover:underline"
              >
                {thread.title}
              </a>
              <CostTip result={result} className="shrink-0 text-fg-2 tabular-nums">
                {costLabel(cost)}
              </CostTip>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
