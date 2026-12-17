import type { ThreadRef } from "~/state/commands";
import { useProviders } from "~/state/providers";
import { EffortPicker } from "./EffortPicker";
import { FolderChip } from "./FolderChip";
import { ModePicker } from "./ModePicker";
import { StaticChip } from "./PickerMenu";
import { ProviderIcon } from "./ProviderIcon";
import { useThreadSetup } from "./useWorkingFolder";

/** How a running thread is set up. No command changes these after the thread starts, so they only show. */
export function ThreadSetupChips({ threadRef }: { threadRef: ThreadRef }) {
  const setup = useThreadSetup(threadRef);
  const providers = useProviders(threadRef.environmentId);
  if (!setup) return null;
  const model = providers
    .find((provider) => provider.instanceId === setup.instanceId)
    ?.models.find((entry) => entry.slug === setup.model);
  const chosen = setup.options.find((option) => option.id === model?.effort?.optionId)?.value;
  return (
    <>
      <StaticChip>
        <ProviderIcon instanceId={setup.instanceId} />
        <span className="truncate">{model?.name ?? setup.model}</span>
      </StaticChip>
      <EffortPicker effort={model?.effort} value={typeof chosen === "string" ? chosen : null} />
      <ModePicker modes={[]} value={setup.runtimeMode} />
      <FolderChip root={setup.root} worktree={setup.worktreePath} />
    </>
  );
}
