import { ChevronRight } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { DiffLines } from "~/components/DiffView";
import { DiffStat } from "~/components/parts";
import { Button } from "~/components/ui/button";
import {
  adjustMessage,
  hunkKey,
  hunkRange,
  parsePatch,
  type Hunk,
  type PatchFile,
} from "~/lib/hunks";
import { useShortcuts } from "~/lib/keys";
import { cn } from "~/lib/utils";
import type { ThreadRef } from "~/state/commands";
import { sendMessage } from "~/state/commands";
import { readMarks, writeMarks, type HunkMark } from "~/state/review";

export interface ReviewFile {
  readonly path: string;
  readonly add: number;
  readonly del: number;
}

/** Files with more changed lines than this stay collapsed until opened. */
const COLLAPSE_OVER = 400;

const DEFAULT_INSTRUCTION = "Por favor, ajuste este trecho: ";

const SHORTCUTS = [
  { key: "j", label: "Próximo trecho" },
  { key: "k", label: "Trecho anterior" },
  { key: "y", label: "Revisado" },
  { key: "n", label: "Precisa de ajuste" },
  { key: "u", label: "Desfazer marca" },
] as const;

const kbd =
  "rounded border border-line-strong px-1 font-mono text-[11px] leading-4 text-fg-2 select-none";

interface Entry {
  readonly id: string;
  readonly path: string;
  readonly hunk: Hunk;
}

