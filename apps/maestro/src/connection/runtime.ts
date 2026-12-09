// @effect-diagnostics globalFetch:off
import { Connection } from "@t3tools/client-runtime/connection";
import { DpopProof, ManagedRelay } from "@t3tools/client-runtime/relay";
import { layerRemoteHttpClient } from "@t3tools/client-runtime/rpc";
import { PullRequestDiffLoader } from "@t3tools/client-runtime/state/pull-requests";
import { ShellSnapshotLoader } from "@t3tools/client-runtime/state/shell";
import {
  BoundedThreadSnapshotLoader,
  ThreadHistoryController,
} from "@t3tools/client-runtime/state/threads";
import { RelayWebClientId } from "@t3tools/contracts/relay";
import * as Layer from "effect/Layer";
import { Atom } from "effect/reactivity";
import * as Socket from "effect/socket/Socket";

import * as Dpop from "./dpop";
import * as ConnectionPlatform from "./platform";

const layerHttpClient = layerRemoteHttpClient((input, init) => globalThis.fetch(input, init));

// ManagedRelay is required by the connection layer, but Maestro never uses a relay.
const layerRelay = ManagedRelay.layer({
  relayUrl: "http://relay.invalid",
  clientId: RelayWebClientId,
}).pipe(
  Layer.provideMerge(
    DpopProof.layerSigner({ keyStore: "indexed-db", loadOrCreateKey: Dpop.loadOrCreateProofKey() }),
  ),
  Layer.provide(Layer.mergeAll(layerHttpClient, Dpop.layer)),
);

const layerRuntime = Layer.mergeAll(
  layerHttpClient,
  Dpop.layer,
  Socket.layerWebSocketConstructorGlobal,
  layerRelay,
);

const layerSnapshotLoader = Layer.mergeAll(
  BoundedThreadSnapshotLoader.layer,
  ShellSnapshotLoader.layer,
  ThreadHistoryController.layer,
  PullRequestDiffLoader.layer,
);

const layerConnection = layerSnapshotLoader.pipe(
  Layer.provideMerge(
    Connection.layerWithOptions({
      // Each of these shrinks what the server sends; Maestro needs no keybindings or full settings.
      omitKeybindings: true,
      sparseSettings: true,
      providerCatalogsOnDemand: true,
      providerCatalogDigests: true,
      providerStatusDeltas: true,
      pingInterval: "10 seconds",
    }),
  ),
  Layer.provideMerge(
    Layer.mergeAll(layerRuntime, ConnectionPlatform.layer.pipe(Layer.provide(layerRuntime))),
  ),
);

export const connectionAtomRuntime = Atom.runtime(layerConnection);
