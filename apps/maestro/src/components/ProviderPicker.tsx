import { Menu } from "@base-ui/react/menu";

import { PickerItem, PickerMenu } from "~/components/composer/PickerMenu";
import { ProviderIcon } from "~/components/composer/ProviderIcon";
import type { ProviderOption } from "~/state/providers";

export interface ProviderChoice {
  instanceId: ProviderOption["instanceId"];
  model: string;
}

export function defaultChoice(provider: ProviderOption): ProviderChoice {
  const model = provider.models.find((m) => m.isDefault) ?? provider.models[0];
  return { instanceId: provider.instanceId, model: model?.slug ?? "" };
}

const encode = ({ instanceId, model }: ProviderChoice) => JSON.stringify([instanceId, model]);

/** One menu of every provider's models, each group headed by its logo. */
export function ProviderPicker(props: {
  providers: readonly ProviderOption[];
  value: ProviderChoice | null;
  onChange: (value: ProviderChoice) => void;
}) {
  const { providers, value, onChange } = props;
  const current = providers.find((p) => p.instanceId === value?.instanceId);
  const model = current?.models.find((m) => m.slug === value?.model);
  return (
    <PickerMenu
      label="Modelo"
      value={value ? encode(value) : ""}
      onValueChange={(next) => {
        const [instanceId, slug] = JSON.parse(next) as [string, string];
        onChange({ instanceId, model: slug });
      }}
      trigger={
        <>
          {current ? <ProviderIcon instanceId={current.instanceId} /> : null}
          <span className="truncate">{model?.name ?? current?.name ?? "Escolha um modelo"}</span>
        </>
      }
    >
      {providers.map((provider) => (
        <Menu.Group key={provider.instanceId}>
          <Menu.GroupLabel className="flex items-center gap-2 px-2 pt-1.5 pb-1 text-xs font-medium text-fg-3">
            <ProviderIcon instanceId={provider.instanceId} />
            {provider.name}
          </Menu.GroupLabel>
          {provider.available ? (
            provider.models.map((entry) => (
              <PickerItem
                key={entry.slug}
                value={encode({ instanceId: provider.instanceId, model: entry.slug })}
              >
                {entry.name}
              </PickerItem>
            ))
          ) : (
            <p className="m-0 max-w-64 px-2 pb-1.5 text-xs text-fg-3">{provider.setupHint}</p>
          )}
        </Menu.Group>
      ))}
    </PickerMenu>
  );
}
