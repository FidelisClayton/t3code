import { useState } from "react";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import {
  parseMcpDraft,
  recordChange,
  saveSettings,
  useServerProviders,
  useSettingsEnvironment,
  useToolsList,
  type Changes,
} from "~/state/settings";
import {
  Card,
  CardHead,
  ChangeList,
  Chip,
  Confirm,
  ErrorLine,
  PageHead,
  Row,
  plural,
  radioGroupKeys,
  useWrite,
} from "./ui";

const INPUT =
  "h-8 min-w-0 rounded-[7px] border border-line-strong bg-surface px-2.5 text-[12.5px] pointer-coarse:h-11 text-fg outline-offset-1 focus-visible:outline-2 focus-visible:outline-ring";

const ORIGIN = { settings: "servidor", project: "projeto" } as const;

export function Mcp() {
  const environmentId = useSettingsEnvironment();
  const tools = useToolsList(environmentId);
  const providers = useServerProviders(environmentId);
  const [kind, setKind] = useState<"stdio" | "http">("stdio");
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [changes, setChanges] = useState<Changes>({});
  const { busy, error, write } = useWrite();

  if (environmentId === null || tools === null) {
    return <PageHead title="MCP" lead="Aguardando o servidor." />;
  }
  const names = tools.mcpServers.map((server) => server.name);
  const failures = (providers ?? []).flatMap((provider) =>
    (provider.mcpStartupFailures ?? []).map((failure) => ({
      ...failure,
      provider: provider.displayName ?? provider.instanceId,
    })),
  );

  const add = async () => {
    const parsed = parseMcpDraft(
      kind === "http" ? { kind, name, url: target } : { kind, name, command: target },
      names,
    );
    setFormError(parsed.ok ? null : parsed.error);
    if (!parsed.ok) return;
    const result = await write(() =>
      saveSettings(environmentId, { mcpServers: { [parsed.name]: parsed.config } }),
    );
    if (!result.ok) return;
    setChanges((all) => recordChange(all, parsed.name, "ausente", "adicionado"));
    setName("");
    setTarget("");
  };

  const remove = async (server: string) => {
    const result = await write(() =>
      saveSettings(environmentId, { mcpServers: { [server]: null } }),
    );
    setRemoving(null);
    if (result.ok) setChanges((all) => recordChange(all, server, "ativo", "removido"));
  };

  return (
    <>
      <PageHead
        title="MCP"
        lead="Servidores de ferramentas que os agentes iniciam. Mudanças valem para as próximas sessões."
      />
      {failures.length > 0 ? (
        <Card className="border-[color-mix(in_oklch,var(--del)_40%,transparent)]">
          <CardHead title="Falhas ao iniciar" meta={plural(failures.length, "falha", "falhas")} />
          <ul>
            {failures.map((failure) => (
              <Row
                key={`${failure.provider}:${failure.name}`}
                title={failure.name}
                detail={`${failure.provider} · definido em ${failure.definedBy === "agent" ? "configuração do agente" : ORIGIN[failure.definedBy]}`}
              >
                <Chip tone="bad">não iniciou</Chip>
              </Row>
            ))}
          </ul>
        </Card>
      ) : null}
      <Card>
        <CardHead
          title="Servidores"
          meta={plural(tools.mcpServers.length, "servidor", "servidores")}
        />
        {tools.mcpServers.length === 0 ? (
          <p className="px-3.5 pbe-3 text-fg-3">
            Nenhum servidor configurado. Adicione um abaixo para os agentes iniciarem.
          </p>
        ) : (
          <ul>
            {tools.mcpServers.map((server) => (
              <Row
                key={server.name}
                title={server.name}
                detail={`${server.summary} · ${ORIGIN[server.definedBy]}`}
              >
                {server.settingsEnabled ? null : <Chip>desativado</Chip>}
                {server.definedBy === "settings" ? (
                  <Button
                    variant="ghost"
                    aria-label={`Remover ${server.name}`}
                    onClick={() => setRemoving(server.name)}
                  >
                    Remover
                  </Button>
                ) : null}
              </Row>
            ))}
          </ul>
        )}
      </Card>
      <Card>
        <CardHead title="Adicionar servidor" />
        <form
          className="grid gap-2 px-3.5 pbe-3"
          onSubmit={(event) => {
            event.preventDefault();
            void add();
          }}
        >
          <div
            role="radiogroup"
            aria-label="Tipo"
            onKeyDown={radioGroupKeys}
            className="inline-flex w-fit gap-0.5 rounded-lg bg-hover p-0.5"
          >
            {(["stdio", "http"] as const).map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={kind === option}
                tabIndex={kind === option ? 0 : -1}
                onClick={() => setKind(option)}
                className={cn(
                  "h-6 rounded-md px-2.5 text-xs font-medium active:scale-[0.96] motion-safe:transition-transform motion-safe:duration-150",
                  kind === option ? "bg-surface text-fg ring-1 ring-line-strong" : "text-fg-2",
                )}
              >
                {option === "stdio" ? "Comando local" : "URL (http)"}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1 text-xs text-fg-2">
              Nome
              <input
                placeholder="nome"
                value={name}
                onChange={(event) => setName(event.target.value)}
                className={cn(INPUT, "w-40")}
              />
            </label>
            <label className="grid min-w-56 flex-1 gap-1 text-xs text-fg-2">
              {kind === "http" ? "URL" : "Comando"}
              <input
                placeholder={
                  kind === "http" ? "https://exemplo.com/mcp" : "npx -y @exemplo/servidor"
                }
                value={target}
                onChange={(event) => setTarget(event.target.value)}
                className={INPUT}
              />
            </label>
            <Button
              type="submit"
              variant="primary"
              disabled={busy || name.trim() === "" || target.trim() === ""}
            >
              Adicionar
            </Button>
          </div>
          {formError || error ? <ErrorLine>{formError ?? error}</ErrorLine> : null}
        </form>
      </Card>
      <ChangeList changes={changes} />
      <Confirm
        open={removing !== null}
        title={`Remover ${removing ?? ""}?`}
        description="Os agentes deixam de iniciar este servidor nas próximas sessões. A configuração dele é apagada."
        action="Remover"
        busy={busy}
        onConfirm={() => removing !== null && void remove(removing)}
        onClose={() => setRemoving(null)}
      />
    </>
  );
}
