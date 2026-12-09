import { describe, expect, it } from "vite-plus/test";

import { selectProviders } from "./providers";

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
