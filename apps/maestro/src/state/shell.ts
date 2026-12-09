import {
  enabledEnvironmentIds,
  createEnvironmentCatalogAtoms,
} from "@t3tools/client-runtime/state/connections";
import { createEnvironmentShellAtoms } from "@t3tools/client-runtime/state/shell";
import { useAtomValue } from "@effect/atom-react";
import * as Option from "effect/Option";
import { Atom } from "effect/reactivity";

import { connectionAtomRuntime } from "../connection/runtime";

const environmentCatalog = createEnvironmentCatalogAtoms(connectionAtomRuntime);
const environmentShell = createEnvironmentShellAtoms(connectionAtomRuntime);

/** Project titles from the first environment whose shell snapshot has arrived; null until then. */
const projectTitlesAtom = Atom.make((get) => {
  for (const environmentId of enabledEnvironmentIds(get(environmentCatalog.catalogValueAtom))) {
    const { snapshot } = get(environmentShell.stateValueAtom(environmentId));
    if (Option.isSome(snapshot)) return snapshot.value.projects.map((project) => project.title);
  }
  return null;
});

export const useProjectTitles = () => useAtomValue(projectTitlesAtom);
