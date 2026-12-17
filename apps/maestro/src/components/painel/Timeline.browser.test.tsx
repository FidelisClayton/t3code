import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { OFFLINE, type SupervisorState } from "~/state/supervisor";
import type { Transition } from "../../../supervisor/contract.ts";
import { Timeline, type TimelineThread } from "./Timeline";

const threads = new Map<string, TimelineThread>([
  [
    "t1",
    {
      title: "Corrigir filtro",
      project: "Relatórios",
      route: { name: "caixa", ref: null },
    },
  ],
]);

const at = Date.parse("2026-12-09T12:00:00.000Z");

beforeEach(() => vi.setSystemTime(at));
afterEach(() => vi.useRealTimers());
const row = (id: number, kind: Transition["kind"]): Transition => ({
  id,
  threadId: "t1",
  tarefaId: "p1",
  at: at - (10 - id) * 60_000,
  kind,
  requestId: null,
});
const online = (transitions: ReadonlyArray<Transition>): SupervisorState => ({
  ...OFFLINE,
  connected: true,
  health: { connection: "conectado" },
  transitions,
});

describe("Timeline", () => {
  it("shows a clear empty state while the supervisor is down", async () => {
    await using screen = await render(<Timeline supervisor={OFFLINE} threads={threads} />);
    await expect.element(screen.getByText("Supervisor fora do ar")).toBeVisible();
    await expect.element(screen.getByRole("button")).not.toBeInTheDocument();
  });

  it("draws a row per agent, opens it on click and says when history was cut", async () => {
    const many = Array.from({ length: 500 }, (_, i) => row(i + 10, "subagent-created"));
    await using screen = await render(
      <Timeline
        supervisor={online([row(1, "run-started"), row(2, "run-completed"), ...many])}
        threads={threads}
      />,
    );
    await expect.element(screen.getByText(/últimas 500 transições/)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Abrir conversa: Corrigir filtro" }));
    expect(window.location.hash).toBe("#/caixa");
  });
});
