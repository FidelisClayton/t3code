import { useState } from "react";

import { Button } from "~/components/ui/button";
import { useShortcuts } from "~/lib/keys";
import type { ThreadRef } from "~/state/commands";
import { draftKey, useSetComposerDraft, withDraftedReply } from "~/state/composerDraft";
import { generateReplyDraft } from "~/state/fork";

const SHORTCUT = [{ key: "r", label: "Rascunhar resposta" }];

/** Asks the server for a reply to the pending request and puts it in the composer; never sends. */
export function ReplyDraftButton({ threadRef }: { threadRef: ThreadRef }) {
  const setDraft = useSetComposerDraft(draftKey(threadRef));
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function draft() {
    if (running) return;
    setRunning(true);
    setError(null);
    const result = await generateReplyDraft(threadRef.environmentId, {
      threadId: threadRef.threadId,
    });
    setRunning(false);
    if (result.ok) setDraft(withDraftedReply(result.value.text));
    else setError(result.error);
  }

  useShortcuts((event) => {
    if (event.key !== "r" || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    void draft();
  }, SHORTCUT);

  return (
    <div className="flex flex-col items-start gap-1">
      <Button
        variant="outline"
        className={running ? "text-running" : undefined}
        aria-busy={running}
        disabled={running}
        onClick={() => void draft()}
      >
        {running && <span className="size-1.5 rounded-full bg-running" aria-hidden />}
        {running ? "Rascunhando…" : "Rascunhar resposta"}
        {!running && <kbd aria-hidden>R</kbd>}
      </Button>
      {error && (
        <p role="alert" className="m-0 text-xs text-del">
          {error}
        </p>
      )}
    </div>
  );
}
