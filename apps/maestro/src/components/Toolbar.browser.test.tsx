import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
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
