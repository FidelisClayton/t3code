// oxlint-disable effecttsgo/global-date, effecttsgo/global-fetch, effecttsgo/global-timers -- UI code runs in React handlers and hooks, outside an Effect runtime.
import { useAtomValue } from "@effect/atom-react";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Atom from "effect/reactivity/Atom";

import {
  StreamDelta,
  StreamSnapshot,
  type Focus,
  type Health,
  type Recap,
  type Summary,
  type Transition,
  type Verdict,
} from "../../supervisor/contract.ts";
import { appAtomRegistry } from "./registry";

const STREAM_URL = "/supervisor/stream";
const PRESENCE_URL = "/supervisor/presence";
const HEARTBEAT_MS = 30_000;
const RECONNECT_MS = 5_000;

export interface SupervisorState {
  /** The SSE stream is open and its snapshot arrived. */
  readonly connected: boolean;
  /** Keyed `<scope>:<id>`. */
  readonly summaries: Readonly<Record<string, Summary>>;
  /** Keyed by request id. */
  readonly verdicts: Readonly<Record<string, Verdict>>;
  readonly transitions: ReadonlyArray<Transition>;
  readonly recaps: ReadonlyArray<Recap>;
  readonly focus: Focus | null;
  readonly health: Health;
}

export const OFFLINE: SupervisorState = {
  connected: false,
  summaries: {},
  verdicts: {},
  transitions: [],
  recaps: [],
  focus: null,
  health: { connection: "desconectado" },
};

const summaryKey = (scope: Summary["scope"], id: string) => `${scope}:${id}`;

export const fromSnapshot = (snapshot: StreamSnapshot): SupervisorState => ({
  connected: true,
  summaries: Object.fromEntries(
    snapshot.summaries.map((row) => [summaryKey(row.scope, row.id), row]),
  ),
  verdicts: Object.fromEntries(snapshot.verdicts.map((row) => [row.requestId, row])),
  transitions: snapshot.transitions,
  recaps: snapshot.recaps,
  focus: snapshot.focus,
  health: snapshot.health,
});

const without = <T extends { readonly threadId: string | null }>(
  rows: Readonly<Record<string, T>>,
  threadId: string,
) => Object.fromEntries(Object.entries(rows).filter(([, row]) => row.threadId !== threadId));

export function applyDelta(state: SupervisorState, delta: StreamDelta): SupervisorState {
  switch (delta.kind) {
    case "summary":
      return {
        ...state,
        summaries: { ...state.summaries, [summaryKey(delta.row.scope, delta.row.id)]: delta.row },
      };
    case "verdict":
      return { ...state, verdicts: { ...state.verdicts, [delta.row.requestId]: delta.row } };
    case "transition":
      return state.transitions.some((row) => row.id === delta.row.id)
        ? state
        : { ...state, transitions: [...state.transitions, delta.row] };
    case "recap":
      return state.recaps.some((row) => row.id === delta.row.id)
        ? state
        : { ...state, recaps: [...state.recaps, delta.row] };
    case "focus":
      return { ...state, focus: delta.focus };
    case "health":
      return { ...state, health: delta.health };
    case "removed":
      return {
        ...state,
        summaries: without(state.summaries, delta.threadId),
        verdicts: without(state.verdicts, delta.threadId),
      };
  }
}

/** The supervisor's row for `scope`/`id`, only while its fingerprint still matches live state (KTD6). */
export function freshRow(
  state: SupervisorState,
  scope: Summary["scope"],
  id: string,
  fingerprint: string,
): Summary | null {
  const row = state.connected ? state.summaries[summaryKey(scope, id)] : undefined;
  return row?.fingerprint === fingerprint ? row : null;
}

/** The latest recap whose return fell in this page session; null while the supervisor is unreachable. */
export function sessionRecap(state: SupervisorState, sessionStart: number): Recap | null {
  if (!state.connected) return null;
  return state.recaps.findLast((recap) => recap.returnedAt >= sessionStart) ?? null;
}

const clock = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });

