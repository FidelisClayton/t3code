import { useAtomValue } from "@effect/atom-react";
import { enabledEnvironmentIds } from "@t3tools/client-runtime/state/connections";
import * as Atom from "effect/reactivity/Atom";

import { environmentCatalog, environmentPresentations } from "./atoms";
import type { ConnectionState } from "./thread";

// The worst state across environments: refused beats reconnecting beats connected.
const connectionAtom = Atom.make((get): ConnectionState => {
  let state: ConnectionState = "connected";
  for (const id of enabledEnvironmentIds(get(environmentCatalog.catalogValueAtom))) {
    const phase = get(environmentPresentations.connectionPhaseAtom(id));
    if (phase === "error" || phase === "unsupported") return "refused";
    if (phase === "reconnecting" || phase === "offline") state = "reconnecting";
  }
  return state;
});

/** The connection state every screen shows a banner for (R15). */
export const useConnection = (): ConnectionState => useAtomValue(connectionAtom);
