import { ThreadId, type EnvironmentId, type ProjectId } from "@t3tools/contracts/baseSchemas";
import { Maximize2, Minus, Plus, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { useNow } from "~/components/painel/useNow";
import { Segmented } from "~/components/orquestracao/Segmented";
import { Timeline } from "~/components/orquestracao/Timeline";
import { layoutTimeline, parallelCount, WORD } from "~/components/orquestracao/timeline";
import { useThreadUsage } from "~/components/orquestracao/usage";
import { StatusGlyph } from "~/components/parts";
import { formatDuration, formatPercent, formatTokens } from "~/lib/format";
import { cn } from "~/lib/utils";
import { navigate } from "~/router";
import { costLabel, summarizeCost, useThreadCost } from "~/state/cost";
import {
  useOrchestration,
  useOrchestrators,
  type NodeState,
  type OrchEvent,
  type OrchNode,
} from "~/state/orchestration";

const PILL: Record<NodeState, string> = {
  done: "text-fg-2 ring-line-strong",
  working: "text-fg ring-line-strong",
  waiting: "bg-amber-wash text-amber-ink ring-amber/40",
  failed: "text-del ring-del/45",
  queued: "text-fg-3 ring-line",
};

/** Status shape for the five states; the word always travels with it. */
function Mark({ state, size = 10 }: { state: NodeState; size?: number }) {
  if (state === "failed") {
    return (
      <X
        aria-hidden
        width={size + 2}
        height={size + 2}
        strokeWidth={2.75}
        className="-mx-px shrink-0 text-del"
      />
    );
  }
  if (state === "queued") {
    return (
      <span aria-hidden className="size-[10px] shrink-0 rounded-full ring-1 ring-fg-3 ring-inset" />
    );
  }
  return <StatusGlyph status={state} size={size} />;
}

function Pill({ state }: { state: NodeState }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-px text-[11px] ring-1 ring-inset",
        PILL[state],
      )}
    >
      <Mark state={state} size={8} />
      {WORD[state]}
    </span>
  );
}

const VIEW_KEY = "maestro.orquestracao.view";
type View = "grafo" | "linha";

/** The graph needs room: a phone starts on the timeline until the user picks a view. */
const defaultView = (): View =>
  globalThis.matchMedia?.("(max-width: 639px)").matches ? "linha" : "grafo";

/** localStorage can throw (blocked site data, private windows), so every access is guarded. */
function readView(): View {
  try {
    const stored = globalThis.localStorage?.getItem(VIEW_KEY);
    return stored === "linha" || stored === "grafo" ? stored : defaultView();
  } catch {
    return defaultView();
  }
}

function writeView(view: View) {
  try {
    globalThis.localStorage.setItem(VIEW_KEY, view);
  } catch {
    // Storage is unavailable: the choice lasts until reload.
  }
}

/** Tokens in context and the share of the window they fill; renders nothing before the thread loads. */
function NodeUsage({ environmentId, node }: { environmentId: EnvironmentId; node: OrchNode }) {
  const usage = useThreadUsage({
    environmentId,
    threadId: ThreadId.make(node.threadId ?? node.id),
  });
  if (node.threadId === null || usage === null) return null;
  return (
    <span className="shrink-0 tabular-nums">
      {formatTokens(usage.usedTokens)}
      {usage.usedPercentage !== null && ` · ${formatPercent(usage.usedPercentage / 100, 0)}`}
    </span>
  );
}

/** What the thread cost, from its provider transcripts; nothing for a group or before it loads. */
function NodeCost(props: { environmentId: EnvironmentId; node: OrchNode }) {
  return props.node.threadId === null ? null : (
    <ThreadCostLabel environmentId={props.environmentId} threadId={props.node.threadId} />
  );
}

function ThreadCostLabel(props: { environmentId: EnvironmentId; threadId: string }) {
  const result = useThreadCost({
    environmentId: props.environmentId,
    threadId: ThreadId.make(props.threadId),
  });
  const cost = summarizeCost(result);
  if (cost === null || result === null) return null;
  return <span className="shrink-0 tabular-nums">{costLabel(cost)}</span>;
}

