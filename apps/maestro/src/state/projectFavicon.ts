import {
  createAssetEnvironmentAtoms,
  createProjectFaviconUrlAtomFamily,
} from "@t3tools/client-runtime/state/assets";

import { connectionAtomRuntime } from "../connection/runtime";
import { environmentSession } from "./atoms";

// No image cache or clone tracking: Maestro asks the server for a same-origin URL on each view.
export const projectFaviconUrlAtom = createProjectFaviconUrlAtomFamily({
  createUrl: createAssetEnvironmentAtoms(connectionAtomRuntime).createUrl,
  preparedConnection: environmentSession.preparedConnectionValueAtom,
});
