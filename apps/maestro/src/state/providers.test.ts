import { describe, expect, it } from "vite-plus/test";

import {
  defaultOrchestratorMode,
  offeredRuntimeModes,
  selectProviders,
  strongModel,
} from "./providers";

const provider = (instanceId: string, patch: object = {}) => ({
  instanceId,
  driver: instanceId,
  enabled: true,
  installed: true,
  auth: { status: "authenticated" },
  models: [{ slug: `${instanceId}-model`, name: `${instanceId} model`, isCustom: false }],
  ...patch,
});

const config = (...providers: ReadonlyArray<object>) => ({ providers }) as never;

describe("selectProviders", () => {
  it("keeps only Claude and Codex", () => {
    const providers = selectProviders(
      config(provider("cursor"), provider("codex"), provider("claudeAgent")),
    );
    expect(providers.map((entry) => entry.instanceId)).toEqual(["claudeAgent", "codex"]);
    expect(providers[1]?.models).toEqual([
      { slug: "codex-model", name: "codex model", isDefault: false },
    ]);
  });

  it("marks a provider that is not installed or not signed in unavailable and keeps its hint", () => {
    const [claude, codex] = selectProviders(
      config(
        provider("claudeAgent", { installed: false, message: "Claude CLI not found" }),
        provider("codex", { auth: { status: "unauthenticated" }, message: "Run codex login" }),
      ),
    );
    expect(claude).toMatchObject({ available: false, setupHint: "Claude CLI not found" });
    expect(codex).toMatchObject({ available: false, setupHint: "Run codex login" });
  });

  it("marks a ready provider available with no hint", () => {
    expect(selectProviders(config(provider("codex")))[0]).toMatchObject({
      available: true,
      setupHint: null,
    });
  });
});

describe("orchestrator defaults", () => {
  const option = (patch: object = {}) => ({
    ...selectProviders(config(provider("claudeAgent", patch)))[0]!,
  });

  it("preselects auto when the provider supports it", () => {
    const claude = option({ supportedRuntimeModes: ["approval-required", "auto", "full-access"] });
    expect(defaultOrchestratorMode(claude)).toBe("auto");
  });

  it("preselects auto-accept-edits and does not offer auto when the provider lacks it", () => {
    const codex = option({ supportedRuntimeModes: ["approval-required", "auto-accept-edits"] });
    expect(defaultOrchestratorMode(codex)).toBe("auto-accept-edits");
    expect(offeredRuntimeModes(codex)).toEqual(["approval-required", "auto-accept-edits"]);
  });

  it("offers every mode when the provider reports none", () => {
    expect(offeredRuntimeModes(option())).toHaveLength(4);
  });

  it("picks the Opus model, else the default", () => {
    const models = [
      { slug: "claude-sonnet", name: "Sonnet", isCustom: false, isDefault: true },
      { slug: "claude-opus", name: "Opus", isCustom: false },
    ];
    expect(strongModel(option({ models }))).toBe("claude-opus");
    expect(strongModel(option({ models: models.slice(0, 1) }))).toBe("claude-sonnet");
  });
});

describe("selectProviders effort", () => {
  const withCapabilities = (optionDescriptors: ReadonlyArray<object>) =>
    config(
      provider("claudeAgent", {
        models: [
          { slug: "opus", name: "Opus", isCustom: false, capabilities: { optionDescriptors } },
          { slug: "plain", name: "Plain", isCustom: false, capabilities: null },
        ],
      }),
    );

  it("reads the reasoning select, drops prompt-injected levels, and finds the default", () => {
    const [claude] = selectProviders(
      withCapabilities([
        { id: "fastMode", label: "Fast", type: "boolean" },
        {
          id: "effort",
          label: "Esforço",
          type: "select",
          promptInjectedValues: ["ultrathink"],
          options: [
            { id: "low", label: "Baixo" },
            { id: "high", label: "Alto", isDefault: true },
            { id: "ultrathink", label: "Ultrathink" },
          ],
        },
      ]),
    );
    expect(claude?.models[0]?.effort).toEqual({
      optionId: "effort",
      choices: [
        { id: "low", label: "Baixo" },
        { id: "high", label: "Alto" },
      ],
      defaultId: "high",
    });
  });

  it("leaves effort out when the model has no reasoning select with a choice to make", () => {
    const [claude] = selectProviders(
      withCapabilities([
        { id: "effort", label: "Esforço", type: "select", options: [{ id: "only", label: "Só" }] },
      ]),
    );
    expect(claude?.models[0]).not.toHaveProperty("effort");
    expect(claude?.models[1]).not.toHaveProperty("effort");
  });
});
