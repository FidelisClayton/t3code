import { useAtomValue } from "@effect/atom-react";
import { parseThreadKey, threadKey } from "@t3tools/client-runtime/state/entities";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import * as Atom from "effect/reactivity/Atom";

import { environmentThreadShells } from "~/state/atoms";
import type { ThreadRef } from "~/state/commands";
import { projectListAtom } from "~/state/shell";

export interface ThreadSetup {
  readonly instanceId: string;
  readonly model: string;
  /** The effort the thread was started with, keyed by option id. */
  readonly options: ReadonlyArray<{ readonly id: string; readonly value: string | boolean }>;
  readonly runtimeMode: RuntimeMode;
  readonly root: string | null;
  readonly worktreePath: string | null;
}

const NONE = Atom.make<ThreadSetup | null>(null);
const setupAtom = Atom.family((key: string) => {
  const ref = parseThreadKey(key);
  return Atom.make((get): ThreadSetup | null => {
    const shell = get(environmentThreadShells.quietThreadShellAtom(ref));
    if (shell === null) return null;
    const options = shell.modelSelection.options;
    return {
      instanceId: shell.modelSelection.instanceId,
      model: shell.modelSelection.model,
      options: Array.isArray(options) ? options : [],
      runtimeMode: shell.runtimeMode,
      root:
        get(projectListAtom).projects.find(
          (project) =>
            project.environmentId === ref.environmentId && project.id === shell.projectId,
        )?.workspaceRoot ?? null,
      worktreePath: shell.worktreePath,
    };
  });
});

const projectRootAtom = Atom.family((key: string) => {
  const [environmentId, projectId] = key.split("\u0000");
  return Atom.make(
    (get) =>
      get(projectListAtom).projects.find(
        (project) => project.environmentId === environmentId && project.id === projectId,
      )?.workspaceRoot ?? null,
  );
});

/** How an existing thread runs: provider, model, mode and folder, live. */
export function useThreadSetup(ref: ThreadRef | undefined): ThreadSetup | null {
  return useAtomValue(ref ? setupAtom(threadKey(ref)) : NONE);
}

/** A project's folder on its server; null until the project list arrives. */
export function useProjectRoot(environmentId: EnvironmentId, projectId: ProjectId): string | null {
  return useAtomValue(projectRootAtom(`${environmentId}\u0000${projectId}`));
}
