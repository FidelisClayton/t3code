import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import "~/styles.css";
import { render } from "../../../test/render";
import { PermissoesView } from "./Permissoes";

describe("Permissoes", () => {
  it("saves only on the button and then shows the old value struck next to the new one", async () => {
    const onSave = vi.fn(async () => ({ ok: true as const, value: undefined }));
    await using screen = await render(
      <PermissoesView current="approval-required" onSave={onSave} />,
    );

    await userEvent.click(screen.getByRole("radio", { name: /Automático/ }));
    expect(onSave).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Salvar padrão" }));

    expect(onSave).toHaveBeenCalledWith("auto");
    await expect
      .element(screen.getByText("Pedir aprovação", { exact: true }).first())
      .toBeVisible();
    const struck = screen.container.querySelector("s");
    expect(struck?.textContent).toContain("Pedir aprovação");
    expect(screen.container.querySelector("s + span + b")?.textContent).toContain("Automático");
  });

  it("moves between the modes with the arrow keys", async () => {
    const onSave = vi.fn(async () => ({ ok: true as const, value: undefined }));
    await using screen = await render(
      <PermissoesView current="approval-required" onSave={onSave} />,
    );
    screen
      .getByRole("radio", { name: /Pedir aprovação/ })
      .element()
      .focus();
    await userEvent.keyboard("{ArrowRight}");
    await expect
      .element(screen.getByRole("radio", { name: /Aceitar edições/ }))
      .toHaveAttribute("aria-checked", "true");
  });
});
