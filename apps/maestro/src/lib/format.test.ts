import { describe, expect, it } from "vite-plus/test";

import { formatDuration, formatPercent, formatTokens, formatUsd } from "./format";

describe("format", () => {
  it("formats durations", () => {
    expect(formatDuration(4_000)).toBe("4s");
    expect(formatDuration(134_000)).toBe("2m 14s");
  });
  it("uses pt-BR numbers", () => {
    expect(formatPercent(0.5)).toContain("50,0");
    expect(formatTokens(1_500)).toContain("1,5");
    expect(formatUsd(1.5)).toContain("1,50");
  });
});
