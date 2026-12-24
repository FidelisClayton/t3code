import { useAtomValue } from "@effect/atom-react";
import {
  isReasoningControl,
  selectableProviderOptionChoices,
} from "@t3tools/client-runtime/model-traits";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import type { ServerConfig } from "@t3tools/contracts/server";
import * as Atom from "effect/reactivity/Atom";

import { serverEnvironment } from "./atoms";

/** The agents Maestro offers, by the instance ids the server registers them under. */
const OFFERED_INSTANCE_IDS = ["claudeAgent", "codex"] as const;

/** The model's reasoning-effort control, when its capabilities describe one. */
export interface ModelEffort {
  readonly optionId: string;
  readonly choices: ReadonlyArray<{ readonly id: string; readonly label: string }>;
  /** The choice the server marks as default, or its current value; null when it names none. */
  readonly defaultId: string | null;
}

export interface ProviderModel {
  readonly slug: string;
  readonly name: string;
  readonly isDefault: boolean;
  /** Absent when the model offers no effort choices. */
  readonly effort?: ModelEffort;
}

export const RUNTIME_MODE_LABELS: Record<RuntimeMode, string> = {
  "approval-required": "Pedir aprovação",
  "auto-accept-edits": "Aceitar edições",
  auto: "Automático",
  "full-access": "Acesso total",
};

type ServerModel = ServerConfig["providers"][number]["models"][number];

/** The first select the server marks as reasoning, with at least two choices a picker may offer. */
export function modelEffort(model: Pick<ServerModel, "capabilities">): ModelEffort | undefined {
  for (const descriptor of model.capabilities?.optionDescriptors ?? []) {
    if (descriptor.type !== "select" || !isReasoningControl(descriptor)) continue;
    const choices = selectableProviderOptionChoices(descriptor);
    if (choices.length < 2) continue;
    return {
      optionId: descriptor.id,
      choices: choices.map(({ id, label }) => ({ id, label })),
      defaultId:
        choices.find((choice) => choice.isDefault)?.id ??
        choices.find((choice) => choice.id === descriptor.currentValue)?.id ??
        null,
    };
  }
  return undefined;
}

/** Weakest to broadest, the order a child's ceiling follows. */
const RUNTIME_MODES: ReadonlyArray<RuntimeMode> = [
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
        models: provider.models.map((model) => {
          const effort = modelEffort(model);
          return {
            slug: model.slug,
            name: model.name,
            isDefault: model.isDefault === true,
            ...(effort ? { effort } : {}),
          };
        }),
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