const W = 196;
const H = 80;
const GX = 14;
const GY = 12;
const IND = 16;
const LABEL = 20;
const ORQ_W = 264;
const BUS = 56;
/** Below 640px the graph never shrinks past this, so card text stays readable. */
const NARROW_MIN_ZOOM = 0.6;

const ctl =
  "grid size-7 pointer-coarse:size-11 cursor-default place-items-center rounded-md text-fg-2 outline-offset-2 active:scale-[0.95] motion-safe:transition-transform motion-safe:duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover [@media(hover:hover)_and_(pointer:fine)]:hover:text-fg";

function Card(props: {
  environmentId: EnvironmentId;
  node: OrchNode;
  x: number;
  y: number;
  w: number;
  onOpen: (node: OrchNode) => void;
  onFocus: () => void;
}) {
  const { node: n } = props;
  const body = (
    <>
      <span className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{n.title}</span>
        <Pill state={n.state} />
      </span>
      <span
        className={cn(
          "mt-0.5 block truncate text-[12px]",
          n.state === "queued" ? "text-fg-3" : "text-fg-2",
        )}
      >
        {n.line}
      </span>
      <span className="mt-1 flex items-center gap-2 text-[12px] text-fg-3">
        <span className="truncate">{n.model ?? ""}</span>
        <NodeUsage environmentId={props.environmentId} node={n} />
        <NodeCost environmentId={props.environmentId} node={n} />
        <span className="ms-auto flex shrink-0 items-center gap-2 text-fg-2">
          {n.state === "waiting" && n.opens === "caixa" && (
            <span className="font-medium text-amber-ink">Responder →</span>
          )}
          {n.durationMs === null ? "–" : formatDuration(n.durationMs)}
        </span>
      </span>
    </>
  );
  const cls = cn(
    "absolute block rounded-lg bg-surface px-2.5 py-2 text-left ring-1",
    n.state === "waiting"
      ? "bg-amber-wash ring-amber/50"
      : n.state === "failed"
        ? "ring-del/40"
        : "ring-line-strong",
    n.kind === "archived" && "opacity-60",
  );
  const style = { left: props.x, top: props.y, width: props.w, height: H };
  const label = `${n.title}, ${n.line}, ${WORD[n.state]}`;
  return n.opens === null ? (
    <div role="group" aria-label={label} style={style} className={cls}>
      {body}
    </div>
  ) : (
    <button
      type="button"
      data-node={n.id}
      onClick={() => props.onOpen(n)}
      onFocus={props.onFocus}
      aria-label={`${label}. ${n.opens === "caixa" ? "Abrir o pedido na Caixa" : "Abrir a conversa"}`}
      style={style}
      className={cn(
        cls,
        "cursor-default outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring active:scale-[0.99] motion-safe:transition-transform motion-safe:duration-150",
        n.state === "waiting"
          ? "[@media(hover:hover)_and_(pointer:fine)]:hover:ring-amber"
          : "[@media(hover:hover)_and_(pointer:fine)]:hover:ring-fg-3",
      )}
    >
      {body}
    </button>
  );
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
}

