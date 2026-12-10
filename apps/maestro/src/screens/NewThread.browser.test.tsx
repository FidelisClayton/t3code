import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { NewThread } from "./NewThread";

const { startThread, startOrchestrator } = vi.hoisted(() => ({
  startThread: vi.fn(),
  startOrchestrator: vi.fn(),
}));

vi.mock("~/state/commands", () => ({ startThread, startOrchestrator }));
vi.mock("~/state/providers", async (importActual) => ({
  ...(await importActual<typeof import("~/state/providers")>()),
  useProviders: () => [
    {
      instanceId: "claudeAgent",
      name: "Claude",
      available: true,
      setupHint: null,
      models: [
        { slug: "sonnet", name: "Sonnet", isDefault: true },
        { slug: "opus", name: "Opus", isDefault: false },
      ],
      supportedRuntimeModes: ["approval-required", "auto-accept-edits", "auto", "full-access"],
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
      supportedRuntimeModes: ["approval-required", "auto-accept-edits", "full-access"],
    },
    {
      instanceId: "other" as never,
      name: "Outro",
      available: false,
      setupHint: "Instale o CLI",
      models: [],
      supportedRuntimeModes: [],
    },
  ],
}));

const env = "env" as EnvironmentId;

function setup() {
  startThread.mockReset();
  startOrchestrator.mockReset();
  startOrchestrator.mockResolvedValue({ ok: true, value: { threadId: "t2" as ThreadId } });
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
    expect(startOrchestrator).not.toHaveBeenCalled();
    expect(onCreated).toHaveBeenCalledWith({ environmentId: env, threadId: "t1" });
  });

  it("keeps an unavailable provider disabled and shows its hint", async () => {
    const { ui } = setup();
    await using screen = await render(ui);
    await expect.element(screen.getByRole("button", { name: "Outro" })).toBeDisabled();
    await expect.element(screen.getByText("Instale o CLI")).toBeVisible();
  });

  it("starts an orchestrator on Opus with auto preselected", async () => {
    const { ui, onCreated } = setup();
    await using screen = await render(ui);
    await userEvent.click(screen.getByRole("button", { name: "Orquestrador" }));
    await expect.element(screen.getByRole("combobox", { name: "Modelo" })).toHaveValue("opus");
    const mode = screen.getByRole("combobox", { name: "Modo de execução" });
    await expect.element(mode).toHaveValue("auto");
    await userEvent.type(screen.getByRole("textbox"), "migrar{Enter}");
    await vi.waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(startOrchestrator).toHaveBeenCalledWith({
      environmentId: env,
      projectId: "p",
      instanceId: "claudeAgent",
      model: "opus",
      runtimeMode: "auto",
      goal: "migrar",
    });
    expect(startThread).not.toHaveBeenCalled();
  });

  it("preselects auto-accept-edits and hides auto for a provider without it", async () => {
    const { ui } = setup();
    await using screen = await render(ui);
    await userEvent.click(screen.getByRole("button", { name: "Orquestrador" }));
    await userEvent.click(screen.getByRole("button", { name: "Codex" }));
    const mode = screen.getByRole("combobox", { name: "Modo de execução" });
    await expect.element(mode).toHaveValue("auto-accept-edits");
    await expect
      .element(screen.getByRole("option", { name: "Automático" }))
      .not.toBeInTheDocument();
  });

  it("warns before submit when full access is chosen", async () => {
    const { ui } = setup();
    await using screen = await render(ui);
    await userEvent.click(screen.getByRole("button", { name: "Orquestrador" }));
    await expect.element(screen.getByRole("alert")).not.toBeInTheDocument();
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Modo de execução" }),
      "full-access",
    );
    await expect.element(screen.getByRole("alert")).toBeVisible();
  });
});
