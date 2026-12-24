import { useAtomValue } from "@effect/atom-react";
import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import { enabledEnvironmentIds } from "@t3tools/client-runtime/state/connections";
import {
  type AtomCommand,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, ScheduledTaskId } from "@t3tools/contracts/baseSchemas";
import type { ScheduledTask } from "@t3tools/contracts/scheduledTask";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";

import { environmentCatalog, serverEnvironment } from "./atoms";
import type { CommandResult } from "./commands";
import { appAtomRegistry } from "./registry";
import { projectListAtom } from "./shell";

export interface ScheduleItem {
  readonly environmentId: EnvironmentId;
  readonly task: ScheduledTask;
  readonly projectTitle: string | null;
  /** The session may pause, resume and run this schedule. */
  readonly canOperate: boolean;
}

export interface SchedulesState {
  /** False until every connected environment has answered once. */
  readonly ready: boolean;
  readonly failed: boolean;
  readonly items: ReadonlyArray<ScheduleItem>;
}

const schedulesAtom = Atom.make((get): SchedulesState => {
  const projects = get(projectListAtom).projects;
  const items: ScheduleItem[] = [];
  let ready = true;
  let failed = false;
  for (const environmentId of enabledEnvironmentIds(get(environmentCatalog.catalogValueAtom))) {
    const result = get(serverEnvironment.scheduledTasksLive({ environmentId, input: {} }));
    const value = AsyncResult.getOrElse(result, () => null);
    if (value === null) {
      if (result._tag === "Failure") failed = true;
      else ready = false;
      continue;
    }
    const canOperate =
      get(serverEnvironment.setScheduledTaskEnabled.permissionAtom(environmentId)) &&
      get(serverEnvironment.runScheduledTaskNow.permissionAtom(environmentId));
    for (const task of value.tasks) {
      items.push({
        environmentId,
        task,
        canOperate,
        projectTitle:
          projects.find((p) => p.environmentId === environmentId && p.id === task.projectId)
            ?.title ?? null,
      });
    }
  }
  return { ready, failed, items };
});

/** The schedules of every connected environment, live from the `scheduledTasks.subscribe` stream. */
export const useSchedules = (): SchedulesState => useAtomValue(schedulesAtom);

async function run<W, A, E>(command: AtomCommand<W, A, E>, input: W): Promise<CommandResult> {
  const result = await runAtomCommand(appAtomRegistry, command, input, { reportFailure: false });
  return result._tag === "Success"
    ? { ok: true, value: undefined }
    : {
        ok: false,
        error:
          errorDisplayMessage(squashAtomCommandFailure(result)) ||
          "Não foi possível concluir a ação. Tente de novo.",
      };
}

/** Pauses or resumes a schedule (`scheduledTasks.setEnabled`). */
export const setScheduleEnabled = (
  environmentId: EnvironmentId,
  id: ScheduledTaskId,
  enabled: boolean,
) => run(serverEnvironment.setScheduledTaskEnabled, { environmentId, input: { id, enabled } });

/** Starts a run now (`scheduledTasks.runNow`). */
export const runScheduleNow = (environmentId: EnvironmentId, id: ScheduledTaskId) =>
  run(serverEnvironment.runScheduledTaskNow, { environmentId, input: { id } });
