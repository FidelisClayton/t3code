import { describe, expect, it } from "vite-plus/test";

import { errorLine, lineDelta, summarizeTools, type ToolItem } from "./summary";

const dynamic = (toolName: string, input: unknown) =>
  ({ type: "dynamic_tool", toolName, input }) as unknown as ToolItem;
const command = (input: string, output = "") =>
  ({ type: "command_execution", input, output }) as unknown as ToolItem;
const edit = (fileName: string, extra = {}) =>
  ({ type: "file_change", fileName, ...extra }) as unknown as ToolItem;

describe("summarizeTools", () => {
  it("writes one past-tense clause per kind, in order of first appearance", () => {
    const items = [
      dynamic("Read", { file_path: "a.ts" }),
      dynamic("Read", { file_path: "b.ts" }),
      dynamic("Grep", { pattern: "scrollTop" }),
      dynamic("Read", { file_path: "c.ts" }),
      command("vp test"),
    ];
    expect(summarizeTools(items)).toBe("Leu 3 arquivos, buscou 'scrollTop', rodou 1 comando");
  });

  it("counts distinct edited files and falls back to a generic clause", () => {
    const items = [edit("a.ts"), edit("a.ts"), edit("b.ts"), dynamic("Mystery", {})];
    expect(summarizeTools(items)).toBe("Editou 2 arquivos, usou 1 ferramenta");
  });

  it("counts several searches instead of naming one", () => {
    const items = [dynamic("Grep", { pattern: "a" }), dynamic("Glob", { pattern: "*.ts" })];
    expect(summarizeTools(items)).toBe("Fez 2 buscas");
  });
});

describe("lineDelta", () => {
  it("is null unless the edit carries both counts", () => {
    expect(lineDelta(edit("a.ts"))).toBeNull();
    expect(lineDelta(edit("a.ts", { additions: 2 }))).toBeNull();
    expect(lineDelta(edit("a.ts", { additions: 2, deletions: 1 }))).toEqual({
      additions: 2,
      deletions: 1,
    });
  });
});

describe("errorLine", () => {
  it("takes the last non-empty output line", () => {
    expect(errorLine(command("x", "ok\nerro: falhou\n\n"))).toBe("erro: falhou");
    expect(errorLine(command("x"))).toBeNull();
  });
});
