import {
  createEnvironmentRpcQueryAtomFamily,
  executeAtomQuery,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import * as Option from "effect/Option";
import type * as Atom from "effect/reactivity/Atom";
import type * as AsyncResult from "effect/reactivity/AsyncResult";

import { connectionAtomRuntime } from "../connection/runtime";
import {
  environmentPresentations,
  environmentSession,
  environmentShell,
  serverEnvironment,
} from "./atoms";
import type { CheckStep } from "./diagnostics";
import { appAtomRegistry } from "./registry";

const probe = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "maestro:diagnostics:probe",
  tag: WS_METHODS.serverProbe,
});
const getConfig = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "maestro:diagnostics:get-config",
  tag: WS_METHODS.serverGetConfig,
});

const SYNC_TIMEOUT_MS = 10_000;

async function fresh<A, E>(atom: Atom.Atom<AsyncResult.AsyncResult<A, E>>): Promise<A> {
  const result = await executeAtomQuery(appAtomRegistry, atom, {
    refresh: true,
    reportFailure: false,
  });
  if (result._tag === "Failure") throw new Error("O servidor não respondeu.");
  return result.value;
}

/** `subscribe` may emit before it returns, so `unsubscribe` is only called once assigned. */
export function waitUntil(
  subscribe: (onValue: (ready: boolean) => void) => () => void,
  timeoutMs: number,
  message: string,
): Promise<void> {
  return new Promise((resolve, reject) => {
    let unsubscribe: (() => void) | null = null;
    let done = false;
    const finish = () => {
      done = true;
      clearTimeout(timer);
      unsubscribe?.();
    };
    // oxlint-disable-next-line effecttsgo/global-timers -- plain promise outside an Effect runtime, bounded by a wall-clock timeout
    const timer = setTimeout(() => {
      finish();
      reject(new Error(message));
    }, timeoutMs);
    unsubscribe = subscribe((ready) => {
      if (!ready || done) return;
      finish();
      resolve();
    });
    if (done) unsubscribe();
  });
}

const untilSynced = (environmentId: EnvironmentId) =>
  waitUntil(
    (onValue) =>
      appAtomRegistry.subscribe(environmentShell.hasSnapshotAtom(environmentId), onValue, {
        immediate: true,
      }),
    SYNC_TIMEOUT_MS,
    "O servidor não enviou o estado das tarefas em 10 s.",
  );

const kb = (bytes: number) => `${Math.round(bytes / 1_048_576)} MB`;

/** The six checks in the order a failure should be read: each needs the one before it. */
export function serverChecks(environmentId: EnvironmentId): CheckStep[] {
  let providers: ReadonlyArray<{ status: string; enabled: boolean }> = [];
  return [
    {
      id: "auth",
      run: async () => {
        const session = await fresh(environmentSession.sessionStateAtom(environmentId));
        if (!session.authenticated)
          throw new Error("Este navegador não está pareado. Pareie de novo.");
        return { status: "ok", detail: "Sessão autenticada" };
      },
    },
    {
      id: "socket",
      run: async () => {
        const phase = appAtomRegistry.get(
          environmentPresentations.connectionPhaseAtom(environmentId),
        );
        if (phase !== "connected") throw new Error(`Socket ${phase}.`);
        await fresh(probe({ environmentId, input: {} }));
        return { status: "ok", detail: "Socket aberto; o servidor respondeu ao ping" };
      },
    },
    {
      id: "sync",
      run: async () => {
        await untilSynced(environmentId);
        return { status: "ok", detail: "Tarefas e projetos recebidos" };
      },
    },
    {
      id: "config",
      run: async () => {
        const config = await fresh(getConfig({ environmentId, input: {} }));
        providers = config.providers;
        return { status: "ok", detail: `Servidor ${config.environment.serverVersion}` };
      },
    },
    {
      id: "providers",
      run: async () => {
        const enabled = providers.filter((provider) => provider.enabled);
        const bad = enabled.filter((provider) => provider.status !== "ready");
        return {
          status: bad.length === 0 ? "ok" : "warn",
          detail:
            bad.length === 0
              ? `${enabled.length} ${enabled.length === 1 ? "provedor pronto" : "provedores prontos"}`
              : `${bad.length} de ${enabled.length} ${enabled.length === 1 ? "provedor" : "provedores"} com aviso ou erro`,
          timed: false,
        };
      },
    },
    {
      id: "processes",
      run: async () => {
        const result = await fresh(
          serverEnvironment.processDiagnostics({ environmentId, input: {} }),
        );
        if (Option.isSome(result.error)) {
          const { message } = result.error.value;
          return {
            status: "warn",
            detail: /resource monitor binary was not found/i.test(message)
              ? "Monitor de recursos indisponível nesta plataforma; uso de CPU e memória não aparece."
              : message,
          };
        }
        return {
          status: "ok",
          detail: `${result.processCount} ${result.processCount === 1 ? "processo" : "processos"}, ${kb(result.totalRssBytes)} de memória`,
        };
      },
    },
  ];
}
