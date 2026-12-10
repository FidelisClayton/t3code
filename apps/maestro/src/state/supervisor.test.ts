import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { Recap, StreamSnapshot, Summary } from "../../supervisor/contract.ts";
import {
  ageText,
  applyDelta,
  freshRow,
  fromSnapshot,
  OFFLINE,
  sessionRecap,
  startSupervisor,
  historyUnavailableReason,
  unavailableReason,
  type SupervisorState,
} from "./supervisor";

const row = (patch: Partial<Summary> = {}): Summary => ({
  scope: "agent",
  id: "t1",
  threadId: "t1",
  text: "Rodando testes",
  fingerprint: "fp-1",
  updatedAt: 1000,
  ...patch,
});
const snapshot = (patch: Partial<StreamSnapshot> = {}): StreamSnapshot => ({
  summaries: [row()],
  verdicts: [],
  transitions: [],
  recaps: [],
  focus: null,
  health: { connection: "conectado" },
  ...patch,
});
const live = fromSnapshot(snapshot());
const recap = (id: number, returnedAt: number): Recap => ({
  id,
  leftAt: returnedAt - 600_000,
  returnedAt,
  text: `Resumo ${id}`,
  hole: false,
});

describe("freshRow", () => {
  it("returns the row only while its fingerprint matches", () => {
    expect(freshRow(live, "agent", "t1", "fp-1")?.text).toBe("Rodando testes");
    expect(freshRow(live, "agent", "t1", "fp-2")).toBeNull();
    expect(freshRow(live, "tarefa", "t1", "fp-1")).toBeNull();
  });
  it("ignores rows while the stream is disconnected", () => {
    expect(freshRow({ ...live, connected: false }, "agent", "t1", "fp-1")).toBeNull();
  });
});

describe("applyDelta", () => {
  it("replaces a summary and drops the rows of a removed thread", () => {
    const next = applyDelta(live, {
      kind: "summary",
      row: row({ text: "Outro", fingerprint: "fp-2" }),
    });
    expect(freshRow(next, "agent", "t1", "fp-2")?.text).toBe("Outro");
    const tarefa = applyDelta(next, {
      kind: "summary",
      row: row({ scope: "tarefa", id: "p1", threadId: null }),
    });
    const removed = applyDelta(tarefa, { kind: "removed", threadId: "t1" });
    expect(Object.keys(removed.summaries)).toEqual(["tarefa:p1"]);
  });
  it("drops a transition or recap row the stream already delivered", () => {
    const transition = {
      id: 1,
      threadId: "t1",
      projectId: "p1",
      from: "running",
      to: "done",
      at: 1,
    } as unknown as SupervisorState["transitions"][number];
    let next = applyDelta(live, { kind: "transition", row: transition });
    next = applyDelta(next, { kind: "transition", row: transition });
    next = applyDelta(next, { kind: "recap", row: recap(1, 5) });
    next = applyDelta(next, { kind: "recap", row: recap(1, 5) });
    expect(next.transitions).toHaveLength(1);
    expect(next.recaps).toHaveLength(1);
  });
  it("appends recaps and updates health", () => {
    const next = applyDelta(live, { kind: "recap", row: recap(1, 5) });
    expect(next.recaps).toHaveLength(1);
    expect(
      applyDelta(next, { kind: "health", health: { connection: "sem acesso" } }).health,
    ).toEqual({
      connection: "sem acesso",
    });
  });
});

describe("sessionRecap", () => {
  const withRecaps = fromSnapshot(
    snapshot({ recaps: [recap(1, 100), recap(2, 300), recap(3, 200)] }),
  );
  it("picks the latest recap returned in this page session", () => {
    expect(sessionRecap(withRecaps, 150)?.id).toBe(3);
    expect(sessionRecap(withRecaps, 301)).toBeNull();
  });
  it("is null while the supervisor is unreachable", () => {
    expect(sessionRecap({ ...withRecaps, connected: false }, 0)).toBeNull();
  });
});

