import type { EnvironmentId, ProjectId, RuntimeMode } from "@t3tools/contracts";
import { useState } from "react";

import { Composer } from "~/components/Composer";
import { EffortPicker } from "~/components/composer/EffortPicker";
import { FolderChip } from "~/components/composer/FolderChip";
import { ModePicker } from "~/components/composer/ModePicker";
import { useProjectRoot } from "~/components/composer/useWorkingFolder";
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
  const [effortPick, setEffortPick] = useState<{ model: string; id: string } | null>(null);
  const [pickedMode, setPickedMode] = useState<RuntimeMode | null>(null);
  const choice =
    picked ?? (first ? (orchestrator ? orchestratorChoice(first) : defaultChoice(first)) : null);
  const current = providers.find((p) => p.instanceId === choice?.instanceId);
  const root = useProjectRoot(environmentId, projectId);
  const model = current?.models.find((entry) => entry.slug === choice?.model);
  // A pick holds only for the model it was made on, so changing model resets it.
  const effortId =
    effortPick && effortPick.model === choice?.model
      ? effortPick.id
      : (model?.effort?.defaultId ?? null);
  const modes = current ? offeredRuntimeModes(current) : [];
  const mode: RuntimeMode =
    pickedMode !== null && modes.includes(pickedMode)
      ? pickedMode
      : !current
        ? "auto-accept-edits"
        : orchestrator
          ? defaultOrchestratorMode(current)
          : (modes[0] ?? "approval-required");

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
        {providers.length === 0 ? <p className="text-fg-3">Carregando…</p> : null}
        {mode === "full-access" ? (
          <p role="alert" className="text-xs text-fg-3">
            {orchestrator
              ? "Acesso total: o orquestrador e os sub-agentes executam comandos e editam arquivos sem pedir aprovação."
              : "Acesso total: o agente executa comandos e edita arquivos sem pedir aprovação."}
          </p>
        ) : null}
      </div>
      <Composer
        autoFocus
        controls={
          providers.length === 0 ? null : (
            <>
              <ModePicker modes={modes} value={mode} onChange={setPickedMode} />
              <ProviderPicker providers={providers} value={choice} onChange={setPicked} />
              <EffortPicker
                effort={model?.effort}
                value={effortId}
                onChange={(id) => choice && setEffortPick({ model: choice.model, id })}
              />
              <FolderChip root={root} />
            </>
          )
        }
        placeholder={
          orchestrator
            ? "Descreva o objetivo do orquestrador"
            : "Descreva o que o agente deve fazer"
        }
        blockedReason={providers.length > 0 && !choice ? "Nenhum provedor disponível." : null}
        onSubmit={async (text) => {
          if (!choice) return { ok: false, error: "Escolha um provedor disponível." };
          const target = {
            environmentId,
            projectId,
            ...choice,
            // Only an explicit pick is sent; otherwise the server applies its own default.
            ...(model?.effort && effortPick?.model === choice.model
              ? { options: [{ id: model.effort.optionId, value: effortPick.id }] }
              : {}),
          };
          const result = orchestrator
            ? await startOrchestrator({ ...target, runtimeMode: mode, goal: text })
            : await startThread({ ...target, text, runtimeMode: mode });
          if (result.ok) onCreated({ environmentId, threadId: result.value.threadId });
          return result;
        }}
      />
    </div>
  );
}
