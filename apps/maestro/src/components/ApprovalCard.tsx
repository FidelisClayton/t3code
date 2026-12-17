import type { ProviderApprovalOption } from "@t3tools/contracts";
import { ShieldQuestion, TriangleAlert } from "lucide-react";
import { useState, type ReactNode } from "react";

import { ReplyDraftButton } from "~/components/ReplyDraftButton";
import { Button } from "~/components/ui/button";
import { useShortcuts } from "~/lib/keys";
import { cn } from "~/lib/utils";
import type { CommandResult, ThreadRef } from "~/state/commands";
import { pushHooksApprovalRows, type ThreadPendingApproval } from "~/state/thread";

type Decision = ProviderApprovalOption["decision"];

// Shown when the server sends no options of its own.
const FALLBACK_OPTIONS: ReadonlyArray<ProviderApprovalOption> = [
  { decision: "decline", label: "Recusar" },
  { decision: "acceptForSession", label: "Aprovar nesta sessão" },
  { decision: "accept", label: "Aprovar" },
];

const FULL_ACCESS_TEXT = {
  ask_rule:
    "O acesso total dispensa aprovações, mas uma regra “perguntar” nas configurações do agente cobre esta ação. Ajuste ou remova a regra para parar de receber este pedido.",
  provider_check:
    "O acesso total dispensa aprovações, mas o agente ainda para em algumas verificações de segurança próprias. Confira o pedido e aprove se for o que você espera.",
} as const;

const INTERACTIVE = 'button,a,[role^="menuitem"],input,textarea';
const PAGE_SHORTCUTS = [
  { key: "1-9", label: "Escolher opção" },
  { key: "Enter", label: "Enviar" },
];
const DOCK_SHORTCUTS = [{ key: "1-9", label: "Escolher opção" }];

export function ApprovalCard({
  approval,
  onRespond,
  variant = "inline",
  agents,
  threadRef,
}: {
  approval: ThreadPendingApproval;
  onRespond: (decision: Decision) => Promise<CommandResult>;
  /**
   * `page` (the Caixa) picks with digits and confirms with Enter; `inline` answers on click; `dock`
   * answers on click or digit, without its own frame or heading, for the decision dock.
   */
  variant?: "inline" | "page" | "dock";
  /** On a group card: the agents the answer reaches, with their results. */
  agents?: ReactNode;
  /** Set where the reply composer for this thread is reachable: adds "Rascunhar resposta". */
  threadRef?: ThreadRef | undefined;
}) {
  const [responding, setResponding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const options = approval.options ?? FALLBACK_OPTIONS;
  const canRespond = approval.responseCapability === "live";
  const page = variant === "page";
  const dock = variant === "dock";
  const [picked, setPicked] = useState<Decision | null>(null);

  async function respond(decision: Decision) {
    setResponding(true);
    setError(null);
    const result = await onRespond(decision);
    // On success the card stays, disabled, until the server removes the request.
    if (!result.ok) {
      setError(result.error);
      setResponding(false);
    }
  }

  const armed = variant !== "inline" && canRespond && !responding;
  useShortcuts(
    (event) => {
      if (
        variant === "inline" ||
        !canRespond ||
        responding ||
        event.repeat ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      )
        return;
      const option = /^[1-9]$/.test(event.key) ? options[Number(event.key) - 1] : undefined;
      if (option && dock) void respond(option.decision);
      else if (option) setPicked(option.decision);
      else if (
        event.key === "Enter" &&
        picked &&
        !(event.target instanceof Element && event.target.closest(INTERACTIVE))
      ) {
        event.preventDefault();
        void respond(picked);
      }
    },
    armed ? (dock ? DOCK_SHORTCUTS : PAGE_SHORTCUTS) : undefined,
  );

  return (
    <section
      role="region"
      aria-label="Pedido de aprovação"
      className={cn("flex flex-col gap-3", !dock && "rounded-xl px-4 py-3.5 ring-1 ring-amber/40")}
    >
      {!dock && (
        <p className="m-0 flex items-center gap-2 text-xs font-medium text-amber-ink">
          <ShieldQuestion className="size-4" aria-hidden />O agente pede sua aprovação
        </p>
      )}
      {approval.detail && (
        <pre className="m-0 max-h-48 overflow-auto rounded-md bg-hover px-3 py-2 font-mono text-xs break-words whitespace-pre-wrap">
          {approval.detail}
        </pre>
      )}
      {agents}
      {approval.reason && <p className="m-0 text-[13px] text-fg-2">{approval.reason}</p>}
      {approval.pushHooks && (
        <dl className="m-0 space-y-0.5 text-xs">
          {pushHooksApprovalRows(approval.pushHooks).map((row) => (
            <div key={`${row.label}:${row.code}`} className="flex gap-2">
              <dt className="w-28 shrink-0 text-fg-3">{row.label}</dt>
              <dd className="m-0 min-w-0 flex-1 font-mono break-words">
                {row.name ? `${row.name}: ` : ""}
                {row.code}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {approval.fullAccessOverride && (
        <p className="m-0 text-xs text-fg-3">{FULL_ACCESS_TEXT[approval.fullAccessOverride]}</p>
      )}
      {!canRespond && (
        <p className="m-0 text-xs text-fg-3">
          Este pedido não pode mais ser respondido; o agente já seguiu em frente.
        </p>
      )}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {options.map((option, index) => (
          <li key={option.decision} className="flex flex-col gap-1">
            <Button
              variant={option.decision === (page ? picked : "accept") ? "primary" : "outline"}
              className={cn("h-9 justify-start px-3", variant !== "inline" && "gap-3")}
              aria-label={dock ? option.label : undefined}
              aria-pressed={page ? picked === option.decision : undefined}
              disabled={responding || !canRespond}
              onClick={() => (page ? setPicked(option.decision) : void respond(option.decision))}
            >
              {variant !== "inline" && <kbd aria-hidden={dock ? true : undefined}>{index + 1}</kbd>}
              {option.label}
            </Button>
            {option.warning && (
              <p className="m-0 flex items-start gap-1.5 text-xs text-amber-ink">
                <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
                {option.warning}
              </p>
            )}
          </li>
        ))}
      </ul>
      {threadRef && canRespond && <ReplyDraftButton threadRef={threadRef} />}
      {page && (
        <Button
          variant="primary"
          className="h-8 gap-2 self-start px-3"
          disabled={!picked || responding || !canRespond}
          onClick={() => picked && void respond(picked)}
        >
          {picked ? "Confirmar" : "Escolha uma opção"}
          {picked && <kbd>Enter</kbd>}
        </Button>
      )}
      {error && (
        <p role="alert" className="m-0 text-xs text-del">
          {error}
        </p>
      )}
    </section>
  );
}