describe("unavailableReason", () => {
  const withHealth = (health: SupervisorState["health"]) => ({ ...live, health });
  it("is null while connected and running", () => {
    expect(unavailableReason(live)).toBeNull();
  });
  it("explains each way the supervisor is unusable", () => {
    expect(unavailableReason(OFFLINE)).toBe("Sem conexão com o supervisor");
    expect(unavailableReason(withHealth({ connection: "desconectado" }))).toMatch(
      /perdeu a conexão/,
    );
    expect(unavailableReason(withHealth({ connection: "sem acesso" }))).toMatch(
      /sem acesso|não tem acesso/,
    );
    expect(unavailableReason(withHealth({ connection: "conectado", haikuPausedUntil: 1 }))).toMatch(
      /pausadas/,
    );
  });
});

describe("ageText", () => {
  it("counts minutes, hours and days", () => {
    expect(ageText(0, 3 * 60_000)).toBe("há 3 min");
    expect(ageText(0, 2 * 3_600_000)).toBe("há 2 h");
    expect(ageText(0, 3 * 86_400_000)).toBe("há 3 d");
  });
});

describe("startSupervisor", () => {
  class FakeSource {
    static all: FakeSource[] = [];
    readyState = 1;
    closed = false;
    listeners = new Map<string, (event: { data: string }) => void>();
    constructor() {
      FakeSource.all.push(this);
    }
    addEventListener(type: string, listener: (event: { data: string }) => void) {
      this.listeners.set(type, listener);
    }
    close() {
      this.closed = true;
    }
    emit(type: string, data: unknown) {
      this.listeners.get(type)?.({ data: JSON.stringify(data) });
    }
  }
  let state = OFFLINE;
  let visible = true;
  const post = vi.fn();
  let stop: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    FakeSource.all = [];
    state = OFFLINE;
    visible = true;
    post.mockClear();
    stop = startSupervisor({
      openStream: () => new FakeSource(),
      postPresence: post,
      visible: () => visible,
      update: (change) => {
        state = change(state);
      },
    });
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
  });

  it("goes connected on the snapshot, applies deltas and goes offline on error", () => {
    const source = FakeSource.all[0]!;
    source.emit("snapshot", snapshot());
    expect(state.connected).toBe(true);
    source.emit("delta", { kind: "health", health: { connection: "sem acesso" } });
    expect(state.health.connection).toBe("sem acesso");
    source.emit("delta", { kind: "nonsense" });
    source.emit("snapshot", { broken: true });
    expect(state.health.connection).toBe("sem acesso");
    source.listeners.get("error")!({ data: "" });
    expect(state).toBe(OFFLINE);
  });

  it("reopens a stream the browser closed for good", () => {
    const source = FakeSource.all[0]!;
    source.readyState = 2;
    source.listeners.get("error")!({ data: "" });
    expect(FakeSource.all).toHaveLength(1);
    vi.advanceTimersByTime(5000);
    expect(FakeSource.all).toHaveLength(2);
  });

  it("beats now and every 30 s while visible, and stops while the tab is hidden", () => {
    expect(post).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(30_000);
    expect(post).toHaveBeenCalledTimes(2);
    visible = false;
    vi.advanceTimersByTime(90_000);
    expect(post).toHaveBeenCalledTimes(2);
    visible = true;
    vi.advanceTimersByTime(30_000);
    expect(post).toHaveBeenCalledTimes(3);
  });

  it("stops the stream and the heartbeat", () => {
    stop();
    vi.advanceTimersByTime(60_000);
    expect(FakeSource.all[0]!.closed).toBe(true);
    expect(post).toHaveBeenCalledTimes(1);
  });
});

describe("historyUnavailableReason", () => {
  it("ignores a Haiku pause but reports a lost stream or T3 connection", () => {
    const paused = { ...live, health: { connection: "conectado", haikuPausedUntil: 5 } } as const;
    expect(historyUnavailableReason(paused)).toBeNull();
    expect(historyUnavailableReason({ ...live, connected: false })).not.toBeNull();
    expect(
      historyUnavailableReason({ ...live, health: { connection: "sem acesso" } }),
    ).not.toBeNull();
  });
});
