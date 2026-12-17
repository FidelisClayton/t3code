import { Gauge } from "lucide-react";

import type { ModelEffort } from "~/state/providers";
import { PickerItem, PickerMenu, StaticChip } from "./PickerMenu";

/** Renders only for a model that offers effort choices. Without `onChange` it shows the value as a plain chip. */
export function EffortPicker(props: {
  effort: ModelEffort | undefined;
  value?: string | null;
  onChange?: (id: string) => void;
}) {
  const { effort, value, onChange } = props;
  if (!effort) return null;
  const id = value ?? effort.defaultId;
  const label = effort.choices.find((choice) => choice.id === id)?.label;
  const current = (
    <>
      <Gauge className="size-3.5" aria-hidden />
      {label ? `Esforço ${label}` : "Esforço"}
    </>
  );
  if (!onChange) return <StaticChip>{current}</StaticChip>;
  return (
    <PickerMenu label="Esforço" trigger={current} value={id ?? ""} onValueChange={onChange}>
      {effort.choices.map((choice) => (
        <PickerItem key={choice.id} value={choice.id}>
          {choice.label}
        </PickerItem>
      ))}
    </PickerMenu>
  );
}
