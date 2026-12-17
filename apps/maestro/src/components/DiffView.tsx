import { parsePatchFiles } from "@pierre/diffs/utils/parsePatchFiles";
import { highlight } from "sugar-high";

import { cn } from "~/lib/utils";

type Kind = "add" | "del" | "ctx";
interface Line {
  readonly kind: Kind;
  readonly old: number | null;
  readonly now: number | null;
  readonly text: string;
}

const TINT = {
  add: "bg-[color-mix(in_oklch,var(--working)_13%,transparent)]",
  del: "bg-[color-mix(in_oklch,var(--del)_13%,transparent)]",
  ctx: "",
} as const;
const SIGN = { add: "+", del: "−", ctx: "" } as const;

const strip = (line: string | undefined) => (line ?? "").replace(/\r?\n$/, "");

/** The files of a unified patch with their added and removed line counts. */
export function diffFiles(patch: string): { path: string; add: number; del: number }[] {
  return parsePatchFiles(patch)
    .flatMap((p) => p.files)
    .map((f) => ({
      path: f.name,
      add: f.hunks.reduce((n, h) => n + h.additionLines, 0),
      del: f.hunks.reduce((n, h) => n + h.deletionLines, 0),
    }));
}

/** The lines of one file in a unified patch, with old and new line numbers; null when the patch has no such file. */
function diffLines(patch: string, path: string): Line[] | null {
  const files = parsePatchFiles(patch).flatMap((p) => p.files);
  const file = files.find((f) => f.name === path || f.prevName === path);
  if (file === undefined) return null;
  const lines: Line[] = [];
  for (const hunk of file.hunks) {
    let old = hunk.deletionStart;
    let now = hunk.additionStart;
    for (const block of hunk.hunkContent) {
      if (block.type === "context") {
        for (let i = 0; i < block.lines; i++) {
          const text = strip(file.additionLines[block.additionLineIndex + i]);
          lines.push({ kind: "ctx", old: old++, now: now++, text });
        }
      } else {
        for (let i = 0; i < block.deletions; i++) {
          const text = strip(file.deletionLines[block.deletionLineIndex + i]);
          lines.push({ kind: "del", old: old++, now: null, text });
        }
        for (let i = 0; i < block.additions; i++) {
          const text = strip(file.additionLines[block.additionLineIndex + i]);
          lines.push({ kind: "add", old: null, now: now++, text });
        }
      }
    }
  }
  return lines;
}

interface DiffRow {
  readonly kind: Kind;
  readonly old: number | null;
  readonly now: number | null;
  readonly text: string;
  readonly noNewline?: boolean;
}

/** Diff lines in the prototype's CodeLines look: two gutters, a sign, tinted added and removed lines. */
export function DiffLines({ lines }: { lines: ReadonlyArray<DiffRow> }) {
  return (
    <div className="overflow-x-auto py-1 font-mono text-xs leading-5">
      {lines.map((line) => (
        <div key={`${line.old}:${line.now}`}>
          <div data-kind={line.kind} className={cn("flex min-w-max", TINT[line.kind])}>
            <span aria-hidden className="w-9 shrink-0 pr-2 text-right text-fg-3 select-none">
              {line.old}
            </span>
            <span aria-hidden className="w-9 shrink-0 pr-2 text-right text-fg-3 select-none">
              {line.now}
            </span>
            <span
              className={cn(
                "w-4 shrink-0 select-none",
                line.kind === "add" && "text-working",
                line.kind === "del" && "text-del",
              )}
            >
              {line.kind !== "ctx" && (
                <span className="sr-only">{line.kind === "add" ? "adicionada " : "removida "}</span>
              )}
              <span aria-hidden>{SIGN[line.kind]}</span>
            </span>
            <span
              className="pr-4 whitespace-pre"
              // highlight() escapes the code it is given.
              dangerouslySetInnerHTML={{ __html: highlight(line.text || " ") }}
            />
          </div>
          {line.noNewline && (
            <div className="ps-[5.5rem] text-fg-3 italic">
              Sem quebra de linha no fim do arquivo
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/** One file's unified diff. */
export function DiffView({ patch, path }: { patch: string; path: string }) {
  const lines = diffLines(patch, path);
  if (lines === null || lines.length === 0) {
    return <p className="m-0 px-3 py-2 text-fg-3">Sem diff de texto para este arquivo.</p>;
  }
  return <DiffLines lines={lines} />;
}
