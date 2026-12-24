import { Dialog } from "@base-ui/react/dialog";
import { Popover } from "@base-ui/react/popover";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ChevronRight, CircleHelp } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { DiffLines } from "~/components/DiffView";
import { DiffStat } from "~/components/parts";
import { Button } from "~/components/ui/button";
import {
  adjustMessage,
  hunkKey,
  hunkPatch,
  hunkRange,
  parsePatch,
  type Hunk,
  type PatchFile,
} from "~/lib/hunks";
import { useShortcuts } from "~/lib/keys";
import { cn } from "~/lib/utils";
import type { ThreadRef } from "~/state/commands";
import { sendMessage } from "~/state/commands";
import { applyHunkAndRefresh } from "~/state/hunkApply";
import { readMarks, writeMarks, type HunkMark } from "~/state/review";

export interface ReviewFile {
  readonly path: string;
  readonly add: number;
  readonly del: number;
}

/** Files with more changed lines than this stay collapsed until opened. */
const COLLAPSE_OVER = 400;

const DEFAULT_INSTRUCTION = "Por favor, ajuste este trecho: ";

const NAVIGATION = [
  { key: "j", label: "Próximo trecho" },
  { key: "k", label: "Trecho anterior" },
] as const;

const CHECKLIST_SHORTCUTS = [
  ...NAVIGATION,
  { key: "y", label: "Revisado" },
  { key: "n", label: "Precisa de ajuste" },
  { key: "u", label: "Desfazer marca" },
] as const;

const GIT_SHORTCUTS = [
  ...NAVIGATION,
  { key: "y", label: "Fazer stage do trecho" },
  { key: "n", label: "Precisa de ajuste" },
  { key: "Shift+R", label: "Reverter o trecho" },
  { key: "u", label: "Desfazer marca" },
] as const;

const trechos = new Intl.PluralRules("pt-BR");
/** "trecho" for exactly one, "trechos" otherwise (pt-BR counts 0 as singular, which reads wrong here). */
const trecho = (n: number) => (n !== 0 && trechos.select(n) === "one" ? "trecho" : "trechos");

const kbd =
  "rounded border border-line-strong px-1 font-mono text-[11px] leading-4 text-fg-2 select-none";

