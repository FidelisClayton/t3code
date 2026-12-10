import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { AppAtomRegistryProvider, appAtomRegistry } from "~/state/registry";
import type { Health } from "../../supervisor/contract.ts";
import { fromSnapshot, OFFLINE, supervisorAtom } from "~/state/supervisor";
import { Toolbar } from "./Toolbar";

const ui = <Toolbar title="Painel" inspectorOpen onToggleInspector={vi.fn()} onResume={vi.fn()} />;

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

  it("shows 'Supervisor fora do ar' while the stream is down, with the reason on hover", async () => {
    await using screen = await shown();
    await userEvent.hover(screen.getByText("Supervisor fora do ar"));
    await expect.element(page.getByText("Sem conexão com o supervisor")).toBeVisible();
  });

  it("names the reason when the supervisor is up but cannot reach T3", async () => {
    withHealth({ connection: "sem acesso" });
    await using screen = await shown();
    await userEvent.hover(screen.getByText("Supervisor fora do ar"));
    await expect.element(page.getByText("O supervisor não tem acesso ao T3")).toBeVisible();
  });

  it("hides the indicator while the supervisor is healthy", async () => {
    withHealth({ connection: "conectado" });
    await using screen = await shown();
    await expect.element(screen.getByText("Supervisor fora do ar")).not.toBeInTheDocument();
  });
});
