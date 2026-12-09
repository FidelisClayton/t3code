import type { EnvironmentId, ProjectId } from "@t3tools/contracts";
import { useState } from "react";

import { Composer } from "~/components/Composer";
import { defaultChoice, ProviderPicker, type ProviderChoice } from "~/components/ProviderPicker";
import { Button } from "~/components/ui/button";
import { startThread } from "~/state/commands";
import { useProviders } from "~/state/providers";
import type { ThreadRef } from "~/state/thread";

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
  const choice = picked ?? (first ? defaultChoice(first) : null);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mx-auto w-full max-w-[720px] flex-1 space-y-4 px-4 py-6 shell:px-8">
        <div className="flex items-center justify-between">
          <h1 className="text-base font-semibold text-fg">Nova conversa em {projectTitle}</h1>
          <Button onClick={onCancel}>Cancelar</Button>
        </div>
        {providers.length === 0 ? (
          <p className="text-fg-3">Carregando…</p>
        ) : (
          <ProviderPicker providers={providers} value={choice} onChange={setPicked} />
        )}
      </div>
      <Composer
        autoFocus
        placeholder="Descreva o que o agente deve fazer"
        blockedReason={providers.length > 0 && !choice ? "Nenhum provedor disponível." : null}
        onSubmit={async (text) => {
          if (!choice) return { ok: false, error: "Escolha um provedor disponível." };
          const result = await startThread({
            environmentId,
            projectId,
            instanceId: choice.instanceId,
            model: choice.model,
            text,
          });
          if (result.ok) onCreated({ environmentId, threadId: result.value.threadId });
          return result;
        }}
      />
    </div>
  );
}
