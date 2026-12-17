import { createProjectFaviconUrlAtomFamily } from "@t3tools/client-runtime/state/assets";

import { connectionAtomRuntime } from "../connection/runtime";

// No image cache or clone tracking: Maestro asks the server for a same-origin URL on each view.
export const projectFaviconUrlAtom = createProjectFaviconUrlAtomFamily({
  runtime: connectionAtomRuntime,
});
