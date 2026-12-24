import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import { Hand, PencilLine, ShieldAlert, Zap, type LucideIcon } from "lucide-react";

import { cn } from "~/lib/utils";
import { RUNTIME_MODE_LABELS } from "~/state/providers";
import { PickerItem, PickerMenu, StaticChip } from "./PickerMenu";

const MODES: Record<RuntimeMode, { icon: LucideIcon; hint: string }> = {
  "approval-required": { icon: Hand, hint: "Pergunta antes de editar arquivos ou rodar comandos" },
  "auto-accept-edits": {
    icon: PencilLine,
    hint: "Edita arquivos sozinho e pergunta antes de comandos",
  },
  auto: { icon: Zap, hint: "Só pergunta em ações potencialmente inseguras" },
  "full-access": { icon: ShieldAlert, hint: "Sem pedir aprovação, com acesso irrestrito" },
};

const danger = (mode: RuntimeMode) => (mode === "full-access" ? "text-del" : undefined);

/** Without `onChange` the mode shows as a plain chip. */
export function ModePicker(props: {
  modes: ReadonlyArray<RuntimeMode>;
  value: RuntimeMode;
  onChange?: (mode: RuntimeMode) => void;
}) {
  const { modes, value, onChange } = props;
  const { icon: Icon } = MODES[value];
  const current = (
    <>
      <Icon className="size-3.5" aria-hidden />
      {RUNTIME_MODE_LABELS[value]}
    </>
  );
  if (!onChange) {
    return <StaticChip className={cn(danger(value))}>{current}</StaticChip>;
  }
  return (
    <PickerMenu
      label="Modo de execução"
      trigger={current}
      value={value}
      onValueChange={(next) => onChange(next as RuntimeMode)}
      triggerClassName={danger(value)}
    >
      {modes.map((mode) => {
        const { icon: ModeIcon, hint } = MODES[mode];
        return (
          <PickerItem
            key={mode}
            value={mode}
            description={hint}
            className={danger(mode)}
            icon={<ModeIcon className="size-4 shrink-0" aria-hidden />}
          >
            {RUNTIME_MODE_LABELS[mode]}
          </PickerItem>
        );
      })}
    </PickerMenu>
  );
}
