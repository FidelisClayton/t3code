import type { ProviderApprovalOption } from "@t3tools/contracts";
import { ShieldQuestion, TriangleAlert } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import type { CommandResult } from "~/state/commands";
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

export function ApprovalCard({
  approval,
  onRespond,
}: {
  approval: ThreadPendingApproval;
  onRespond: (decision: Decision) => Promise<CommandResult>;
}) {
  const [responding, setResponding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const options = approval.options ?? FALLBACK_OPTIONS;
  const canRespond = approval.responseCapability === "live";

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

  return (
    <section
      role="region"
      aria-label="Pedido de aprovação"
      className="flex flex-col gap-3 rounded-xl px-4 py-3.5 ring-1 ring-amber/40"
    >
      <p className="m-0 flex items-center gap-2 text-xs font-medium text-amber-ink">
        <ShieldQuestion className="size-4" aria-hidden />O agente pede sua aprovação
      </p>
      {approval.detail && (
        <pre className="m-0 max-h-48 overflow-auto rounded-md bg-hover px-3 py-2 font-mono text-xs break-words whitespace-pre-wrap">
          {approval.detail}
        </pre>
      )}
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
        {options.map((option) => (
          <li key={option.decision} className="flex flex-col gap-1">
            <Button
              variant={option.decision === "accept" ? "primary" : "outline"}
              className="h-9 justify-start px-3"
              disabled={responding || !canRespond}
              onClick={() => void respond(option.decision)}
            >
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
      {error && (
        <p role="alert" className="m-0 text-xs text-del">
          {error}
        </p>
      )}
    </section>
  );
}
