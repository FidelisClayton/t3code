import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import { useState } from "react";

import { Composer } from "~/components/Composer";
import { EffortPicker } from "~/components/composer/EffortPicker";
import { FolderChip } from "~/components/composer/FolderChip";
import { ModePicker } from "~/components/composer/ModePicker";
import { useProjectRoot } from "~/components/composer/useWorkingFolder";
import { defaultChoice, ProviderPicker, type ProviderChoice } from "~/components/ProviderPicker";
import { Segmented } from "~/components/orquestracao/Segmented";
import { Button } from "~/components/ui/button";
import { startOrchestrator, startThread } from "~/state/commands";
import {
  defaultOrchestratorMode,
  offeredRuntimeModes,
  RUNTIME_MODE_LABELS,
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
      <div className="chat-pad chat-col flex flex-1 flex-col gap-4 py-6">
        <div className="flex items-center justify-between">
          <h1 className="text-base font-semibold text-fg">Nova conversa em {projectTitle}</h1>
          <Button onClick={onCancel}>Cancelar</Button>
        </div>
        <div className="flex flex-col gap-1.5">
          <Segmented
            label="Tipo"
            value={orchestrator ? "orquestrador" : "agente"}
            options={[
              { value: "agente", label: "Agente" },
              { value: "orquestrador", label: "Orquestrador" },
            ]}
            onChange={(next) => chooseKind(next === "orquestrador")}
          />
          <p className="m-0 text-xs text-fg-3">
            {orchestrator
              ? "Um orquestrador divide o objetivo e delega as partes a sub-agentes."
              : "Um agente trabalha sozinho nesta pasta."}
          </p>
          {orchestrator && pickedMode === null && mode !== (modes[0] ?? "approval-required") ? (
            <p className="m-0 text-xs text-fg-3">
              Orquestradores começam em {RUNTIME_MODE_LABELS[mode]}. Troque o modo nos controles
              abaixo.
            </p>
          ) : null}
        </div>
        {providers.length === 0 ? <p className="m-0 text-fg-3">Carregando…</p> : null}
        {mode === "full-access" ? (
          <p role="alert" className="m-0 text-xs text-fg-3">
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
