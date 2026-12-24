import { ClientCapabilities, PlatformConnectionSource } from "@t3tools/client-runtime/platform";
import {
  ConnectionBlockedError,
  Connectivity,
  mapRemoteEnvironmentError,
  PrimaryConnectionRegistration,
  PrimaryConnectionTarget,
  Wakeups,
} from "@t3tools/client-runtime/connection";
import { fetchRemoteEnvironmentDescriptor } from "@t3tools/client-runtime/environment";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";
import * as FetchHttpClient from "effect/http/FetchHttpClient";

import * as ConnectionStorage from "./storage";
import { readPrimaryTarget } from "./target";

// Maestro's own identity for the server's session list; there is no hosted or desktop variant.
const presentation = ClientCapabilities.ClientPresentation.of({
  metadata: {
    label: "Maestro",
    surface: "web",
    webDeployment: "server",
    deviceType: /mobile/i.test(navigator.userAgent) ? "mobile" : "desktop",
  },
});

const sshUnsupported = () =>
  Effect.fail(
    new ConnectionBlockedError({
      reason: "unsupported",
      detail: "Ambientes SSH não são suportados no Maestro.",
    }),
  );

const layerCapabilities = Layer.succeedContext(
  Context.make(ClientCapabilities.ClientPresentation, presentation).pipe(
    // Same-origin: the session cookie authenticates, so there is no bearer token.
    Context.add(ClientCapabilities.PrimaryEnvironmentAuth, {
      bearerToken: Effect.succeedNone,
    }),
    Context.add(ClientCapabilities.CloudSession, {
      identity: Effect.succeedNone,
      clerkToken: Effect.fail(
        new ConnectionBlockedError({
          reason: "authentication",
          detail: "O Maestro não usa T3 Connect.",
        }),
      ),
    }),
    Context.add(ClientCapabilities.RelayDeviceIdentity, { deviceId: Effect.succeedNone }),
    Context.add(ClientCapabilities.AnalyticsDevice, { id: Effect.succeedNone }),
    Context.add(ClientCapabilities.SshEnvironmentGateway, {
      provision: sshUnsupported,
      prepare: sshUnsupported,
      disconnect: () => Effect.void,
    }),
  ),
);

const layerConnectivity = Connectivity.layer({
  status: Effect.sync(() => (navigator.onLine ? "online" : "offline")),
  changes: Stream.callback((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const online = () => Queue.offerUnsafe(queue, "online");
        const offline = () => Queue.offerUnsafe(queue, "offline");
        window.addEventListener("online", online);
        window.addEventListener("offline", offline);
        return { online, offline };
      }),
      ({ online, offline }) =>
        Effect.sync(() => {
          window.removeEventListener("online", online);
          window.removeEventListener("offline", offline);
        }),
    ).pipe(Effect.asVoid),
  ),
});

const layerWakeups = Wakeups.layer({
  changes: Stream.callback<"application-active">((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const listener = () => {
          if (document.visibilityState === "visible")
            Queue.offerUnsafe(queue, "application-active");
        };
        document.addEventListener("visibilitychange", listener);
        return listener;
      }),
      (listener) => Effect.sync(() => document.removeEventListener("visibilitychange", listener)),
    ).pipe(Effect.asVoid),
  ),
});

// Retries while the server comes up: Vite can be up before the server is.
const loadPrimaryRegistration = Effect.gen(function* () {
  const { httpBaseUrl, wsBaseUrl } = readPrimaryTarget();
  const descriptor = yield* fetchRemoteEnvironmentDescriptor({ httpBaseUrl }).pipe(
    Effect.mapError(mapRemoteEnvironmentError),
    Effect.retry(Schedule.spaced("1 second").pipe(Schedule.upTo({ duration: "10 minutes" }))),
    Effect.orDie, // a server down for 10 minutes is a startup failure
  );
  return new PrimaryConnectionRegistration({
    target: new PrimaryConnectionTarget({
      environmentId: descriptor.environmentId,
      label: descriptor.label,
      httpBaseUrl,
      wsBaseUrl,
    }),
  });
}).pipe(Effect.provide(FetchHttpClient.layer));

const layerPlatformConnectionSource = Layer.succeed(
  PlatformConnectionSource.PlatformConnectionSource,
  PlatformConnectionSource.PlatformConnectionSource.of({
    registrations: Stream.fromEffect(loadPrimaryRegistration.pipe(Effect.map((entry) => [entry]))),
  }),
);

export const layer = Layer.mergeAll(
  ConnectionStorage.layer,
  layerConnectivity,
  layerWakeups,
  layerCapabilities,
  layerPlatformConnectionSource,
);
