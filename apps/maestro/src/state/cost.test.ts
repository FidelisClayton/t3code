import { describe, expect, it } from "vite-plus/test";

import { accessHint, costLabel, summarizeCost } from "./cost";

const row = {
  provider: "claude",
  inputTokens: 1,
  outputTokens: 1,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};

describe("cost label", () => {
  it("shows a price, never zero, for a model without one", () => {
    const priced = summarizeCost({
      models: [{ ...row, model: "a", costUsd: 1.234 }],
      unmappedProviders: [],
    });
    expect(costLabel(priced!)).toMatch(/1,23/);
    const unpriced = summarizeCost({ models: [{ ...row, model: "b" }], unmappedProviders: [] });
    expect(costLabel(unpriced!)).toBe("sem preço");
    const mixed = summarizeCost({
      models: [
        { ...row, model: "a", costUsd: 2 },
        { ...row, model: "b" },
      ],
      unmappedProviders: [],
    });
    expect(costLabel(mixed!)).toMatch(/\+ sem preço$/);
    expect(summarizeCost({ models: [], unmappedProviders: ["opencode"] })).toBeNull();
  });
});

describe("access hint", () => {
  it("names the providers that need usage access and stays silent otherwise", () => {
    const base = { models: [], unmappedProviders: [] };
    expect(accessHint({ ...base, usageAccessNeeded: ["claude"] })).toBe(
      "Permita o acesso ao uso do Claude para ver o custo",
    );
    expect(accessHint(base)).toBeNull();
    expect(accessHint(null)).toBeNull();
  });
});