function AdjustEditor(props: { path: string; hunk: Hunk; target: ThreadRef | null }) {
  const { path, hunk, target } = props;
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  if (!open) {
    return (
      <div className="flex items-center gap-2 border-t border-line px-3 py-2">
        <Button
          variant="outline"
          className="h-7 px-2.5"
          disabled={target === null}
          onClick={() => {
            setText(adjustMessage(path, hunk, DEFAULT_INSTRUCTION));
            setSent(false);
            setOpen(true);
          }}
        >
          Pedir ajuste
        </Button>
        {sent && (
          <span role="status" className="text-fg-3">
            Enviado ao agente.
          </span>
        )}
      </div>
    );
  }
  const submit = async () => {
    if (!target || text.trim() === "" || sending) return;
    setSending(true);
    setError(null);
    const result = await sendMessage(target, text.trim());
    setSending(false);
    if (result.ok) {
      setOpen(false);
      setSent(true);
    } else setError(result.error);
  };
  return (
    <div className="space-y-2 border-t border-line p-3">
      <label className="block text-xs font-medium text-fg-3">
        Mensagem ao agente (edite antes de enviar)
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={Math.min(14, text.split("\n").length + 1)}
          className="mt-1 block w-full resize-y rounded-md border border-line-strong bg-transparent p-2 font-mono text-xs leading-5 font-normal text-fg focus-visible:outline-2 focus-visible:outline-ring"
        />
      </label>
      {error && (
        <p role="alert" className="m-0 text-del">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button className="h-7 px-2.5" onClick={() => setOpen(false)}>
          Cancelar
        </Button>
        <Button
          variant="primary"
          className="h-7 px-2.5"
          disabled={sending || text.trim() === ""}
          onClick={() => void submit()}
        >
          Enviar ao agente
        </Button>
      </div>
    </div>
  );
}

function HunkCard(props: {
  entry: Entry;
  position: number;
  total: number;
  mark: HunkMark | undefined;
  focused: boolean;
  target: ThreadRef | null;
  cardRef: (node: HTMLElement | null) => void;
  onFocus: () => void;
  onMark: (mark: HunkMark | null) => void;
}) {
  const { entry, position, total, mark, focused, target } = props;
  const { hunk, path } = entry;
  const showLines = mark === undefined || focused;
  return (
    <section
      ref={props.cardRef}
      aria-label={`Trecho ${position} de ${total} em ${path}`}
      aria-current={focused || undefined}
      data-mark={mark}
      onClick={props.onFocus}
      className={cn(
        "scroll-my-8 rounded-lg border [content-visibility:auto] [contain-intrinsic-size:auto_8rem]",
        focused ? "border-accent ring-1 ring-accent" : "border-line",
      )}
    >
      <div
        className={cn(
          "flex flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-1.5 text-xs",
          showLines && "border-b border-line",
          mark === "ok" && "bg-[color-mix(in_oklch,var(--working)_10%,transparent)]",
          mark === "fix" && "bg-amber-wash",
          mark === undefined && "bg-hover",
        )}
      >
        <b className="font-semibold">
          Trecho {position} de {total}
        </b>
        <span className="text-fg-3">{hunkRange(hunk)}</span>
        <span className="tabular-nums">
          <span className="text-working">+{hunk.add}</span>{" "}
          <span className="text-del">−{hunk.del}</span>
        </span>
        {hunk.section && (
          <span className="min-w-0 flex-1 truncate font-mono text-fg-3">{hunk.section}</span>
        )}
        {mark === "ok" && <span className="font-semibold text-working">Revisado</span>}
        {mark === "fix" && <span className="font-semibold text-amber-ink">Precisa de ajuste</span>}
        {focused && (
          <span className="ms-auto flex items-center gap-1.5">
            <Button
              variant="outline"
              className="h-6 gap-1.5 px-2 text-xs"
              aria-pressed={mark === "ok"}
              onClick={() => props.onMark("ok")}
            >
              Revisado <kbd className={kbd}>Y</kbd>
            </Button>
            <Button
              variant="outline"
              className="h-6 gap-1.5 px-2 text-xs"
              aria-pressed={mark === "fix"}
              onClick={() => props.onMark("fix")}
            >
              Precisa de ajuste <kbd className={kbd}>N</kbd>
            </Button>
            {mark && (
              <Button className="h-6 gap-1.5 px-2 text-xs" onClick={() => props.onMark(null)}>
                Desfazer <kbd className={kbd}>U</kbd>
              </Button>
            )}
          </span>
        )}
      </div>
      {showLines && <DiffLines lines={hunk.lines} />}
      {mark === "fix" && <AdjustEditor path={path} hunk={hunk} target={target} />}
    </section>
  );
}

/**
 * Hunk-by-hunk review of one patch. The marks are a client-side checklist: they stage and revert
 * nothing, and live in sessionStorage under `scope`.
 */
export function HunkReview(props: {
  scope: string;
  files: ReadonlyArray<ReviewFile>;
  patch: string | null;
  error: string | null;
  /** The thread that receives "Pedir ajuste". */
  target: ThreadRef | null;
  /** Shortcuts act only on the active review when the tab shows several checkouts. */
  active: boolean;
}) {
  const { scope, files, patch, error, target, active } = props;
  const parsed = useMemo(() => (patch === null ? [] : parsePatch(patch)), [patch]);
  const byPath = (path: string): PatchFile | undefined =>
    parsed.find((f) => f.path === path || f.prevPath === path);
  const entries = files.flatMap((file) =>
    (byPath(file.path)?.hunks ?? []).map((hunk): Entry => ({
      id: hunkKey(file.path, hunk),
      path: file.path,
      hunk,
    })),
  );

  const [marks, setMarks] = useState(() => readMarks(scope));
  const [focusId, setFocusId] = useState<string | null>(null);
  const [openOverride, setOpenOverride] = useState<Record<string, boolean>>({});
  const nodes = useRef(new Map<string, HTMLElement>());

  const index = Math.max(
    0,
    entries.findIndex((e) => e.id === focusId),
  );
  const focused = entries[index];
  const reviewed = entries.filter((e) => marks[e.id] !== undefined).length;
  const toFix = entries.filter((e) => marks[e.id] === "fix").length;

  const focusAt = (next: number) => {
    const entry = entries[Math.min(entries.length - 1, Math.max(0, next))];
    if (!entry) return;
    setFocusId(entry.id);
    setOpenOverride((current) => ({ ...current, [entry.path]: true }));
  };
  const setMark = (id: string, value: HunkMark | null) => {
    const next = { ...marks };
    if (value === null) delete next[id];
    else next[id] = value;
    setMarks(next);
    writeMarks(scope, next);
  };
  const mark = (value: HunkMark | null) => focused && setMark(focused.id, value);

  useShortcuts((event) => {
    if (!active || event.metaKey || event.ctrlKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === "j") focusAt(index + 1);
    else if (key === "k") focusAt(index - 1);
    else if (key === "y") mark("ok");
    else if (key === "n") mark("fix");
    else if (key === "u") mark(null);
    else return;
    event.preventDefault();
  }, SHORTCUTS);

  useEffect(() => {
    if (focusId !== null) nodes.current.get(focusId)?.scrollIntoView({ block: "nearest" });
  }, [focusId]);

  if (error) return <p className="m-0 text-fg-3">{error}</p>;
  if (patch === null) return <p className="m-0 text-fg-3">Carregando…</p>;

  const max = Math.max(1, ...files.map((f) => f.add + f.del));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <p role="status" className="m-0 font-semibold tabular-nums">
          {reviewed} de {entries.length} trechos revisados
          {toFix > 0 && (
            <span className="font-normal text-amber-ink"> · {toFix} precisam de ajuste</span>
          )}
        </p>
        <p className="m-0 text-fg-3">
          Lista de conferência só neste app: não faz stage nem reverte nada.
        </p>
        <p className="m-0 flex items-center gap-1.5 text-fg-3">
          <kbd className={kbd}>J</kbd>
          <kbd className={kbd}>K</kbd> navegar <kbd className={kbd}>Y</kbd> revisado{" "}
          <kbd className={kbd}>N</kbd> ajuste <kbd className={kbd}>U</kbd> desfazer
        </p>
      </div>
      <ul className="m-0 list-none divide-y divide-line border-y border-line p-0">
        {files.map((file) => {
          const source = byPath(file.path);
          const open = openOverride[file.path] ?? file.add + file.del <= COLLAPSE_OVER;
          const fileEntries = entries.filter((e) => e.path === file.path);
          return (
            <li key={file.path}>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenOverride((c) => ({ ...c, [file.path]: !open }))}
                className="flex w-full cursor-default items-center gap-3 py-2.5 text-left [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover active:bg-selected"
              >
                <ChevronRight
                  className={cn("size-3.5 shrink-0 text-fg-3", open && "rotate-90")}
                  aria-hidden
                />
                <span className="flex-1 font-mono text-xs">{file.path}</span>
                <DiffStat add={file.add} del={file.del} max={max} />
              </button>
              {open && (
                <div className="space-y-3 pb-3">
                  {source?.prevPath && (
                    <p className="m-0 text-fg-3">Renomeado de {source.prevPath}</p>
                  )}
                  {fileEntries.length === 0 && (
                    <p className="m-0 px-3 text-fg-3">
                      {source?.binary
                        ? "Arquivo binário: não há diff de texto."
                        : "Sem diff de texto para este arquivo."}
                    </p>
                  )}
                  {fileEntries.map((entry) => (
                    <HunkCard
                      key={entry.id}
                      entry={entry}
                      position={entries.indexOf(entry) + 1}
                      total={entries.length}
                      mark={marks[entry.id]}
                      focused={focused?.id === entry.id}
                      target={target}
                      cardRef={(node) => {
                        if (node) nodes.current.set(entry.id, node);
                        else nodes.current.delete(entry.id);
                      }}
                      onFocus={() => setFocusId(entry.id)}
                      onMark={(value) => {
                        setFocusId(entry.id);
                        setMark(entry.id, value);
                      }}
                    />
                  ))}
                </div>
              )}
              {!open && fileEntries.length > 0 && file.add + file.del > COLLAPSE_OVER && (
                <p className="m-0 pb-2 ps-6 text-fg-3">
                  {fileEntries.length} trechos · {file.add + file.del} linhas alteradas. Abra para
                  revisar.
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
