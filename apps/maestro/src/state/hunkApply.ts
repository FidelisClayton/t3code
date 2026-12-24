import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";

import { reviewEnvironment, vcsEnvironment } from "./atoms";
import type { CommandResult } from "./commands";
import { applyHunk } from "./fork";
import { appAtomRegistry } from "./registry";

/** Stages or reverts one hunk, then re-reads the checkout's git status and working-tree diff. */
export async function applyHunkAndRefresh(
  environmentId: EnvironmentId,
  cwd: string,
  patch: string,
  mode: "stage" | "revert",
): Promise<CommandResult> {
  const result = await applyHunk(environmentId, { cwd, patch, mode });
  if (!result.ok) return result;
  appAtomRegistry.refresh(
    reviewEnvironment.diffPreview({ environmentId, input: { cwd, sourceKind: "working-tree" } }),
  );
  await runAtomCommand(
    appAtomRegistry,
    vcsEnvironment.refreshStatus,
    { environmentId, input: { cwd } },
    { reportFailure: false },
  );
  return { ok: true, value: undefined };
}
