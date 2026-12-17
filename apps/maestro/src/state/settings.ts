import { useAtomValue } from "@effect/atom-react";
import { createAuthEnvironmentAtoms } from "@t3tools/client-runtime/state/auth";
import { enabledEnvironmentIds } from "@t3tools/client-runtime/state/connections";
import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import {
  type AtomCommand,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  McpServerName,
  type AuthClientSession,
  type EnvironmentId,
  type McpServerConfig,
  type RuntimeMode,
  type ServerSettingsPatch,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Schema from "effect/Schema";
import { AsyncResult, Atom } from "effect/reactivity";

import { connectionAtomRuntime } from "../connection/runtime";
import { environmentCatalog, serverEnvironment } from "./atoms";
import type { CommandResult } from "./commands";
import { appAtomRegistry } from "./registry";

export const authEnvironment = createAuthEnvironmentAtoms(connectionAtomRuntime);

export interface RuntimePreset {
  readonly mode: RuntimeMode;
  readonly allows: string;
  readonly asks: string;
}

/** Weakest to broadest. What each mode lets an agent do without asking, in plain words. */
export const RUNTIME_PRESETS: ReadonlyArray<RuntimePreset> = [
  {
    mode: "approval-required",
    allows: "Ler arquivos e pesquisar.",
    asks: "Pede aprovação antes de editar arquivos ou rodar comandos.",
  },
  {
    mode: "auto-accept-edits",
    allows: "Ler e editar arquivos do projeto sem perguntar.",
    asks: "Pede aprovação antes de rodar comandos.",
  },
  {
    mode: "auto",
    allows: "Editar arquivos e rodar comandos de rotina; o provedor avalia o risco de cada ação.",
    asks: "Pede aprovação só para o que o provedor considera arriscado.",
  },
  {
    mode: "full-access",
    allows: "Editar arquivos e rodar qualquer comando, sem limite de pasta ou rede.",
    asks: "Nunca pede aprovação.",
  },
];

/** The list after switching one name on or off; order is kept and duplicates are dropped. */
export function setDisabled(
  disabled: ReadonlyArray<string>,
  name: string,
  isDisabled: boolean,
): ReadonlyArray<string> {
  const rest = disabled.filter((entry) => entry !== name);
  return isDisabled ? [...rest, name] : rest;
}

export function sameSet(a: ReadonlyArray<string>, b: ReadonlyArray<string>): boolean {
  return a.length === b.length && a.every((entry) => b.includes(entry));
}

/** Old and new text of a field edited in this visit, keyed by field. */
export type Changes = Readonly<Record<string, { readonly before: string; readonly after: string }>>;

/** Keeps the first `before` seen, so two edits show the original; an edit back to it clears it. */
export function recordChange(
  changes: Changes,
  key: string,
  before: string,
  after: string,
): Changes {
  const first = changes[key]?.before ?? before;
  const { [key]: _dropped, ...rest } = changes;
  return first === after ? rest : { ...rest, [key]: { before: first, after } };
}

export type McpDraft =
  | { readonly kind: "stdio"; readonly name: string; readonly command: string }
  | { readonly kind: "http"; readonly name: string; readonly url: string };

const isServerName = Schema.is(McpServerName);

/** Validates a new server; `command` splits on spaces, so a quoted argument needs the web app. */
export function parseMcpDraft(
  draft: McpDraft,
  taken: ReadonlyArray<string>,
):
  | { readonly ok: true; readonly name: string; readonly config: McpServerConfig }
  | { readonly ok: false; readonly error: string } {
  const name = draft.name.trim();
  if (!isServerName(name)) {
    return {
      ok: false,
      error: "Nome inválido: use minúsculas, números, - e _, começando por uma letra.",
    };
  }
  if (taken.includes(name)) return { ok: false, error: "Já existe um servidor com esse nome." };
  if (draft.kind === "http") {
    const url = draft.url.trim();
    if (!URL.canParse(url) || !/^https?:$/.test(new URL(url).protocol)) {
      return { ok: false, error: "Informe uma URL http ou https." };
    }
    return {
      ok: true,
      name,
      config: { enabled: true, transport: { type: "http", url, headers: [] } },
    };
  }
  const [command, ...args] = draft.command.trim().split(/\s+/);
  if (!command) return { ok: false, error: "Informe o comando que inicia o servidor." };
  return {
    ok: true,
    name,
    config: { enabled: true, transport: { type: "stdio", command, args, env: [] } },
  };
}

export interface NotificationPrefs {
  readonly decisions: boolean;
  readonly finished: boolean;
  readonly failed: boolean;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  decisions: true,
  finished: false,
  failed: true,
};

const NOTIFICATIONS_KEY = "maestro.notifications";

export function parseNotificationPrefs(raw: string | null): NotificationPrefs {
  try {
    const value: unknown = JSON.parse(raw ?? "null");
    if (typeof value !== "object" || value === null) return DEFAULT_NOTIFICATION_PREFS;
    const read = (key: keyof NotificationPrefs) => {
      const entry = (value as Record<string, unknown>)[key];
      return typeof entry === "boolean" ? entry : DEFAULT_NOTIFICATION_PREFS[key];
    };
    return { decisions: read("decisions"), finished: read("finished"), failed: read("failed") };
  } catch {
    return DEFAULT_NOTIFICATION_PREFS;
  }
}

export const readNotificationPrefs = () =>
  parseNotificationPrefs(window.localStorage.getItem(NOTIFICATIONS_KEY));

export function writeNotificationPrefs(prefs: NotificationPrefs): void {
  window.localStorage.setItem(NOTIFICATIONS_KEY, JSON.stringify(prefs));
}

/** "Chrome em macOS", or the label the client sent, or its device type. */
export function sessionTitle(client: AuthClientSession["client"]): string {
  if (client.label) return client.label;
  const parts = [client.browser, client.os].filter(Boolean);
  return parts.length > 0 ? parts.join(" em ") : client.deviceType;
}

const WHEN = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

export function sessionLastSeen(session: AuthClientSession): string {
  const at = session.lastConnectedAt ?? session.issuedAt;
  return WHEN.format(DateTime.toEpochMillis(at));
}

const NO_ENVIRONMENT = Atom.make(null);

/** The environment the settings pages edit: the first enabled one, as Painel reads it. */
export function useSettingsEnvironment(): EnvironmentId | null {
  const catalog = useAtomValue(environmentCatalog.catalogValueAtom);
  return enabledEnvironmentIds(catalog).next().value ?? null;
}

export const useServerSettings = (environmentId: EnvironmentId | null) =>
  useAtomValue(
    environmentId === null ? NO_ENVIRONMENT : serverEnvironment.settingsValueAtom(environmentId),
  );

export const useServerProviders = (environmentId: EnvironmentId | null) =>
  useAtomValue(
    environmentId === null ? NO_ENVIRONMENT : serverEnvironment.providersValueAtom(environmentId),
  );

const NO_RESULT = Atom.make<AsyncResult.AsyncResult<never, never> | null>(null);

/** Skills and MCP servers as the server resolves them for a new thread. */
export function useToolsList(environmentId: EnvironmentId | null) {
  const result = useAtomValue(
    environmentId === null ? NO_RESULT : serverEnvironment.toolsList({ environmentId, input: {} }),
  );
  return result === null ? null : AsyncResult.getOrElse(result, () => null);
}

/** Sessions and their state, live. Null until the first snapshot. */
export function useClientSessions(environmentId: EnvironmentId | null) {
  const result = useAtomValue(
    environmentId === null
      ? NO_RESULT
      : authEnvironment.accessChanges({ environmentId, input: null }),
  );
  const event = result === null ? null : AsyncResult.getOrElse(result, () => null);
  // The stream emits a full snapshot after every change.
  return event?.type === "snapshot" ? event.payload.clientSessions : null;
}

async function run<W, A, E>(command: AtomCommand<W, A, E>, input: W): Promise<CommandResult<A>> {
  const result = await runAtomCommand(appAtomRegistry, command, input, { reportFailure: false });
  return result._tag === "Success"
    ? { ok: true, value: result.value }
    : {
        ok: false,
        error:
          errorDisplayMessage(squashAtomCommandFailure(result)) ||
          "Não foi possível salvar. Tente de novo.",
      };
}

/** One `server.updateSettings` write; callers invoke it only from a button. */
export const saveSettings = (environmentId: EnvironmentId, patch: ServerSettingsPatch) =>
  run(serverEnvironment.updateSettings, { environmentId, input: { patch } });

export const revokeOtherSessions = (environmentId: EnvironmentId) =>
  run(authEnvironment.revokeOtherClients, { environmentId, input: null });
