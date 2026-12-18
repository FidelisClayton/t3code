import { describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";
import { Historico } from "./Historico";

const { rows } = vi.hoisted(() => ({ rows: { value: [] as ReadonlyArray<object> } }));

// oxlint-disable-next-line t3code/no-mock-soup-in-tests -- the page needs a live socket; the test scripts the environment and the changes
vi.mock("@t3tools/client-runtime/state/connections", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  enabledEnvironmentIds: () => ["env"][Symbol.iterator](),
}));
// oxlint-disable-next-line t3code/no-mock-soup-in-tests -- the page needs a live socket; the test scripts the environment and the changes
vi.mock("~/state/settings", () => ({
  useClientSessions: () => [{ sessionId: "b", current: true }],
}));
// oxlint-disable-next-line t3code/no-mock-soup-in-tests -- the page needs a live socket; the test scripts the environment and the changes
vi.mock("~/state/fork", () => ({
  loadSettingsChanges: async () => ({ ok: true, value: { changes: rows.value } }),
}));

describe("Historico", () => {
  it("groups keys of one save and shows the newest values", async () => {
    rows.value = [
      {
        at: "2026-12-17T10:00:00.000Z",
        sessionId: "a",
        subject: "Chrome",
        key: "theme",
        oldValue: null,
        newValue: "dark",
      },
      {
        at: "2026-12-17T10:00:00.000Z",
        sessionId: "a",
        subject: "Chrome",
        key: "fontSize",
        oldValue: null,
        newValue: 14,
      },
      {
        at: "2026-12-16T10:00:00.000Z",
        sessionId: "b",
        key: "locale",
        oldValue: null,
        newValue: null,
      },
      {
        at: "2026-12-15T10:00:00.000Z",
        sessionId: "c",
        key: "gitEnabled",
        oldValue: null,
        newValue: true,
      },
    ];
    await using screen = await render(<Historico />);
    await expect.element(screen.getByText("Chrome")).toBeVisible();
    await expect.element(screen.getByText("Este dispositivo")).toBeVisible();
    await expect.element(screen.getByText("Outro dispositivo")).toBeVisible();
    await expect.element(screen.getByText("dark", { exact: true })).toBeVisible();
    expect(screen.getByText("theme").elements()).toHaveLength(1);
    expect(screen.container.querySelectorAll("ol > li")).toHaveLength(3);
  });

  it("shows readable names, the mode label and the value it replaced", async () => {
    rows.value = [
      {
        at: "2026-12-17T10:00:00.000Z",
        sessionId: "a",
        subject: "one-time-token",
        key: "defaultRuntimeMode",
        oldValue: "approval-required",
        newValue: "auto",
      },
    ];
    await using screen = await render(<Historico />);
    await expect.element(screen.getByText("Pareamento")).toBeVisible();
    await expect.element(screen.getByText("Permissões padrão")).toBeVisible();
    expect(screen.container.querySelector("b")?.textContent).toContain("Automático");
    expect(screen.container.querySelector("s")?.textContent).toContain("Pedir aprovação");
  });

  it("shows an empty state", async () => {
    rows.value = [];
    await using screen = await render(<Historico />);
    await expect.element(screen.getByText("Nenhum ajuste registrado ainda.")).toBeVisible();
  });
});
