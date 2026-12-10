import type { EnvironmentId, ProjectId, RuntimeMode } from "@t3tools/contracts";
import { useState } from "react";

import { Composer } from "~/components/Composer";
import { defaultChoice, ProviderPicker, type ProviderChoice } from "~/components/ProviderPicker";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { startOrchestrator, startThread } from "~/state/commands";
import {
  defaultOrchestratorMode,
  offeredRuntimeModes,
  strongModel,
  useProviders,
  type ProviderOption,
} from "~/state/providers";
import type { ThreadRef } from "~/state/thread";

const MODE_LABELS: Record<RuntimeMode, string> = {
  "approval-required": "Pedir aprovação",
  "auto-accept-edits": "Aceitar edições",
  auto: "Automático",
  "full-access": "Acesso total",
};

const orchestratorChoice = (provider: ProviderOption): ProviderChoice => ({
  instanceId: provider.instanceId,
  model: strongModel(provider),
});

export function NewThread(props: {
  environmentId: EnvironmentId;
  projectId: ProjectId;
  projectTitle: string;
  onCreated: (ref: ThreadRef) => void;
  onCancel: () => void;
}) {
  const { environmentId, projectId, projectTitle, onCreated, onCancel } = props;
  const providers = useProviders(environmentId);
  const [picked, setPicked] = useState<ProviderChoice | null>(null);
  const first = providers.find((p) => p.available);
  const [orchestrator, setOrchestrator] = useState(false);
  const [pickedMode, setPickedMode] = useState<RuntimeMode | null>(null);
  const choice =
    picked ?? (first ? (orchestrator ? orchestratorChoice(first) : defaultChoice(first)) : null);
  const current = providers.find((p) => p.instanceId === choice?.instanceId);
  const modes = current ? offeredRuntimeModes(current) : [];
  const mode: RuntimeMode =
    pickedMode !== null && modes.includes(pickedMode)
      ? pickedMode
      : current
        ? defaultOrchestratorMode(current)
        : "auto-accept-edits";

  const chooseKind = (next: boolean) => {
    setOrchestrator(next);
    setPicked(null);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mx-auto w-full max-w-[720px] flex-1 space-y-4 px-4 py-6 shell:px-8">
        <div className="flex items-center justify-between">
          <h1 className="text-base font-semibold text-fg">Nova conversa em {projectTitle}</h1>
          <Button onClick={onCancel}>Cancelar</Button>
        </div>
        <div role="group" aria-label="Tipo" className="flex gap-2">
          {([false, true] as const).map((isOrchestrator) => (
            <button
              key={String(isOrchestrator)}
              type="button"
              aria-pressed={orchestrator === isOrchestrator}
              onClick={() => chooseKind(isOrchestrator)}
              className={cn(
                "h-8 rounded-md px-3 text-[13px] font-medium ring-1 ring-line-strong outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring",
                orchestrator === isOrchestrator
                  ? "bg-accent text-on-accent ring-0"
                  : "text-fg-2 hover:bg-hover",
              )}
            >
              {isOrchestrator ? "Orquestrador" : "Agente"}
            </button>
          ))}
        </div>
        {providers.length === 0 ? (
          <p className="text-fg-3">Carregando…</p>
        ) : (
          <ProviderPicker
            providers={providers}
            value={choice}
            onChange={(next) => {
              const provider = providers.find((p) => p.instanceId === next.instanceId);
              const switched = next.instanceId !== choice?.instanceId;
              setPicked(orchestrator && switched && provider ? orchestratorChoice(provider) : next);
            }}
          />
        )}
        {orchestrator && current ? (
          <div className="space-y-2">
            <select
              aria-label="Modo de execução"
              value={mode}
              onChange={(event) => setPickedMode(event.target.value as RuntimeMode)}
              className="h-8 rounded-md bg-transparent px-2 text-[13px] text-fg-2 ring-1 ring-line-strong outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
            >
              {modes.map((value) => (
                <option key={value} value={value}>
                  {MODE_LABELS[value]}
                </option>
              ))}
            </select>
            {mode === "full-access" ? (
              <p role="alert" className="text-xs text-fg-3">
                Acesso total: o orquestrador e os sub-agentes executam comandos e editam arquivos
                sem pedir aprovação.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
      <Composer
        autoFocus
        placeholder={
          orchestrator
            ? "Descreva o objetivo do orquestrador"
            : "Descreva o que o agente deve fazer"
        }
        blockedReason={providers.length > 0 && !choice ? "Nenhum provedor disponível." : null}
        onSubmit={async (text) => {
          if (!choice) return { ok: false, error: "Escolha um provedor disponível." };
          const target = { environmentId, projectId, ...choice };
          const result = orchestrator
            ? await startOrchestrator({ ...target, runtimeMode: mode, goal: text })
            : await startThread({ ...target, text });
          if (result.ok) onCreated({ environmentId, threadId: result.value.threadId });
          return result;
        }}
      />
    </div>
  );
}
