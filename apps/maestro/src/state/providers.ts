import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, RuntimeMode, ServerConfig } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";

import { serverEnvironment } from "./atoms";

/** The agents Maestro offers, by the instance ids the server registers them under. */
const OFFERED_INSTANCE_IDS = ["claudeAgent", "codex"] as const;

export interface ProviderModel {
  readonly slug: string;
  readonly name: string;
  readonly isDefault: boolean;
}

/** Weakest to broadest, the order a child's ceiling follows. */
export const RUNTIME_MODES: ReadonlyArray<RuntimeMode> = [
  "approval-required",
  "auto-accept-edits",
  "auto",
  "full-access",
];

export interface ProviderOption {
  readonly instanceId: string;
  readonly name: string;
  /** Installed, enabled and signed in. An unavailable provider stays listed, disabled, with `setupHint`. */
  readonly available: boolean;
  /** What the server says about the provider while it is unavailable; null when available. */
  readonly setupHint: string | null;
  readonly models: ReadonlyArray<ProviderModel>;
  /** The server's `supportedRuntimeModes`; empty means it reports none, so all are offered (as in apps/web). */
  readonly supportedRuntimeModes: ReadonlyArray<RuntimeMode>;
}

/** The modes an orchestrator on this provider can run in. */
export function offeredRuntimeModes(provider: ProviderOption): ReadonlyArray<RuntimeMode> {
  const { supportedRuntimeModes } = provider;
  return supportedRuntimeModes.length === 0
    ? RUNTIME_MODES
    : RUNTIME_MODES.filter((mode) => supportedRuntimeModes.includes(mode));
}

/** `auto` when the provider offers it, otherwise `auto-accept-edits`. */
export function defaultOrchestratorMode(provider: ProviderOption): RuntimeMode {
  const modes = offeredRuntimeModes(provider);
  return modes.includes("auto") ? "auto" : "auto-accept-edits";
}

/** The strongest model: Opus when the provider lists one, otherwise its default. */
export function strongModel(provider: ProviderOption): string {
  const model =
    provider.models.find((entry) => /opus/i.test(entry.slug)) ??
    provider.models.find((entry) => entry.isDefault) ??
    provider.models[0];
  return model?.slug ?? "";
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
        supportedRuntimeModes: provider.supportedRuntimeModes ?? [],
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
