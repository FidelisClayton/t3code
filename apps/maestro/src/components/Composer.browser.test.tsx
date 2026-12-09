import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { Composer } from "./Composer";

describe("Composer", () => {
  it("does not send empty text", async () => {
    const onSubmit = vi.fn();
    await using screen = await render(<Composer onSubmit={onSubmit} />);
    await userEvent.type(screen.getByRole("textbox"), "   {Enter}");
    await expect.element(screen.getByRole("button", { name: "Enviar mensagem" })).toBeDisabled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("sends once while a send is in flight, then clears", async () => {
    let finish: (value: { ok: true; value: undefined }) => void = () => {};
    const onSubmit = vi.fn(() => new Promise<{ ok: true; value: undefined }>((r) => (finish = r)));
    await using screen = await render(<Composer onSubmit={onSubmit} />);
    const box = screen.getByRole("textbox");
    await userEvent.type(box, "oi{Enter}{Enter}");
    expect(onSubmit).toHaveBeenCalledTimes(1);
    finish({ ok: true, value: undefined });
    await expect.element(box).toHaveValue("");
  });

  it("keeps text typed while the send is in flight", async () => {
    let finish: (value: { ok: true; value: undefined }) => void = () => {};
    const onSubmit = vi.fn(() => new Promise<{ ok: true; value: undefined }>((r) => (finish = r)));
    await using screen = await render(<Composer onSubmit={onSubmit} />);
    const box = screen.getByRole("textbox");
    await userEvent.type(box, "oi{Enter}");
    await userEvent.type(box, " mais");
    finish({ ok: true, value: undefined });
    // Typing yields to the event loop, so the send has settled before the value is read.
    await userEvent.type(box, "!");
    await expect.element(box).toHaveValue("oi mais!");
  });

  it("keeps the draft and shows the error when the send fails", async () => {
    const onSubmit = vi.fn(async () => ({ ok: false as const, error: "Sem conexão" }));
    await using screen = await render(<Composer onSubmit={onSubmit} />);
    await userEvent.type(screen.getByRole("textbox"), "oi{Enter}");
    await expect.element(screen.getByRole("alert")).toHaveTextContent("Sem conexão");
    await expect.element(screen.getByRole("textbox")).toHaveValue("oi");
  });

  it("blocks sending and shows the reason", async () => {
    const onSubmit = vi.fn();
    await using screen = await render(
      <Composer onSubmit={onSubmit} blockedReason="Responda o cartão" />,
    );
    await userEvent.type(screen.getByRole("textbox"), "oi{Enter}");
    await expect.element(screen.getByText("Responda o cartão")).toBeVisible();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