function Graph(props: {
  environmentId: EnvironmentId;
  nodes: ReadonlyArray<OrchNode>;
  columns: ReadonlyArray<string>;
  onOpen: (node: OrchNode) => void;
}) {
  const { nodes, columns } = props;
  const { box, paths, width, height } = useMemo(() => {
    const box: Record<string, Box> = {};
    const width = Math.max(ORQ_W, columns.length * (W + GX) - GX);
    const top = H + BUS + LABEL;
    const bottoms: number[] = [H];
    const paths: { d: string; id: string }[] = [];
    const orchestrator = nodes.find((n) => n.kind === "orchestrator");
    if (orchestrator) box[orchestrator.id] = { x: (width - ORQ_W) / 2, y: 0, w: ORQ_W };
    columns.forEach((_, column) => {
      let y = top;
      for (const n of nodes.filter((x) => x.column === column)) {
        const indent = (n.depth - 1) * IND;
        const b = { x: column * (W + GX) + indent, y, w: W - indent };
        box[n.id] = b;
        const parent = n.parentId === null ? undefined : box[n.parentId];
        if (n.depth === 1 || parent === undefined) {
          const cx = b.x + b.w / 2;
          paths.push({ id: n.id, d: `M${width / 2} ${H}V${H + BUS / 2}H${cx}V${b.y}` });
        } else {
          paths.push({ id: n.id, d: `M${parent.x + 10} ${parent.y + H}V${b.y + H / 2}H${b.x}` });
        }
        y += H + GY;
      }
      bottoms.push(y - GY);
    });
    return { box, paths, width, height: Math.max(...bottoms) + (columns.length === 0 ? 48 : 0) };
  }, [columns, nodes]);

  const ref = useRef<HTMLDivElement>(null);
  const [v, setV] = useState({ x: 0, y: 0, z: 1 });
  const [size, setSize] = useState({ w: 0, h: 0 });
  const fit = (cw = size.w, ch = size.h) => {
    const z = Math.min(
      1,
      Math.max(cw < 640 ? NARROW_MIN_ZOOM : 0.55, Math.min((cw - 48) / width, (ch - 40) / height)),
    );
    setV({ z, x: Math.max(24, (cw - width * z) / 2), y: 24 });
  };
  const inited = useRef(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize({ w: r.width, h: r.height });
      if (!inited.current && r.width > 0) {
        inited.current = true;
        // Starts readable: fits the graph unless that would shrink the text below 78%.
        const z = Math.min(
          1,
          Math.max(
            r.width < 640 ? NARROW_MIN_ZOOM : 0.78,
            Math.min((r.width - 48) / width, (r.height - 40) / height),
          ),
        );
        setV({ z, x: Math.max(24, (r.width - width * z) / 2), y: 24 });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [width, height]);

  const zoomAt = (f: number, cx: number, cy: number) =>
    setV((o) => {
      const z = Math.min(1.5, Math.max(size.w < 640 ? NARROW_MIN_ZOOM : 0.5, o.z * f));
      return { z, x: cx - ((cx - o.x) / o.z) * z, y: cy - ((cy - o.y) / o.z) * z };
    });
  const zoom = (f: number) => zoomAt(f, size.w / 2, size.h / 2);
  // The canvas is clipped, so a card focused by Tab may sit outside it; pan until it shows.
  const reveal = (b: Box) =>
    setV((o) => {
      const m = 12;
      const left = o.x + b.x * o.z;
      const top = o.y + b.y * o.z;
      const dx =
        left < m ? m - left : left + b.w * o.z > size.w - m ? size.w - m - left - b.w * o.z : 0;
      const dy = top < m ? m - top : top + H * o.z > size.h - m ? size.h - m - top - H * o.z : 0;
      return dx === 0 && dy === 0 ? o : { ...o, x: o.x + dx, y: o.y + dy };
    });
  // Pointers on the canvas: one pans, two pinch-zoom around their midpoint (mouse and touch alike).
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const dist = () => {
    const [a, b] = [...ptrs.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  useEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) zoom(e.deltaY < 0 ? 1.1 : 1 / 1.1);
      else setV((o) => ({ ...o, x: o.x - e.deltaX, y: o.y - e.deltaY }));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });

  const stateOf = (id: string) => nodes.find((x) => x.id === id)?.state;
  return (
    <div
      ref={ref}
      tabIndex={0}
      role="application"
      aria-label="Grafo dos agentes. Setas movem, mais e menos aproximam, zero ajusta à tela"
      className="relative min-h-0 flex-1 cursor-grab touch-none overflow-clip bg-[radial-gradient(var(--line)_1px,transparent_1px)] [background-size:22px_22px] outline-offset-[-2px] select-none active:cursor-grabbing"
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest("button")) return;
        ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const p = ptrs.current.get(e.pointerId);
        if (!p) return;
        const before = ptrs.current.size === 2 ? dist() : 0;
        ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (ptrs.current.size === 2) {
          const r = e.currentTarget.getBoundingClientRect();
          const [a, b] = [...ptrs.current.values()];
          if (a && b && before > 0) {
            zoomAt(dist() / before, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
          }
        } else {
          const dx = e.clientX - p.x;
          const dy = e.clientY - p.y;
          setV((o) => ({ ...o, x: o.x + dx, y: o.y + dy }));
        }
      }}
      onPointerUp={(e) => ptrs.current.delete(e.pointerId)}
      onPointerCancel={(e) => ptrs.current.delete(e.pointerId)}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        const step = 48;
        if (e.key === "ArrowLeft") setV((o) => ({ ...o, x: o.x + step }));
        else if (e.key === "ArrowRight") setV((o) => ({ ...o, x: o.x - step }));
        else if (e.key === "ArrowUp") setV((o) => ({ ...o, y: o.y + step }));
        else if (e.key === "ArrowDown") setV((o) => ({ ...o, y: o.y - step }));
        else if (e.key === "+" || e.key === "=") zoom(1.15);
        else if (e.key === "-") zoom(1 / 1.15);
        else if (e.key === "0") fit();
        else return;
        e.preventDefault();
      }}
    >
      <div
        data-testid="graph-canvas"
        className="absolute top-0 left-0 origin-top-left"
        style={{ width, height, transform: `translate(${v.x}px, ${v.y}px) scale(${v.z})` }}
      >
        <svg
          className="pointer-events-none absolute top-0 left-0 overflow-visible"
          width={width}
          height={height}
          aria-hidden
        >
          {paths.map((p) => (
            <path
              key={p.id}
              d={p.d}
              fill="none"
              strokeWidth={1.25}
              stroke={stateOf(p.id) === "waiting" ? "var(--amber)" : "var(--line-strong)"}
            />
          ))}
        </svg>
        {columns.map((label, i) => (
          <span
            key={nodes.find((n) => n.column === i)?.id ?? label}
            className="absolute max-w-[196px] truncate text-[11px] font-medium text-fg-3"
            style={{ left: i * (W + GX), top: H + BUS }}
          >
            {label}
          </span>
        ))}
        {columns.length === 0 && (
          <p
            className="absolute m-0 w-full text-center text-[13px] text-fg-3"
            style={{ top: H + 16 }}
          >
            O orquestrador ainda não delegou nenhuma parte.
          </p>
        )}
        {nodes.map((n) => {
          const b = box[n.id];
          return b === undefined ? null : (
            <Card
              key={n.id}
              environmentId={props.environmentId}
              node={n}
              x={b.x}
              y={b.y}
              w={b.w}
              onOpen={props.onOpen}
              onFocus={() => reveal(b)}
            />
          );
        })}
      </div>
      <div
        role="group"
        aria-label="Zoom"
        className="absolute bottom-3 left-3 flex items-center gap-0.5 rounded-lg bg-popover p-0.5 ring-1 ring-line-strong"
      >
        <button
          type="button"
          aria-label="Ajustar à tela"

          onClick={() => fit()}
          className={ctl}
        >
          <Maximize2 className="size-3.5" />
        </button>
        <button
          type="button"
          aria-label="Diminuir zoom"

          onClick={() => zoom(1 / 1.15)}
          className={ctl}
        >
          <Minus className="size-3.5" />
        </button>
        <span className="w-10 text-center text-xs text-fg-2" aria-live="polite">
          {Math.round(v.z * 100)}%
        </span>
        <button
          type="button"
          aria-label="Aumentar zoom"

          onClick={() => zoom(1.15)}
          className={ctl}
        >
          <Plus className="size-3.5" />
        </button>
      </div>
    </div>
  );
}

