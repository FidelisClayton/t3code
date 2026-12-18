import { describe, expect, it } from "vite-plus/test";

import { findFinalReport, parseMaestroRelatorio } from "./maestroRelatorio";

const report = (patch: object = {}) =>
  JSON.stringify({
    resumo: "Tudo pronto.",
    feito: ["A"],
    pendente: [],
    links: [{ label: "PR", url: "https://x.dev/1" }],
    arquivos: ["a.ts"],
    ...patch,
  });
const fence = (json: string) => `Fim.\n\n\`\`\`maestro-relatorio\n${json}\n\`\`\``;

describe("maestroRelatorio", () => {
  it("parses a valid report", () => {
    expect(parseMaestroRelatorio(report())?.resumo).toBe("Tudo pronto.");
  });
  it("rejects invalid JSON, extra keys and non-http links", () => {
    expect(parseMaestroRelatorio("{nope")).toBeNull();
    expect(parseMaestroRelatorio(report({ extra: 1 }))).toBeNull();
    expect(
      parseMaestroRelatorio(report({ links: [{ label: "x", url: "javascript:alert(1)" }] })),
    ).toBeNull();
  });
  it("finds the report in the newest message that has one", () => {
    const found = findFinalReport([
      fence(report({ resumo: "Antigo" })),
      fence(report({ resumo: "Novo" })),
      "só texto",
    ]);
    expect(found?.resumo).toBe("Novo");
    expect(findFinalReport(["nada"])).toBeNull();
  });
});
