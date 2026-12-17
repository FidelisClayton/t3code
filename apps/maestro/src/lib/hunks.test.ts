import { describe, expect, it } from "vite-plus/test";

import { adjustMessage, hunkKey, hunkPatch, hunkRange, hunkText, parsePatch } from "./hunks";

const PATCH = [
  "diff --git a/src/a.ts b/src/a.ts",
  "index 111..222 100644",
  "--- a/src/a.ts",
  "+++ b/src/a.ts",
  "@@ -1,4 +1,4 @@ function a()",
  " keep",
  "-old line",
  "+new line",
  " end",
  " tail",
  "@@ -20,2 +20,3 @@",
  " x",
  "+--- looks like a header",
  " y",
  "diff --git a/old/name.ts b/new/name.ts",
  "similarity index 90%",
  "rename from old/name.ts",
  "rename to new/name.ts",
  "index 333..444 100644",
  "--- a/old/name.ts",
  "+++ b/new/name.ts",
  "@@ -1 +1 @@",
  "-a",
  "\\ No newline at end of file",
  "+b",
  "\\ No newline at end of file",
  "diff --git a/img.png b/img.png",
  "new file mode 100644",
  "index 000..555",
  "Binary files /dev/null and b/img.png differ",
  "diff --git a/gone.txt b/gone.txt",
  "deleted file mode 100644",
  "index 666..000",
  "--- a/gone.txt",
  "+++ /dev/null",
  "@@ -1,2 +0,0 @@",
  "-one",
  "-two",
  "",
].join("\n");

describe("parsePatch", () => {
  const files = parsePatch(PATCH);

  it("splits files and keeps their order", () => {
    expect(files.map((f) => [f.path, f.status])).toEqual([
      ["src/a.ts", "modified"],
      ["new/name.ts", "renamed"],
      ["img.png", "added"],
      ["gone.txt", "deleted"],
    ]);
    expect(files[1]?.prevPath).toBe("old/name.ts");
  });

  it("reads hunk headers, counts and line numbers", () => {
    const [first, second] = files[0]!.hunks;
    expect(first).toMatchObject({
      oldStart: 1,
      oldCount: 4,
      newStart: 1,
      newCount: 4,
      add: 1,
      del: 1,
    });
    expect(first?.section).toBe("function a()");
    expect(first?.lines.map((l) => [l.kind, l.old, l.now])).toEqual([
      ["ctx", 1, 1],
      ["del", 2, null],
      ["add", null, 2],
      ["ctx", 3, 3],
      ["ctx", 4, 4],
    ]);
    expect(second?.header).toBe("@@ -20,2 +20,3 @@");
    expect(files[0]).toMatchObject({ add: 2, del: 1 });
  });

  it("treats an added line that starts with dashes as content", () => {
    expect(files[0]?.hunks[1]?.lines[1]).toMatchObject({
      kind: "add",
      text: "--- looks like a header",
    });
  });

  it("flags lines before a no-newline marker and defaults counts to 1", () => {
    const [hunk] = files[1]!.hunks;
    expect(hunk).toMatchObject({ oldCount: 1, newCount: 1 });
    expect(hunk?.lines.map((l) => l.noNewline)).toEqual([true, true]);
  });

  it("marks binary files without hunks", () => {
    expect(files[2]).toMatchObject({ binary: true, hunks: [], add: 0, del: 0 });
  });

  it("reads a deleted file", () => {
    expect(files[3]).toMatchObject({ path: "gone.txt", del: 2, add: 0 });
  });

  it("parses a plain patch without diff --git lines", () => {
    const plain = [
      "--- a/x.ts",
      "+++ b/x.ts",
      "@@ -1 +1 @@",
      "-a",
      "+b",
      "--- a/y.ts",
      "+++ b/y.ts",
      "@@ -1 +1 @@",
      "-c",
      "+d",
    ].join("\n");
    expect(parsePatch(plain).map((f) => [f.path, f.add, f.del])).toEqual([
      ["x.ts", 1, 1],
      ["y.ts", 1, 1],
    ]);
  });

  it("returns nothing for empty text", () => {
    expect(parsePatch("")).toEqual([]);
  });
});

describe("hunk helpers", () => {
  const hunk = parsePatch(PATCH)[0]!.hunks[0]!;

  it("formats the new-side range", () => {
    expect(hunkRange(hunk)).toBe("linhas 1–4");
    expect(hunkRange(parsePatch(PATCH)[1]!.hunks[0]!)).toBe("linha 1");
  });

  it("round-trips a hunk to unified text", () => {
    expect(hunkText(hunk)).toBe(
      "@@ -1,4 +1,4 @@ function a()\n keep\n-old line\n+new line\n end\n tail",
    );
  });

  it("quotes the hunk in a diff block, then the instruction", () => {
    const message = adjustMessage("src/a.ts", hunk, "Ajuste isto.");
    expect(message).toBe(
      "Preciso de ajuste neste trecho de `src/a.ts`:\n\n```diff\n@@ -1,4 +1,4 @@ function a()\n keep\n-old line\n+new line\n end\n tail\n```\n\nAjuste isto.",
    );
  });

  it("rebuilds a valid single-hunk patch from the file header", () => {
    const [first, renamed] = parsePatch(PATCH);
    expect(hunkPatch(first!, first!.hunks[1]!)).toBe(
      "diff --git a/src/a.ts b/src/a.ts\nindex 111..222 100644\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -20,2 +20,3 @@\n x\n+--- looks like a header\n y\n",
    );
    expect(hunkPatch(renamed!, renamed!.hunks[0]!)).toBe(
      "diff --git a/old/name.ts b/new/name.ts\nsimilarity index 90%\nrename from old/name.ts\nrename to new/name.ts\nindex 333..444 100644\n--- a/old/name.ts\n+++ b/new/name.ts\n@@ -1 +1 @@\n-a\n\\ No newline at end of file\n+b\n\\ No newline at end of file\n",
    );
  });

  it("keeps the header of a plain patch without diff --git", () => {
    const plain = "--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n";
    const [file] = parsePatch(plain);
    expect(hunkPatch(file!, file!.hunks[0]!)).toBe(plain);
  });

  it("uses a longer fence when the code contains backticks", () => {
    const tick = { ...hunk, lines: [{ ...hunk.lines[0]!, text: "```" }] };
    expect(adjustMessage("a", tick, "x")).toContain("````diff");
  });

  it("changes the key when the lines change", () => {
    const other = { ...hunk, lines: hunk.lines.slice(1) };
    expect(hunkKey("a", hunk)).not.toBe(hunkKey("a", other));
    expect(hunkKey("a", hunk)).toBe(hunkKey("a", hunk));
  });
});
