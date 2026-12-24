import { RuntimeRequestId } from "@t3tools/contracts/baseSchemas";
import { expect, it, vi } from "vite-plus/test";

import { userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import type { CommandResult } from "~/state/commands";
import type { ThreadPendingApproval } from "~/state/thread";
import { ApprovalCard } from "./ApprovalCard";

const approval = (overrides: Partial<ThreadPendingApproval> = {}): ThreadPendingApproval => ({
  requestId: RuntimeRequestId.make("req-1"),
  requestKind: "command",
  createdAt: "2026-12-09T10:00:00.000Z",
  detail: "rm -rf build",
  responseCapability: "live",
  ...overrides,
});

it("sends the chosen decision, disables the buttons meanwhile and re-enables them on a server error", async () => {
  let settle: (result: CommandResult) => void = () => {};
  const onRespond = vi.fn(
    () =>
      new Promise<CommandResult>((resolve) => {
        settle = resolve;
      }),
  );
  await using screen = await render(<ApprovalCard approval={approval()} onRespond={onRespond} />);

  await screen.getByRole("button", { name: "Aprovar", exact: true }).click();

  expect(onRespond).toHaveBeenCalledWith("accept");
  await expect.element(screen.getByRole("button", { name: "Recusar" })).toBeDisabled();
  await expect.element(screen.getByRole("button", { name: "Aprovar", exact: true })).toBeDisabled();

  settle({ ok: false, error: "Servidor fora do ar" });

  await expect.element(screen.getByText("Servidor fora do ar")).toBeVisible();
  await expect.element(screen.getByRole("button", { name: "Recusar" })).toBeEnabled();
});

it("offers only the server's options and shows their warning", async () => {
  await using screen = await render(
    <ApprovalCard
      approval={approval({
        options: [
          { decision: "accept", label: "Permitir uma vez" },
          { decision: "decline", label: "Negar", warning: "O agente vai parar." },
        ],
      })}
      onRespond={vi.fn()}
    />,
  );

  await expect.element(screen.getByRole("button", { name: /Permitir uma vez/ })).toBeVisible();
  await expect.element(screen.getByText("O agente vai parar.")).toBeVisible();
  expect(screen.getByRole("button", { name: /sessão/i }).elements()).toHaveLength(0);
});

it("page variant picks with a digit and sends only on Enter", async () => {
  const onRespond = vi.fn(async () => ({ ok: true as const, value: undefined }));
  await using screen = await render(
    <ApprovalCard approval={approval()} onRespond={onRespond} variant="page" />,
  );

  await userEvent.keyboard("3");
  expect(onRespond).not.toHaveBeenCalled();
  await userEvent.keyboard("{Enter}");
  expect(onRespond).toHaveBeenCalledWith("accept");
  await expect.element(screen.getByRole("button", { name: /Recusar/ })).toBeDisabled();
});

it("inline variant ignores digit keys", async () => {
  const onRespond = vi.fn();
  await using _screen = await render(<ApprovalCard approval={approval()} onRespond={onRespond} />);
  await userEvent.keyboard("1");
  await userEvent.keyboard("{Enter}");
  expect(onRespond).not.toHaveBeenCalled();
});