const clock = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });

function Events(props: { events: ReadonlyArray<OrchEvent>; unavailable: string | null }) {
  return (
    <section
      aria-label="Eventos"
      className="flex max-h-[188px] shrink-0 flex-col overflow-y-auto border-t border-line-strong"
    >
      <h2 className="m-0 px-4 pt-2 pb-1 shell:px-8 text-[12px] font-medium text-fg-3">Eventos</h2>
      {props.unavailable !== null ? (
        <p className="m-0 px-4 py-2 shell:px-8 text-fg-3">
          Histórico indisponível <span className="text-[12px]">({props.unavailable})</span>
        </p>
      ) : props.events.length === 0 ? (
        <p className="m-0 px-4 py-2 shell:px-8 text-fg-3">Nada aconteceu ainda.</p>
      ) : (
        <ul className="m-0 list-none divide-y divide-line p-0">
          {props.events.map((e) => (
            <li key={e.id} className="flex items-center gap-3 px-4 py-2 shell:px-8">
              <span className="w-12 shrink-0 text-fg-3">{clock.format(e.at)}</span>
              <span>{e.text}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function Orquestracao(props: {
  environmentId: EnvironmentId;
  projectId: ProjectId;
  /** The orchestrator the route names; the first one when null or unknown. */
  orchestratorId: ThreadId | null;
}) {
  const { environmentId, projectId } = props;
  const orchestrators = useOrchestrators({ environmentId, projectId });
  const current = orchestrators.find((o) => o.id === props.orchestratorId) ?? orchestrators[0];
  if (current === undefined) {
    return (
      <div className="flex flex-col gap-1 px-4 py-6 shell:px-8">
        <p className="m-0 text-fg">Este projeto não tem orquestrador.</p>
        <p className="m-0 max-w-[72ch] text-fg-3">
          Um orquestrador divide um objetivo e delega as partes a sub-agentes. Inicie uma Nova
          conversa e escolha Orquestrador.
        </p>
      </div>
    );
  }
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <Tree
        key={current.id}
        environmentId={environmentId}
        projectId={projectId}
        orchestratorId={current.id}
        switcher={
          orchestrators.length > 1 ? (
            <Segmented
              label="Orquestradores"
              value={current.id}
              options={orchestrators.map((o) => ({ value: o.id, label: o.title }))}
              onChange={(id) =>
                navigate({
                  name: "project",
                  environmentId,
                  projectId,
                  tab: "orquestracao",
                  threadId: id,
                })
              }
            />
          ) : null
        }
      />
    </div>
  );
}

function Tree(props: {
  environmentId: EnvironmentId;
  projectId: ProjectId;
  orchestratorId: ThreadId;
  switcher: ReactNode;
}) {
  const { environmentId, projectId } = props;
  const view = useOrchestration(environmentId, props.orchestratorId);
  const [mode, setMode] = useState(readView);
  const now = useNow();
  if (view === null) return null;
  const parallel = parallelCount(view.nodes);
  const open = (node: OrchNode) => {
    if (node.threadId === null) return;
    const threadId = ThreadId.make(node.threadId);
    // A waiting node opens its request, which the Caixa reveals even while a focus block holds it.
    if (node.opens === "caixa") navigate({ name: "caixa", ref: { environmentId, threadId } });
    else navigate({ name: "project", environmentId, projectId, tab: "conversa", threadId });
  };
  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 shell:px-8">
        {props.switcher}
        <p className="m-0 text-[12px] text-fg-3 tabular-nums" aria-live="polite">
          <span className={cn("font-medium", parallel > 0 ? "text-running" : "text-fg-2")}>
            {parallel}
          </span>{" "}
          {parallel === 1 ? "agente em paralelo" : "agentes em paralelo"}
        </p>
        <Segmented
          label="Visão da orquestração"
          className="ms-auto"
          value={mode}
          options={[
            { value: "grafo", label: "Grafo" },
            { value: "linha", label: "Linha do tempo" },
          ]}
          onChange={(option) => {
            writeView(option);
            setMode(option);
          }}
        />
      </div>
      {mode === "linha" ? (
        <Timeline layout={layoutTimeline(view.nodes, now)} onOpen={open} />
      ) : (
        <Graph
          environmentId={environmentId}
          nodes={view.nodes}
          columns={view.columns}
          onOpen={open}
        />
      )}
      <Events events={view.events} unavailable={view.historyUnavailable} />
    </>
  );
}
