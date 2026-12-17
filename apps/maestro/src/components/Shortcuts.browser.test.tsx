import { beforeEach, describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/styles.css";
import { render } from "../../test/render";
import { useShortcuts } from "~/lib/keys";
import { Shortcuts } from "./Shortcuts";

const LABELS = [{ key: "j", label: "Próximo item" }, { key: "Ctrl+Backspace" }];

function Harness() {
  useShortcuts(() => {}, LABELS);
  return <button type="button">Antes</button>;
}

describe("Shortcuts", () => {
  beforeEach(() => {
    window.location.hash = "#/";
  });

  it("opens on ?, lists registered shortcuts, switches tabs and closes with Esc", async () => {
    await using screen = await render(
      <>
        <Harness />
        <Shortcuts />
      </>,
    );
    const before = screen.getByRole("button", { name: "Antes" });
    await userEvent.click(before);
    await userEvent.keyboard("?");
    const dialog = page.getByRole("dialog");
    await expect.element(dialog).toBeVisible();
    await expect.element(dialog.getByText("Próximo item")).toBeVisible();
    await expect.element(dialog.getByText("Atalho Ctrl+⌫")).toBeVisible();
    await expect.element(dialog.getByText("Abrir esta ajuda")).toBeVisible();

    await userEvent.click(dialog.getByRole("tab", { name: "Ferramentas" }));
    for (const name of [
      "Painel",
      "Caixa de decisões",
      "Uso",
      "Agendamentos",
      "Atividade",
      "Configurações",
    ]) {
      await expect.element(dialog.getByRole("button", { name })).toBeVisible();
    }
    await userEvent.click(dialog.getByRole("button", { name: "Uso" }));
    expect(window.location.hash).toBe("#/uso");

    await userEvent.keyboard("?");
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    await expect.element(before).toHaveFocus();
  });

  it("ignores ? while typing", async () => {
    await using screen = await render(
      <>
        <textarea aria-label="Mensagem" />
        <Shortcuts />
      </>,
    );
    await userEvent.type(screen.getByLabelText("Mensagem"), "?");
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  });
});
