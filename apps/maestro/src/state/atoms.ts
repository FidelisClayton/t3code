import { createEnvironmentCatalogAtoms } from "@t3tools/client-runtime/state/connections";
import { createOrchestrationEnvironmentAtoms } from "@t3tools/client-runtime/state/orchestration";
import { createEnvironmentPresentationAtoms } from "@t3tools/client-runtime/state/presentation";
import { createReviewEnvironmentAtoms } from "@t3tools/client-runtime/state/review";
import { createServerEnvironmentAtoms } from "@t3tools/client-runtime/state/server";
import { createEnvironmentSessionAtoms } from "@t3tools/client-runtime/state/session";
import { createEnvironmentShellAtoms } from "@t3tools/client-runtime/state/shell";
import {
  createVcsActionManager,
  createVcsEnvironmentAtoms,
} from "@t3tools/client-runtime/state/vcs";
import {
  createEnvironmentThreadDetailAtoms,
  createEnvironmentThreadShellAtoms,
  createEnvironmentThreadStateAtoms,
  createThreadEnvironmentAtoms,
  createThreadFamilyAtoms,
} from "@t3tools/client-runtime/state/threads";

import { CLIENT_CAPABILITY_OPTIONS } from "../connection/options";
import { connectionAtomRuntime } from "../connection/runtime";

// The atom graph the hooks in this folder read, wired as apps/mobile/src/state/{shell,threads,server,presentation}.ts do.
export const environmentCatalog = createEnvironmentCatalogAtoms(connectionAtomRuntime);
export const environmentShell = createEnvironmentShellAtoms(connectionAtomRuntime);
export const environmentSession = createEnvironmentSessionAtoms(connectionAtomRuntime);

// Same options as the Connection layer in connection/runtime.ts. On-demand catalogs only
// move slash commands and skills out of the config; provider models stay in it.
export const serverEnvironment = createServerEnvironmentAtoms(connectionAtomRuntime, {
  initialConfigValueAtom: environmentSession.initialConfigValueAtom,
  ...CLIENT_CAPABILITY_OPTIONS,
});

export const environmentPresentations = createEnvironmentPresentationAtoms({
  catalogValueAtom: environmentCatalog.catalogValueAtom,
  stateAtom: environmentCatalog.stateAtom,
  serverConfigValueAtom: serverEnvironment.configValueAtom,
});

export const threadFamilies = createThreadFamilyAtoms(
  connectionAtomRuntime,
  environmentShell.stateAtom,
);
export const threadEnvironment = createThreadEnvironmentAtoms(
  connectionAtomRuntime,
  threadFamilies.snapshotAtom,
  environmentShell.commandHistoryAtom,
);
const environmentThreads = createEnvironmentThreadStateAtoms(connectionAtomRuntime);
export const environmentThreadDetails = createEnvironmentThreadDetailAtoms(
  environmentThreads.stateAtom,
);
export const environmentThreadShells = createEnvironmentThreadShellAtoms({
  catalogValueAtom: environmentCatalog.catalogValueAtom,
  connectionPhaseAtom: environmentPresentations.connectionPhaseAtom,
  snapshotAtom: threadEnvironment.snapshotAtom,
  shellStateAtom: environmentShell.stateValueAtom,
  threadFamilyAtom: threadFamilies.familyAtom,
  hiddenThreadTagsAtom: serverEnvironment.hiddenThreadTagsAtom,
  threadGroupsEnabledAtom: serverEnvironment.threadGroupsEnabledAtom,
});

// Turn and full-thread diffs, git status with stacked actions, and the diff preview, wired as apps/web/src/state/{orchestration,vcs,review}.ts do.
export const orchestrationEnvironment = createOrchestrationEnvironmentAtoms(connectionAtomRuntime, {
  shellState: environmentShell.stateValueAtom,
});
export const vcsEnvironment = createVcsEnvironmentAtoms(connectionAtomRuntime);
export const vcsActionManager = createVcsActionManager(connectionAtomRuntime);
export const reviewEnvironment = createReviewEnvironmentAtoms(connectionAtomRuntime);
