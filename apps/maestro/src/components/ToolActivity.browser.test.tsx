// oxlint-disable t3code/no-mock-soup-in-tests -- This test stubs the live T3 server connection and state hooks, which a browser test cannot run.
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as DateTime from "effect/DateTime";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import "~/styles.css";
import { render } from "../../test/render";
import { ToolGroup, type ToolItem } from "./ToolActivity";

const mocks = vi.hoisted(() => ({ sendMessage: vi.fn() }));
vi.mock("~/state/commands", () => ({ sendMessage: mocks.sendMessage }));

const threadRef = { environmentId: "env" as EnvironmentId, threadId: "t" as ThreadId };
const at = (seconds: number) => DateTime.makeUnsafe(Date.UTC(2026, 11, 9, 14, 0, seconds));

const read = {
  id: "r1",
  type: "dynamic_tool",
  toolName: "Read",
  title: "use-chat-scroll.ts",
  input: { file_path: "use-chat-scroll.ts" },
  output: "conteúdo do arquivo",
  status: "completed",
  startedAt: at(0),
  completedAt: at(1),
  updatedAt: at(1),
} as unknown as ToolItem;

const command = (over: Record<string, unknown>) =>
  ({
    id: "c1",
    type: "command_execution",
    input: "vp run check",
    output: "",
    status: "completed",
    exitCode: 0,
    startedAt: at(1),
    completedAt: at(4),
    updatedAt: at(4),
    ...over,
  }) as unknown as ToolItem;

beforeEach(() => mocks.sendMessage.mockReset());

describe("ToolGroup", () => {
  it("summarizes a finished turn and opens to arguments and output", async () => {
    await using screen = await render(
      <ToolGroup threadRef={threadRef} items={[read, command({ output: "ok" })]} />,
    );
    const group = screen.getByRole("button", { name: /Trabalhou por 4 s · 2 ferramentas/ });
    await expect.element(group).toBeVisible();
    expect(group.element().textContent).toContain("Leu 1 arquivo, rodou 1 comando");
    expect(screen.getByText("vp run check").elements()).toHaveLength(0);

    await group.click();
    await screen.getByRole("button", { name: /Comando/ }).click();
    await expect.element(screen.getByText("Argumentos")).toBeVisible();
    await expect.element(screen.getByText("Saída")).toBeVisible();
    await expect.element(screen.getByText("exit 0")).toBeVisible();
    await expect.element(screen.getByText("3 s")).toBeVisible();
  });

  it("marks a running call blue and leaves the duration out", async () => {
    const running = command({ status: "running", completedAt: null, exitCode: undefined });
    await using screen = await render(<ToolGroup threadRef={threadRef} items={[running]} />);
    const group = screen.getByRole("button", { name: /em andamento 1 ferramenta/ });
    await expect.element(group).toBeVisible();
    expect(group.element().querySelector(".text-running")).not.toBeNull();
    await group.click();
    await expect.element(screen.getByText("em andamento").nth(1)).toBeInTheDocument();
  });

  it("shows the error line of a failed call and asks the agent to retry", async () => {
    mocks.sendMessage.mockResolvedValue({ ok: true, value: undefined });
    const failed = command({ status: "failed", exitCode: 1, output: "linha\n3 erros de tipo\n" });
    await using screen = await render(<ToolGroup threadRef={threadRef} items={[failed]} />);
    await screen.getByRole("button", { name: /Trabalhou por/ }).click();
    const alert = screen.getByRole("alert");
    await expect.element(alert).toBeVisible();
    expect(alert.element().textContent).toContain("3 erros de tipo");
    await expect.element(screen.getByText("exit 1")).toBeVisible();
    await screen.getByRole("button", { name: "Tentar de novo" }).click();
    expect(mocks.sendMessage).toHaveBeenCalledWith(
      threadRef,
      expect.stringContaining("Tente de novo"),
    );
    await expect.element(screen.getByText("Pedido enviado")).toBeVisible();
  });
});
