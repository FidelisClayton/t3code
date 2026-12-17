import { describe, expect, it } from "vite-plus/test";

import { formatDuration, formatPercent, formatTokens, formatUsd } from "./format";

describe("format", () => {
  it("formats durations", () => {
    expect(formatDuration(47)).toBe("47 ms");
    expect(formatDuration(2_500)).toBe("2,5 s");
    expect(formatDuration(4_000)).toBe("4 s");
    expect(formatDuration(134_000)).toBe("2 min 14 s");
    expect(formatDuration(3_725_000)).toBe("1 h 2 min 5 s");
  });
  it("uses pt-BR numbers", () => {
    expect(formatPercent(0.5)).toContain("50,0");
    expect(formatTokens(1_500)).toContain("1,5");
    expect(formatUsd(1.5)).toContain("1,50");
  });
});
