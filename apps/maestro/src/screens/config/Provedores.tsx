import type { ServerProvider } from "@t3tools/contracts/server";
import { ChevronRight } from "lucide-react";

import { RUNTIME_MODE_LABELS, providerDisplayName } from "~/state/providers";
import { useServerProviders, useSettingsEnvironment } from "~/state/settings";
import { Card, Chip, PageHead, Row, plural } from "./ui";

const STATE_LABEL = {
  ready: "Pronto",
  warning: "Atenção",
  error: "Com erro",
  disabled: "Desativado",
} as const;

function stateOf(provider: ServerProvider) {
  if (!provider.installed) return { label: "Não instalado", tone: "neutral" as const };
  if (!provider.enabled) return { label: "Desativado", tone: "neutral" as const };
  if (provider.auth.status === "unauthenticated")
    return { label: "Sem login", tone: "warn" as const };
  const label = STATE_LABEL[provider.status as keyof typeof STATE_LABEL] ?? provider.status;
  return {
    label,
    tone:
      provider.status === "ready"
        ? ("ok" as const)
        : provider.status === "error"
          ? ("bad" as const)
          : ("warn" as const),
  };
}

function Provider({ provider, open }: { provider: ServerProvider; open: boolean }) {
  const state = stateOf(provider);
  const account = provider.auth.email ?? provider.auth.label;
  return (
    <Card>
      <details open={open} className="group">
        <summary className="flex min-h-12 cursor-default list-none items-center gap-2.5 px-3.5 py-2 outline-offset-[-2px] group-open:border-be group-open:border-line focus-visible:outline-2 focus-visible:outline-ring active:bg-hover [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover">
          <ChevronRight
            aria-hidden
            className="size-3.5 shrink-0 text-fg-3 motion-safe:transition-transform group-open:rotate-90"
          />
          <span className="text-[13.5px] font-semibold text-fg">
            {provider.displayName ?? providerDisplayName(provider.instanceId)}
          </span>
          <Chip tone={state.tone}>{state.label}</Chip>
          <span className="ms-auto text-xs text-fg-3 tabular-nums">
            {plural(provider.models.length, "modelo", "modelos")}
          </span>
        </summary>
        <ul>
          <Row title="Conta" detail={provider.message ?? provider.unavailableReason ?? undefined}>
            <span className="text-xs text-fg-2">{account ?? "Sem conta informada"}</span>
          </Row>
          {provider.version ? (
            <Row title="Versão">
              <span className="text-xs text-fg-2 tabular-nums">{provider.version}</span>
            </Row>
          ) : null}
          {provider.supportedRuntimeModes?.length ? (
            <Row title="Modos de execução">
              <span className="text-xs text-fg-2">
                {provider.supportedRuntimeModes.map((mode) => RUNTIME_MODE_LABELS[mode]).join(", ")}
              </span>
            </Row>
          ) : null}
          {provider.models.map((model) => (
            <Row
              key={model.slug}
              title={model.name}
              detail={model.slug === model.name.toLowerCase() ? undefined : model.slug}
            >
              {model.isDefault ? <Chip tone="info">padrão</Chip> : null}
              {model.isCustom ? <Chip>personalizado</Chip> : null}
            </Row>
          ))}
        </ul>
      </details>
    </Card>
  );
}

export function Provedores() {
  const providers = useServerProviders(useSettingsEnvironment());
  const installed = (providers?.filter((provider) => provider.installed) ?? []).toSorted(
    (a, b) => Number(b.status === "ready") - Number(a.status === "ready"),
  );
  const missing = providers?.filter((provider) => !provider.installed) ?? [];
  return (
    <>
      <PageHead title="Provedores e modelos" lead="O que o servidor informa sobre cada provedor." />
      {providers === null ? (
        <p className="text-fg-3">Aguardando o servidor.</p>
      ) : (
        <>
          {installed.map((provider, index) => (
            <Provider key={provider.instanceId} provider={provider} open={index === 0} />
          ))}
          {missing.length > 0 ? (
            <details className="group grid gap-4">
              <summary className="flex min-h-11 w-fit cursor-default list-none items-center gap-2 rounded-md text-[13px] text-fg-2 outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring active:opacity-80">
                <ChevronRight
                  aria-hidden
                  className="size-3.5 text-fg-3 motion-safe:transition-transform group-open:rotate-90"
                />
                Não instalados ({missing.length})
              </summary>
              {missing.map((provider) => (
                <Provider key={provider.instanceId} provider={provider} open={false} />
              ))}
            </details>
          ) : null}
        </>
      )}
    </>
  );
}
