import { cn } from "~/lib/utils";
import type { ProviderOption } from "~/state/providers";

export interface ProviderChoice {
  instanceId: ProviderOption["instanceId"];
  model: string;
}

export function defaultChoice(provider: ProviderOption): ProviderChoice {
  const model = provider.models.find((m) => m.isDefault) ?? provider.models[0];
  return { instanceId: provider.instanceId, model: model?.slug ?? "" };
}

export function ProviderPicker(props: {
  providers: readonly ProviderOption[];
  value: ProviderChoice | null;
  onChange: (value: ProviderChoice) => void;
}) {
  const { providers, value, onChange } = props;
  const current = providers.find((p) => p.instanceId === value?.instanceId);
  return (
    <div className="flex flex-wrap items-start gap-3">
      <div role="group" aria-label="Provedor" className="flex gap-2">
        {providers.map((provider) => {
          const selected = provider.instanceId === value?.instanceId;
          return (
            <div key={provider.instanceId} className="flex flex-col gap-1">
              <button
                type="button"
                aria-pressed={selected}
                disabled={!provider.available}
                onClick={() => onChange(defaultChoice(provider))}
                className={cn(
                  "h-8 rounded-md px-3 text-[13px] font-medium ring-1 ring-line-strong outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50",
                  selected ? "bg-accent text-on-accent ring-0" : "text-fg-2 hover:bg-hover",
                )}
              >
                {provider.name}
              </button>
              {!provider.available && provider.setupHint ? (
                <span className="max-w-48 text-xs text-fg-3">{provider.setupHint}</span>
              ) : null}
            </div>
          );
        })}
      </div>
      {current ? (
        <select
          aria-label="Modelo"
          value={value?.model}
          onChange={(event) =>
            onChange({ instanceId: current.instanceId, model: event.target.value })
          }
          className="h-8 rounded-md bg-transparent px-2 text-[13px] text-fg-2 ring-1 ring-line-strong outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
        >
          {current.models.map((model) => (
            <option key={model.slug} value={model.slug}>
              {model.name}
            </option>
          ))}
        </select>
      ) : null}
    </div>
  );
}
