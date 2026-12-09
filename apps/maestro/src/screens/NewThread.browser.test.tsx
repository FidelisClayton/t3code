import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { NewThread } from "./NewThread";

const { startThread } = vi.hoisted(() => ({ startThread: vi.fn() }));

vi.mock("~/state/commands", () => ({ startThread }));
vi.mock("~/state/providers", () => ({
  useProviders: () => [
    {
      instanceId: "claudeAgent",
      name: "Claude",
      available: true,
      setupHint: null,
      models: [{ slug: "opus", name: "Opus", isDefault: true }],
    },
    {
      instanceId: "codex",
      name: "Codex",
      available: true,
      setupHint: null,
      models: [
        { slug: "gpt-a", name: "GPT A", isDefault: true },
        { slug: "gpt-b", name: "GPT B", isDefault: false },
      ],
    },
    {
      instanceId: "other" as never,
      name: "Outro",
      available: false,
      setupHint: "Instale o CLI",
      models: [],
    },
  ],
}));

const env = "env" as EnvironmentId;

function setup() {
  startThread.mockReset();
  startThread.mockResolvedValue({ ok: true, value: { threadId: "t1" as ThreadId } });
  const onCreated = vi.fn();
  return {
    onCreated,
    ui: (
      <NewThread
        environmentId={env}
        projectId={"p" as ProjectId}
        projectTitle="Proj"
        onCreated={onCreated}
        onCancel={vi.fn()}
      />
    ),
  };
}

describe("NewThread", () => {
  it("starts a Codex thread with the chosen model", async () => {
    const { ui, onCreated } = setup();
    await using screen = await render(ui);
    await userEvent.click(screen.getByRole("button", { name: "Codex" }));
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Modelo" }), "gpt-b");
    await userEvent.type(screen.getByRole("textbox"), "faça{Enter}");
    await vi.waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(startThread).toHaveBeenCalledWith({
      environmentId: env,
      projectId: "p",
      instanceId: "codex",
      model: "gpt-b",
      text: "faça",
    });
    expect(onCreated).toHaveBeenCalledWith({ environmentId: env, threadId: "t1" });
  });

  it("keeps an unavailable provider disabled and shows its hint", async () => {
    const { ui } = setup();
    await using screen = await render(ui);
    await expect.element(screen.getByRole("button", { name: "Outro" })).toBeDisabled();
    await expect.element(screen.getByText("Instale o CLI")).toBeVisible();
  });
});
