export type HunkLineKind = "add" | "del" | "ctx";

export interface HunkLine {
  readonly kind: HunkLineKind;
  readonly old: number | null;
  readonly now: number | null;
  readonly text: string;
  /** Followed by git's "\ No newline at end of file" marker. */
  readonly noNewline: boolean;
}

export interface Hunk {
  /** The `@@ -a,b +c,d @@ section` line as written. */
  readonly header: string;
  readonly oldStart: number;
  readonly oldCount: number;
  readonly newStart: number;
  readonly newCount: number;
  /** The text after the closing `@@` (usually the enclosing function). */
  readonly section: string;
  readonly add: number;
  readonly del: number;
  readonly lines: ReadonlyArray<HunkLine>;
}

export interface PatchFile {
  readonly path: string;
  /** The old path of a rename or copy. */
  readonly prevPath: string | null;
  readonly status: "modified" | "added" | "deleted" | "renamed";
  readonly binary: boolean;
  /** The `diff --git` through `+++` lines, as written: what a single-hunk patch of this file starts with. */
  readonly header: string;
  readonly add: number;
  readonly del: number;
  readonly hunks: ReadonlyArray<Hunk>;
}

const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/;

const stripPrefix = (path: string) => (/^[ab]\//.test(path) ? path.slice(2) : path);
const cleanPath = (raw: string) => {
  const path = raw.replace(/\t.*$/, "").replace(/^"(.*)"$/, "$1");
  return path === "/dev/null" ? null : stripPrefix(path);
};

interface Draft {
  path: string;
  prevPath: string | null;
  status: PatchFile["status"];
  binary: boolean;
  hunks: Hunk[];
  at: number;
  header: string;
}

/** Splits a unified (git) patch into files and hunks. Line numbers follow the hunk headers. */
export function parsePatch(patch: string): PatchFile[] {
  const rows = patch.split("\n").map((row) => row.replace(/\r$/, ""));
  const files: Draft[] = [];
  let file: Draft | null = null;
  const start = (path: string, at: number): Draft => {
    file = { path, prevPath: null, status: "modified", binary: false, hunks: [], at, header: "" };
    files.push(file);
    return file;
  };

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    if (row.startsWith("diff --git ")) {
      // shortcut: paths with " b/" inside are ambiguous here; the ---/+++ and rename lines correct them.
      const paths = /^diff --git (?:"?a\/)?(.+?)"? "?b\/(.+?)"?$/.exec(row);
      start(paths?.[2] ?? row.slice(11), i);
      if (paths && paths[1] !== paths[2]) file!.prevPath = paths[1] ?? null;
      continue;
    }
    const hunk = HUNK.exec(row);
    if (hunk) {
      file ??= start("", i);
      if (file.hunks.length === 0) file.header = rows.slice(file.at, i).join("\n");
      const oldStart = Number(hunk[1]);
      const newStart = Number(hunk[3]);
      const oldCount = hunk[2] === undefined ? 1 : Number(hunk[2]);
      const newCount = hunk[4] === undefined ? 1 : Number(hunk[4]);
      const lines: HunkLine[] = [];
      let old = oldStart;
      let now = newStart;
      let oldLeft = oldCount;
      let newLeft = newCount;
      let add = 0;
      let del = 0;
      while ((oldLeft > 0 || newLeft > 0) && i + 1 < rows.length) {
        const text = rows[i + 1]!;
        const sign = text[0];
        if (sign === "\\") {
          const last = lines.at(-1);
          if (last) lines[lines.length - 1] = { ...last, noNewline: true };
        } else if (sign === "+" && newLeft > 0) {
          lines.push({ kind: "add", old: null, now: now++, text: text.slice(1), noNewline: false });
          newLeft--;
          add++;
        } else if (sign === "-" && oldLeft > 0) {
          lines.push({ kind: "del", old: old++, now: null, text: text.slice(1), noNewline: false });
          oldLeft--;
          del++;
        } else if ((sign === " " || text === "") && oldLeft > 0 && newLeft > 0) {
          lines.push({
            kind: "ctx",
            old: old++,
            now: now++,
            text: text.slice(1),
            noNewline: false,
          });
          oldLeft--;
          newLeft--;
        } else break;
        i++;
      }
      // The marker after the final line is read here, once the counts ran out.
      while (rows[i + 1]?.startsWith("\\")) {
        const last = lines.at(-1);
        if (last) lines[lines.length - 1] = { ...last, noNewline: true };
        i++;
      }
      file.hunks.push({
        header: row.slice(0, row.indexOf("@@", 2) + 2),
        oldStart,
        oldCount,
        newStart,
        newCount,
        section: hunk[5] ?? "",
        add,
        del,
        lines,
      });
      continue;
    }
    if (row.startsWith("--- ") || row.startsWith("+++ ")) {
      const next = rows[i + 1];
      if (row.startsWith("--- ") && next?.startsWith("+++ ") && (!file || file.hunks.length > 0)) {
        start("", i);
      }
      if (!file) continue;
      const path = cleanPath(row.slice(4));
      if (row.startsWith("+++ ")) {
        if (path !== null) file.path = path;
        else file.status = "deleted";
      } else if (path === null) file.status = "added";
      else {
        if (file.path === "") file.path = path;
        else if (path !== file.path) file.prevPath = path;
      }
      continue;
    }
    if (!file) continue;
    if (row.startsWith("rename from ")) file.prevPath = row.slice(12);
    else if (row.startsWith("rename to ")) {
      file.path = row.slice(10);
      file.status = "renamed";
    } else if (row.startsWith("new file mode")) file.status = "added";
    else if (row.startsWith("deleted file mode")) file.status = "deleted";
    else if (row.startsWith("Binary files ") || row.startsWith("GIT binary patch")) {
      file.binary = true;
    }
  }

  return files.map(({ at: _at, ...f }) => ({
    ...f,
    prevPath: f.prevPath === f.path ? null : f.prevPath,
    add: f.hunks.reduce((n, h) => n + h.add, 0),
    del: f.hunks.reduce((n, h) => n + h.del, 0),
  }));
}

/** The new-side line range of a hunk, as shown on its header. */
export function hunkRange(hunk: Hunk): string {
  const last = Math.max(hunk.newStart, hunk.newStart + hunk.newCount - 1);
  return last === hunk.newStart ? `linha ${last}` : `linhas ${hunk.newStart}–${last}`;
}

/** The hunk's header and lines, as they appear in a unified patch. */
export function hunkText(hunk: Hunk): string {
  const body = hunk.lines.flatMap((line) => [
    `${line.kind === "add" ? "+" : line.kind === "del" ? "-" : " "}${line.text}`,
    ...(line.noNewline ? ["\\ No newline at end of file"] : []),
  ]);
  return [hunk.header + (hunk.section ? ` ${hunk.section}` : ""), ...body].join("\n");
}

/** A patch of one hunk with its file's header, which `git apply` takes on stdin. */
export function hunkPatch(file: PatchFile, hunk: Hunk): string {
  return `${file.header}\n${hunkText(hunk)}\n`;
}

/** A follow-up message that quotes the hunk in a diff block, then asks for the change. */
export function adjustMessage(path: string, hunk: Hunk, instruction: string): string {
  const text = hunkText(hunk);
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `Preciso de ajuste neste trecho de \`${path}\`:\n\n${fence}diff\n${text}\n${fence}\n\n${instruction}`;
}

/** A stable id for a hunk: it changes when the hunk's lines change, so a mark never sticks to a different change. */
export function hunkKey(path: string, hunk: Hunk): string {
  let hash = 5381;
  for (const line of hunk.lines) {
    const row = `${line.kind}${line.text}`;
    for (let i = 0; i < row.length; i++) hash = ((hash * 33) ^ row.charCodeAt(i)) >>> 0;
  }
  return `${path}|${hunk.header}|${hash.toString(36)}`;
}