interface Entry {
  readonly id: string;
  readonly path: string;
  readonly file: PatchFile;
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
    <div className="flex flex-col gap-2 border-t border-line p-3">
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
  /** The focus ring waits for the first J, K or click, so the first hunk does not look picked. */
  ringed: boolean;
  /** A stage or revert is running. */
  applying: boolean;
  /** Y stages and N reverts this hunk in the checkout; otherwise they only mark it. */
  git: boolean;
  target: ThreadRef | null;
  cardRef: (node: HTMLElement | null) => void;
  onFocus: () => void;
  onMark: (mark: HunkMark | null) => void;
  onStage: () => void;
  onRevert: () => void;
}) {
  const { entry, position, total, mark, focused, ringed, applying, git, target } = props;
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
        focused && ringed ? "border-accent ring-1 ring-accent" : "border-line",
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
        {mark === "ok" && (
          <span className="font-semibold text-working">{git ? "Em stage" : "Revisado"}</span>
        )}
        {mark === "fix" && <span className="font-semibold text-amber-ink">Precisa de ajuste</span>}
        {focused && (
          <span className="flex basis-full flex-wrap items-center gap-1.5 shell:ms-auto shell:basis-auto">
            <Button
              variant="outline"
              className="h-6 gap-1.5 px-2 text-xs"
              aria-pressed={mark === "ok"}
              disabled={applying}
              onClick={() => (git ? props.onStage() : props.onMark("ok"))}
            >
              {git ? (applying ? "Fazendo stage…" : "Fazer stage") : "Revisado"}{" "}
              <kbd className={kbd}>Y</kbd>
            </Button>
            <Button
              variant="outline"
              className="h-6 gap-1.5 px-2 text-xs"
              aria-pressed={mark === "fix"}
              onClick={() => props.onMark("fix")}
            >
              Precisa de ajuste <kbd className={kbd}>N</kbd>
            </Button>
            {git && (
              <Button
                variant="outline"
                className="h-6 gap-1.5 px-2 text-xs text-del"
                disabled={applying}
                onClick={props.onRevert}
              >
                Reverter <kbd className={kbd}>⇧R</kbd>
              </Button>
            )}
            {mark && !(git && mark === "ok") && (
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
  /** The checkout the patch is the working tree of. Without it the hunks cannot be staged or reverted. */
  checkout?: { readonly environmentId: EnvironmentId; readonly cwd: string };
}) {
  const { scope, files, patch, error, target, active, checkout } = props;
  const parsed = useMemo(() => (patch === null ? [] : parsePatch(patch)), [patch]);
  const byPath = (path: string): PatchFile | undefined =>
    parsed.find((f) => f.path === path || f.prevPath === path);
  const entries = files.flatMap((file) =>
    (byPath(file.path)?.hunks ?? []).map((hunk): Entry => ({
      id: hunkKey(file.path, hunk),
      path: file.path,
      file: byPath(file.path)!,
      hunk,
    })),
  );

  const [marks, setMarks] = useState(() => readMarks(scope));
  const [focusId, setFocusId] = useState<string | null>(null);
  const [openOverride, setOpenOverride] = useState<Record<string, boolean>>({});
  const nodes = useRef(new Map<string, HTMLElement>());
  const root = useRef<HTMLDivElement>(null);
  const [revertEntry, setRevertEntry] = useState<Entry | null>(null);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);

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

  const apply = async (entry: Entry, mode: "stage" | "revert") => {
    if (!checkout || applying) return;
    setApplying(true);
    setApplyError(null);
    const result = await applyHunkAndRefresh(
      checkout.environmentId,
      checkout.cwd,
      hunkPatch(entry.file, entry.hunk),
      mode,
    );
    setApplying(false);
    setRevertEntry(null);
    if (!result.ok) setApplyError(result.error);
    else if (mode === "stage") setMark(entry.id, "ok");
  };

  useShortcuts(
    (event) => {
      if (!active || event.metaKey || event.ctrlKey || event.altKey) return;
      // Single keys act only from the page body or this review, never from a button elsewhere.
      const at = document.activeElement;
      if (at !== null && at !== document.body && !root.current?.contains(at)) return;
      const key = event.key.toLowerCase();
      if (key === "j") focusAt(index + 1);
      else if (key === "k") focusAt(index - 1);
      else if (key === "y") {
        if (!checkout) mark("ok");
        else if (focused) void apply(focused, "stage");
      } else if (key === "n") mark("fix");
      else if (key === "r" && event.shiftKey) {
        if (checkout && focused) setRevertEntry(focused);
        else return;
      } else if (key === "u") {
        if (!(checkout && focused && marks[focused.id] === "ok")) mark(null);
      } else return;
      event.preventDefault();
    },
    checkout ? GIT_SHORTCUTS : CHECKLIST_SHORTCUTS,
  );

  useEffect(() => {
    if (focusId !== null) nodes.current.get(focusId)?.scrollIntoView({ block: "nearest" });
  }, [focusId]);

  if (error) return <p className="m-0 text-fg-3">{error}</p>;
  if (patch === null) return <p className="m-0 text-fg-3">Carregando…</p>;

  const max = Math.max(1, ...files.map((f) => f.add + f.del));
  return (
    <div ref={root} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <p role="status" className="m-0 flex items-baseline gap-1 font-semibold tabular-nums">
          {reviewed} de {entries.length} {trecho(entries.length)}{" "}
          {entries.length === 1 ? "revisado" : "revisados"}
          {toFix > 0 && (
            <span className="font-normal text-amber-ink">
              {" "}
              · {toFix} {toFix === 1 ? "precisa" : "precisam"} de ajuste
            </span>
          )}
        </p>
        <Popover.Root>
          <Popover.Trigger
            aria-label="Como funciona"
            className="grid size-6 cursor-default place-items-center rounded-md text-fg-3 outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring active:bg-selected [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover [@media(hover:hover)_and_(pointer:fine)]:hover:text-fg"
          >
            <CircleHelp className="size-3.5" aria-hidden />
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner sideOffset={6} collisionPadding={8}>
              <Popover.Popup className="z-50 max-w-80 rounded-md bg-popover px-2.5 py-1.5 text-xs shadow-[var(--shadow-pop)] ring-1 ring-line-strong">
                {checkout
                  ? "Fazer stage grava o trecho no índice do git. Reverter apaga a edição do arquivo."
                  : "Lista de conferência só neste app: não faz stage nem reverte nada."}
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
        <p className="kbd-hint m-0 ms-auto flex items-center gap-1.5 whitespace-nowrap text-fg-3">
          <kbd className={kbd}>J</kbd>
          <kbd className={kbd}>K</kbd> navegar <kbd className={kbd}>Y</kbd>{" "}
          {checkout ? "stage" : "revisado"} <kbd className={kbd}>N</kbd> ajuste{" "}
          {checkout && (
            <>
              <kbd className={kbd}>⇧R</kbd> reverter{" "}
            </>
          )}
          <kbd className={kbd}>U</kbd> desfazer marca
        </p>
      </div>
      {applyError && (
        <p role="alert" className="m-0 text-del">
          {applyError}
        </p>
      )}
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
                className="-mx-2 flex w-[calc(100%+1rem)] cursor-default items-center gap-3 rounded-md px-2 py-2.5 text-start [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover active:bg-selected"
              >
                <ChevronRight
                  className={cn("size-3.5 shrink-0 text-fg-3", open && "rotate-90")}
                  aria-hidden
                />
                <span className="flex-1 font-mono text-xs">{file.path}</span>
                <DiffStat add={file.add} del={file.del} max={max} />
              </button>
              {open && (
                <div className="flex flex-col gap-3 pb-3">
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
                      ringed={focusId !== null}
                      applying={applying}
                      git={checkout !== undefined}
                      target={target}
                      cardRef={(node) => {
                        if (node) nodes.current.set(entry.id, node);
                        else nodes.current.delete(entry.id);
                      }}
                      onStage={() => void apply(entry, "stage")}
                      onRevert={() => {
                        setFocusId(entry.id);
                        setRevertEntry(entry);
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
                  {fileEntries.length} {trecho(fileEntries.length)} · {file.add + file.del} linhas
                  alteradas. Abra para revisar.
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <Dialog.Root
        open={revertEntry !== null}
        onOpenChange={(next) => !next && setRevertEntry(null)}
      >
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-40" />
          <Dialog.Popup className="fixed top-1/3 left-1/2 z-50 flex w-[26rem] max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-col gap-3 rounded-lg bg-popover p-4 shadow-[var(--shadow-pop)] ring-1 ring-line-strong">
            <Dialog.Title className="text-sm font-semibold">Reverter este trecho?</Dialog.Title>
            <Dialog.Description className="m-0 text-fg-2">
              {revertEntry?.file.status === "added" ? (
                <>
                  O arquivo novo <span className="font-mono">{revertEntry.path}</span> será apagado:
                  não há como recuperá-lo depois.
                </>
              ) : (
                <>
                  A edição em <span className="font-mono">{revertEntry?.path}</span> será desfeita
                  no arquivo e perdida: não há como recuperá-la depois.
                </>
              )}
            </Dialog.Description>
            <div className="flex justify-end gap-2">
              <Button className="h-8 px-3" onClick={() => setRevertEntry(null)}>
                Cancelar
              </Button>
              <Button
                variant="destructive"
                className="h-8 px-3"
                disabled={applying}
                onClick={() => revertEntry && void apply(revertEntry, "revert")}
              >
                Reverter trecho
              </Button>
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
