import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import { Check } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import type { CommandResult } from "~/state/commands";
import { RUNTIME_MODE_LABELS } from "~/state/providers";
import {
  RUNTIME_PRESETS,
  recordChange,
  saveSettings,
  useServerSettings,
  useSettingsEnvironment,
  type Changes,
} from "~/state/settings";
import { Changed, ErrorLine, PageHead, radioGroupKeys, useWrite } from "./ui";

export function PermissoesView({
  current,
  onSave,
}: {
  current: RuntimeMode;
  onSave: (mode: RuntimeMode) => Promise<CommandResult<unknown>>;
}) {
  const [saved, setSaved] = useState<RuntimeMode | null>(null);
  const [picked, setPicked] = useState<RuntimeMode | null>(null);
  const [changes, setChanges] = useState<Changes>({});
  const { busy, error, write } = useWrite();
  const baseline = saved ?? current;
  const selected = picked ?? baseline;
  const dirty = selected !== baseline;
  const changed = changes["mode"];

  const save = async () => {
    const result = await write(() => onSave(selected));
    if (!result.ok) return;
    setChanges((all) =>
      recordChange(all, "mode", RUNTIME_MODE_LABELS[baseline], RUNTIME_MODE_LABELS[selected]),
    );
    setSaved(selected);
    setPicked(null);
  };

  return (
    <>
      <PageHead
        title="Permissões"
        lead="Quanto um agente pode fazer sem pedir. Vale como padrão do servidor para novas conversas."
      />
      <div
        role="radiogroup"
        aria-label="Modo de execução"
        onKeyDown={radioGroupKeys}
        className="grid gap-2.5 sm:grid-cols-2"
      >
        {RUNTIME_PRESETS.map(({ mode, allows, asks }) => {
          const on = mode === selected;
          return (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              onClick={() => setPicked(mode)}
              className={cn(
                "grid cursor-default content-start gap-1.5 rounded-xl border p-3 text-start outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring active:scale-[0.985] motion-safe:transition-transform motion-safe:duration-150",
                on
                  ? "border-[color-mix(in_oklch,var(--accent)_65%,transparent)] bg-accent-wash"
                  : "border-line bg-surface [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover",
              )}
            >
              <span className="flex items-center gap-2 text-[13.5px] font-semibold text-fg">
                <span className={cn(mode === "full-access" && "text-del")}>
                  {RUNTIME_MODE_LABELS[mode]}
                </span>
                {mode === baseline ? (
                  <span className={cn("text-xs font-normal", on ? "text-fg-2" : "text-fg-3")}>
                    atual
                  </span>
                ) : null}
                <span
                  aria-hidden
                  className={cn(
                    "ms-auto grid size-4 place-items-center rounded-full border-[1.5px]",
                    on
                      ? "border-accent bg-accent text-on-accent"
                      : "border-line-strong text-transparent",
                  )}
                >
                  <Check className="size-2.5" />
                </span>
              </span>
              <span className="text-[12.5px] text-fg-2">{allows}</span>
              <span className={cn("text-xs", on ? "text-fg-2" : "text-fg-3")}>{asks}</span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {dirty ? (
          <Button variant="primary" disabled={busy} onClick={save}>
            Salvar padrão
          </Button>
        ) : (
          <span className="text-xs text-fg-3">Escolha outro modo para alterar o padrão.</span>
        )}
        {changed ? <Changed before={changed.before} after={changed.after} /> : null}
        {error ? <ErrorLine>{error}</ErrorLine> : null}
      </div>
    </>
  );
}

export function Permissoes() {
  const environmentId = useSettingsEnvironment();
  const settings = useServerSettings(environmentId);
  if (environmentId === null || settings === null) {
    return <PageHead title="Permissões" lead="Aguardando o servidor." />;
  }
  return (
    <PermissoesView
      current={settings.defaultRuntimeMode}
      onSave={(mode) => saveSettings(environmentId, { defaultRuntimeMode: mode })}
    />
  );
}
