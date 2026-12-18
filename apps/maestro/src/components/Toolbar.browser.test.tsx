import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { AppAtomRegistryProvider, appAtomRegistry } from "~/state/registry";
import type { Focus, Health } from "../../supervisor/contract.ts";
import { fromSnapshot, OFFLINE, supervisorAtom } from "~/state/supervisor";
import { Toolbar } from "./Toolbar";

const ui = <Toolbar title="Painel" inspectorOpen onToggleInspector={vi.fn()} onResume={vi.fn()} />;

// Below 52rem the theme toggle and Foco move into the menu sheet.
beforeEach(() => page.viewport(1280, 720));

afterEach(() => {
  localStorage.removeItem("maestro.theme");
  document.documentElement.classList.add("dark");
});

describe("Toolbar theme toggle", () => {
  it("switches the dark class and persists the choice", async () => {
    document.documentElement.classList.add("dark");
    {
      await using screen = await render(ui);
      await userEvent.click(screen.getByRole("button", { name: "Usar tema claro" }));
      expect(document.documentElement.classList.contains("dark")).toBe(false);
      expect(localStorage.getItem("maestro.theme")).toBe("light");
      await expect.element(screen.getByRole("button", { name: "Usar tema escuro" })).toBeVisible();
    }
    // What index.html's inline script does on the next load, then a fresh mount.
    document.documentElement.classList.toggle(
      "dark",
      localStorage.getItem("maestro.theme") !== "light",
    );
    await using again = await render(ui);
    await expect.element(again.getByRole("button", { name: "Usar tema escuro" })).toBeVisible();
  });

  it("opens the resume card from the button", async () => {
    const onResume = vi.fn();
    await using screen = await render(
      <Toolbar title="Painel" inspectorOpen onToggleInspector={vi.fn()} onResume={onResume} />,
    );
    await userEvent.click(screen.getByRole("button", { name: /Onde eu estava/ }));
    expect(onResume).toHaveBeenCalledOnce();
  });
});

describe("Toolbar supervisor indicator", () => {
  afterEach(() => appAtomRegistry.set(supervisorAtom, OFFLINE));
  const withHealth = (health: Health) =>
    appAtomRegistry.set(
      supervisorAtom,
      fromSnapshot({
        summaries: [],
        verdicts: [],
        transitions: [],
        recaps: [],
        focus: null,
        health,
      }),
    );
  const shown = () => render(<AppAtomRegistryProvider>{ui}</AppAtomRegistryProvider>);

  it("shows 'Supervisor fora do ar' while the stream is down, with the reason on tap", async () => {
    await using screen = await shown();
    await userEvent.click(screen.getByText("Supervisor fora do ar"));
    await expect.element(page.getByText("Sem conexão com o supervisor")).toBeVisible();
  });

  it("names the reason when the supervisor is up but cannot reach T3", async () => {
    withHealth({ connection: "sem acesso" });
    await using screen = await shown();
    await userEvent.click(screen.getByText("Supervisor fora do ar"));
    await expect.element(page.getByText("O supervisor não tem acesso ao T3")).toBeVisible();
  });

  it("hides the indicator while the supervisor is healthy", async () => {
    withHealth({ connection: "conectado" });
    await using screen = await shown();
    await expect.element(screen.getByText("Supervisor fora do ar")).not.toBeInTheDocument();
  });
});

describe("FocusControl", () => {
  const T0 = Date.parse("2026-12-09T10:00:00.000Z");
  const fetchMock = vi.fn();
  const shown = () => render(<AppAtomRegistryProvider>{ui}</AppAtomRegistryProvider>);
  const withFocus = (focus: Focus | null, health: Health = { connection: "conectado" }) =>
    appAtomRegistry.set(
      supervisorAtom,
      fromSnapshot({ summaries: [], verdicts: [], transitions: [], recaps: [], focus, health }),
    );
  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
    vi.setSystemTime(T0);
    withFocus(null);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    appAtomRegistry.set(supervisorAtom, OFFLINE);
  });

  it("starts a block of the chosen length", async () => {
    await using screen = await shown();
    await userEvent.click(screen.getByRole("button", { name: "Foco" }));
    await userEvent.click(screen.getByRole("button", { name: "50 min" }));
    expect(fetchMock).toHaveBeenCalledWith(
      "/supervisor/focus",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ minutes: 50 }) }),
    );
  });

  it("shows the minutes left and ends the block on request", async () => {
    withFocus({ startedAt: T0, endsAt: T0 + 25 * 60_000, endedAt: null });
    await using screen = await shown();
    await expect.element(screen.getByText("Foco · 25 min")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Encerrar" }));
    expect(fetchMock).toHaveBeenCalledWith(
      "/supervisor/focus",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("says 'Foco sem triagem' while triage is unavailable", async () => {
    withFocus(
      { startedAt: T0, endsAt: T0 + 25 * 60_000, endedAt: null },
      { connection: "conectado", haikuPausedUntil: T0 + 60_000 },
    );
    await using screen = await shown();
    await expect.element(screen.getByText(/Foco sem triagem/)).toBeVisible();
  });

  it("goes back to 'Foco' when the block reaches its end, without a reload", async () => {
    withFocus({ startedAt: T0, endsAt: T0 + 400, endedAt: null });
    await using screen = await shown();
    await expect.element(screen.getByRole("button", { name: "Encerrar" })).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Foco" })).toBeVisible();
  });

  it("counts a block that starts later from the current clock", async () => {
    await using screen = await shown();
    vi.setSystemTime(T0 + 10 * 60_000);
    withFocus({ startedAt: T0 + 10 * 60_000, endsAt: T0 + 35 * 60_000, endedAt: null });
    await expect.element(screen.getByText("Foco · 25 min")).toBeVisible();
  });

  it("tells the user when the supervisor refuses the request", async () => {
    fetchMock.mockResolvedValue({ ok: false });
    await using screen = await shown();
    await userEvent.click(screen.getByRole("button", { name: "Foco" }));
    await userEvent.click(screen.getByRole("button", { name: "25 min" }));
    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("Não foi possível alterar o foco");
  });
});
