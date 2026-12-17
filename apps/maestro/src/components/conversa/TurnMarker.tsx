import { AlertDialog } from "@base-ui/react/alert-dialog";
import { secondTick } from "@t3tools/client-runtime/clock";
import * as DateTime from "effect/DateTime";
import { LoaderCircle, MessageCircleQuestion, Undo2 } from "lucide-react";
import { useRef, useState, useSyncExternalStore } from "react";

import { formatDuration } from "~/lib/format";
import { cn } from "~/lib/utils";
import { rollbackToCheckpoint, type ThreadRef } from "~/state/commands";
import { draftKey, useSetComposerDraft } from "~/state/composerDraft";

const hhmm = (ms: number) =>
  DateTime.formatLocal(DateTime.makeUnsafe(ms), {
    locale: "pt-BR",
    hour: "2-digit",
    minute: "2-digit",
  });

/** The elapsed text is the only thing that ticks; the list around it does not re-render. */
function Elapsed({ since }: { since: number }) {
  const now = useSyncExternalStore(secondTick.subscribe, secondTick.getSnapshot);
  return <span className="tabular-nums">{formatDuration(Math.max(0, now - since))}</span>;
}

/** Marks the active run at the end of the list; a static glyph, no animation. */
export function LiveMarker({ since }: { since: number }) {
  return (
    <p role="status" className="m-0 flex items-center gap-1.5 text-xs text-running">
      <LoaderCircle className="size-3.5 shrink-0" aria-hidden />
      <span className="font-medium">Trabalhando…</span>
      <span className="text-fg-3">
        desde {hhmm(since)} · <Elapsed since={since} />
      </span>
    </p>
  );
}

const actionClass =
  "inline-flex cursor-default items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-fg-3 outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring active:opacity-70 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover [@media(hover:hover)_and_(pointer:fine)]:hover:text-fg";

function RollbackDialog({
  threadRef,
  checkpoint,
}: {
  threadRef: ThreadRef;
  checkpoint: { checkpointId: string; scopeId: string };
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const confirm = async () => {
    setBusy(true);
    const result = await rollbackToCheckpoint(threadRef, checkpoint);
    setBusy(false);
    if (result.ok) setOpen(false);
    else setError(result.error);
  };
  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setError(null);
      }}
    >
      <AlertDialog.Trigger className={actionClass}>
        <Undo2 className="size-3" aria-hidden />
        Desfazer até aqui
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-50 bg-black/40" />
        <AlertDialog.Popup
          initialFocus={cancel}
          className="fixed inset-bs-1/3 inset-s-1/2 z-50 w-[24rem] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-lg bg-popover p-4 shadow-[var(--shadow-pop)] ring-1 ring-line-strong"
        >
          <AlertDialog.Title className="m-0 text-sm font-semibold">
            Desfazer até aqui?
          </AlertDialog.Title>
          <AlertDialog.Description className="mt-1 mb-3 text-[13px] text-fg-2">
            A conversa volta a este ponto e os arquivos no disco são reescritos como estavam nele. O
            que o agente fez depois será perdido.
          </AlertDialog.Description>
          {error && (
            <p role="alert" className="m-0 mb-3 text-[13px] text-del">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <AlertDialog.Close
              ref={cancel}
              className="h-7 cursor-default rounded-md px-2.5 text-[13px] font-medium text-fg ring-1 ring-line-strong outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring active:opacity-70"
            >
              Cancelar
            </AlertDialog.Close>
            <button
              type="button"
              disabled={busy}
              onClick={confirm}
              className={cn(
                "h-7 cursor-default rounded-md bg-del px-2.5 text-[13px] font-medium text-on-accent outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring active:opacity-70 disabled:opacity-50",
              )}
            >
              Desfazer
            </button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

/** What the user can do with a finished turn. `rewind` is null when no checkpoint can restore it. */
export function StepActions({
  threadRef,
  summary,
  rewind,
}: {
  threadRef: ThreadRef;
  summary: string;
  rewind: { checkpointId: string; scopeId: string } | null;
}) {
  const setDraft = useSetComposerDraft(draftKey(threadRef));
  const ask = () => {
    const question = `Sobre este passo (${summary}): por que você fez isso?`;
    setDraft((draft) => ({ ...draft, text: draft.text ? `${draft.text}\n${question}` : question }));
  };
  return (
    <div className="-mt-1 flex items-center gap-1">
      <button type="button" onClick={ask} className={actionClass}>
        <MessageCircleQuestion className="size-3" aria-hidden />
        Perguntar por quê
      </button>
      {rewind && <RollbackDialog threadRef={threadRef} checkpoint={rewind} />}
    </div>
  );
}
