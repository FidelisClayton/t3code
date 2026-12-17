import { describe, expect, it } from "vite-plus/test";

import { compareProjectTitles, deriveProjectIdentity } from "./projectIdentity";

describe("projectIdentity", () => {
  it("derives a stable monogram and color from the title", () => {
    const a = deriveProjectIdentity("Cobrança");
    expect(a).toEqual(deriveProjectIdentity("  cobrança "));
    expect(a.monogram.length).toBeGreaterThan(0);
    expect(a.colorClass).toMatch(/^text-/);
  });

  it("sorts ignoring case and accents", () => {
    const titles = ["zeta", "Álamo", "beta", "Alfa"];
    expect([...titles].sort(compareProjectTitles)).toEqual(["Álamo", "Alfa", "beta", "zeta"]);
  });
});
