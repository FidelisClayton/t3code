import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ServerConfig } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";

import { serverEnvironment } from "./atoms";

/** The agents Maestro offers, by the instance ids the server registers them under. */
const OFFERED_INSTANCE_IDS = ["claudeAgent", "codex"] as const;

export interface ProviderModel {
  readonly slug: string;
  readonly name: string;
  readonly isDefault: boolean;
}

export interface ProviderOption {
  readonly instanceId: string;
  readonly name: string;
  /** Installed, enabled and signed in. An unavailable provider stays listed, disabled, with `setupHint`. */
  readonly available: boolean;
  /** What the server says about the provider while it is unavailable; null when available. */
  readonly setupHint: string | null;
  readonly models: ReadonlyArray<ProviderModel>;
}

const FALLBACK_NAMES: Record<string, string> = { claudeAgent: "Claude", codex: "Codex" };

export function providerDisplayName(instanceId: string): string {
  return FALLBACK_NAMES[instanceId] ?? instanceId;
}

function unavailableHint(provider: ServerConfig["providers"][number]): string {
  if (provider.unavailableReason) return provider.unavailableReason;
  if (provider.message) return provider.message;
  if (!provider.installed) return "Não instalado neste servidor.";
  if (!provider.enabled) return "Desativado nas configurações do servidor.";
  return "Faça login no CLI do provedor.";
}

export function selectProviders(
  config: Pick<ServerConfig, "providers"> | null,
): ReadonlyArray<ProviderOption> {
  return OFFERED_INSTANCE_IDS.flatMap((instanceId) => {
    const provider = config?.providers.find((entry) => entry.instanceId === instanceId);
    if (provider === undefined) return [];
    const available =
      provider.installed && provider.enabled && provider.auth.status !== "unauthenticated";
    return [
      {
        instanceId,
        name: provider.displayName ?? providerDisplayName(instanceId),
        available,
        setupHint: available ? null : unavailableHint(provider),
        models: provider.models.map((model) => ({
          slug: model.slug,
          name: model.name,
          isDefault: model.isDefault === true,
        })),
      },
    ];
  });
}

const NO_PROVIDERS: ReadonlyArray<ProviderOption> = [];
const NO_ENVIRONMENT_ATOM = Atom.make(NO_PROVIDERS);
const providersAtom = Atom.family((environmentId: EnvironmentId) => {
  let previous: { config: ServerConfig | null; value: ReadonlyArray<ProviderOption> } | null = null;
  return Atom.make((get) => {
    const config = get(serverEnvironment.configValueAtom(environmentId));
    if (previous === null || previous.config !== config) {
      previous = { config, value: selectProviders(config) };
    }
    return previous.value;
  });
});

/** Claude and Codex on one environment, with their models. Empty until the server's config arrives. */
export function useProviders(environmentId: EnvironmentId | null): ReadonlyArray<ProviderOption> {
  return useAtomValue(environmentId === null ? NO_ENVIRONMENT_ATOM : providersAtom(environmentId));
}
