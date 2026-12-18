import { highlight } from "sugar-high";

import { cn } from "~/lib/utils";

type Kind = "add" | "del" | "ctx";

const TINT = {
  add: "bg-[color-mix(in_oklch,var(--working)_13%,transparent)]",
  del: "bg-[color-mix(in_oklch,var(--del)_13%,transparent)]",
  ctx: "",
} as const;
const SIGN = { add: "+", del: "−", ctx: "" } as const;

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
      {lines.map((line) => {
        // fg-3 numbers fall under 4.5:1 on the add and delete tints.
        const gutter = line.kind === "ctx" ? "text-fg-3" : "text-fg-2";
        return (
          <div key={`${line.old}:${line.now}`}>
            <div data-kind={line.kind} className={cn("flex min-w-max", TINT[line.kind])}>
              <span aria-hidden className={cn("w-9 shrink-0 pe-2 text-end select-none", gutter)}>
                {line.old}
              </span>
              <span aria-hidden className={cn("w-9 shrink-0 pe-2 text-end select-none", gutter)}>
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
                  <span className="sr-only">
                    {line.kind === "add" ? "adicionada " : "removida "}
                  </span>
                )}
                <span aria-hidden>{SIGN[line.kind]}</span>
              </span>
              <span
                className="pe-4 whitespace-pre"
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
        );
      })}
    </div>
  );
}
