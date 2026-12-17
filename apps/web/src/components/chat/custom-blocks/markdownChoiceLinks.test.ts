import { describe, expect, it } from "vite-plus/test";
import { analyzeMarkdownChoices } from "./markdownChoiceLinks";

describe("Markdown choices", () => {
  it("finds reference links, ignores code and fails closed on mixed group modes", () => {
    expect(
      analyzeMarkdownChoices(
        "[A](choice:g/a) [B][b]\n\n[b]: choices:g/b\n\n`[C](choices:s/a)`\n\n```md\n[D](choices:s/a)\n```\n\n[S](choice:s/b)",
      ).groups,
    ).toEqual(
      new Map([
        ["g", "conflict"],
        ["s", "single"],
      ]),
    );
  });
});
