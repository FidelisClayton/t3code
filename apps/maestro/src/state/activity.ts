import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";

import { environmentThreadDetails, environmentThreadShells } from "./atoms";
import { extractActivity, sortActivity, type ActivityEntry } from "./activityLog";
import { latestActivityAt } from "./shell";

/** Reading a thread's items opens its stream, so the screen reads only the newest threads. */
export const ACTIVITY_THREADS = 12;
export const ACTIVITY_ENTRIES = 200;

export interface ProjectActivity {
  readonly threads: ReadonlyArray<{ readonly key: string; readonly title: string }>;
  /** Newest first, at most `ACTIVITY_ENTRIES`. */
  readonly entries: ReadonlyArray<ActivityEntry>;
  readonly truncated: boolean;
}

const activityAtom = Atom.family((key: string) => {
  const [environmentId, projectId] = key.split("\u0000") as [EnvironmentId, ProjectId];
  return Atom.make((get): ProjectActivity => {
    const shells = get(environmentThreadShells.navigationThreadShellsAtom)
      .filter((shell) => shell.environmentId === environmentId && shell.projectId === projectId)
      .toSorted((a, b) => latestActivityAt(b).localeCompare(latestActivityAt(a)))
      .slice(0, ACTIVITY_THREADS);
    const all = shells.flatMap((shell) =>
      extractActivity(
        { environmentId, id: shell.id, title: shell.title },
        get(environmentThreadDetails.visibleTurnItemsAtom({ environmentId, threadId: shell.id })),
      ),
    );
    const sorted = sortActivity(all);
    return {
      threads: shells.map((shell) => ({ key: `${environmentId}:${shell.id}`, title: shell.title })),
      entries: sorted.slice(0, ACTIVITY_ENTRIES),
      truncated: sorted.length > ACTIVITY_ENTRIES,
    };
  });
});

/** The tool activity of the project's most recent threads, live. */
export const useProjectActivity = (environmentId: EnvironmentId, projectId: ProjectId) =>
  useAtomValue(activityAtom(`${environmentId}\u0000${projectId}`));