/** Why the global "Supervisor fora do ar" indicator shows, or null when all is well (R6, R15). */
export function unavailableReason(state: SupervisorState): string | null {
  if (!state.connected) return "Sem conexão com o supervisor";
  if (state.health.connection === "desconectado") return "O supervisor perdeu a conexão com o T3";
  if (state.health.connection === "sem acesso") return "O supervisor não tem acesso ao T3";
  if (state.health.haikuPausedUntil !== undefined) {
    return `Chamadas ao Haiku pausadas até ${clock.format(state.health.haikuPausedUntil)}`;
  }
  return null;
}

/** Why the event list cannot be trusted: it needs the stream, not Haiku. */
export function historyUnavailableReason(state: SupervisorState): string | null {
  const { haikuPausedUntil: _paused, ...health } = state.health;
  return unavailableReason({ ...state, health });
}

/** "há 3 min" for a supervisor line written at `at` (epoch ms). */
export function ageText(at: number, now = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - at) / 60_000));
  if (minutes < 60) return `há ${minutes} min`;
  return minutes < 1440 ? `há ${Math.floor(minutes / 60)} h` : `há ${Math.floor(minutes / 1440)} d`;
}

/** The browser started this page session now; recaps returned earlier belong to an older one. */
export const SESSION_START = Date.now();

// keepAlive: the stream feeds it whether or not a component reads it.
export const supervisorAtom = Atom.keepAlive(Atom.make<SupervisorState>(OFFLINE));

export const useSupervisor = (): SupervisorState => useAtomValue(supervisorAtom);

interface EventSourceLike {
  readyState: number;
  addEventListener(type: string, listener: (event: { data: string }) => void): void;
  close(): void;
}

export interface SupervisorDeps {
  readonly openStream: (url: string) => EventSourceLike;
  readonly postPresence: (url: string) => void;
  readonly visible: () => boolean;
  readonly update: (change: (state: SupervisorState) => SupervisorState) => void;
}

const decodeSnapshot = Schema.decodeUnknownOption(StreamSnapshot);
const decodeDelta = Schema.decodeUnknownOption(StreamDelta);

const parse = <A>(decode: (raw: unknown) => Option.Option<A>, data: string): Option.Option<A> => {
  try {
    return decode(JSON.parse(data));
  } catch {
    return Option.none();
  }
};

/**
 * Opens the supervisor stream and sends the presence heartbeat while the tab is visible (KTD13).
 * The returned function stops both.
 */
export function startSupervisor(deps: SupervisorDeps): () => void {
  let source: EventSourceLike | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;
  const connect = () => {
    const stream = deps.openStream(STREAM_URL);
    source = stream;
    stream.addEventListener("snapshot", (event) => {
      const snapshot = parse(decodeSnapshot, event.data);
      if (Option.isSome(snapshot)) deps.update(() => fromSnapshot(snapshot.value));
    });
    stream.addEventListener("delta", (event) => {
      const delta = parse(decodeDelta, event.data);
      if (Option.isSome(delta)) deps.update((state) => applyDelta(state, delta.value));
    });
    stream.addEventListener("error", () => {
      deps.update(() => OFFLINE);
      // A failed response (the supervisor is down) closes an EventSource for good; reopen it.
      if (stream.readyState === 2) retry = setTimeout(connect, RECONNECT_MS);
    });
  };
  const beat = () => {
    if (deps.visible()) deps.postPresence(PRESENCE_URL);
  };
  connect();
  beat();
  const heartbeat = setInterval(beat, HEARTBEAT_MS);
  return () => {
    clearInterval(heartbeat);
    clearTimeout(retry);
    source?.close();
  };
}

export const startBrowserSupervisor = (): (() => void) =>
  startSupervisor({
    openStream: (url) => new EventSource(url),
    postPresence: (url) => void fetch(url, { method: "POST" }).catch(() => undefined),
    visible: () => document.visibilityState === "visible",
    update: (change) => appAtomRegistry.update(supervisorAtom, change),
  });
