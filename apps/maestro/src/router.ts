import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useSyncExternalStore } from "react";
import type { ThreadRef } from "~/state/thread";

// On "relatorio" and "orquestracao" the optional thread id names the orchestrator shown.
const TABS = ["relatorio", "conversa", "plano", "revisao", "orquestracao"] as const;
export type Tab = (typeof TABS)[number];

export const CONFIG_PAGES = [
  "permissoes",
  "conversa",
  "provedores",
  "dispositivos",
  "skills",
  "mcp",
  "diagnostico",
  "memoria",
  "historico",
] as const;
export type ConfigPage = (typeof CONFIG_PAGES)[number];
const isConfigPage = (value: string | undefined): value is ConfigPage =>
  CONFIG_PAGES.includes(value as ConfigPage);

export type Route =
  | { name: "home" }
  | { name: "caixa"; ref: ThreadRef | null }
  | { name: "config"; page: ConfigPage }
  | { name: "uso" }
  | { name: "agendamentos" }
  | { name: "atividade" }
  | {
      name: "project";
      environmentId: EnvironmentId;
      projectId: ProjectId;
      tab: Tab;
      threadId: ThreadId | null;
    }
  /** Old `#/t/...` link: the shell redirects it to `project` (see `resolveThreadRoute`). */
  | { name: "thread"; ref: ThreadRef };

const HOME: Route = { name: "home" };

const isTab = (value: string | undefined): value is Tab => TABS.includes(value as Tab);

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/");
  if (parts.some((part) => part === "")) return HOME;
  try {
    const [head, a, b, c, d] = parts.map((part) => decodeURIComponent(part));
    if (head === "caixa" && parts.length === 1) return { name: "caixa", ref: null };
    if (head === "caixa" && parts.length === 3) {
      return {
        name: "caixa",
        ref: { environmentId: EnvironmentId.make(a!), threadId: ThreadId.make(b!) },
      };
    }
    if (head === "config" && parts.length === 1) return { name: "config", page: "permissoes" };
    // The Notificações page was removed; old links land on Permissões.
    if (head === "config" && parts.length === 2 && a === "notificacoes") {
      return { name: "config", page: "permissoes" };
    }
    if (head === "config" && parts.length === 2 && isConfigPage(a)) {
      return { name: "config", page: a };
    }
    if (parts.length === 1 && (head === "uso" || head === "agendamentos" || head === "atividade")) {
      return { name: head };
    }
    if (head === "t" && parts.length === 3) {
      return {
        name: "thread",
        ref: { environmentId: EnvironmentId.make(a!), threadId: ThreadId.make(b!) },
      };
    }
    if (head === "p" && (parts.length === 4 || parts.length === 5) && isTab(c)) {
      return {
        name: "project",
        environmentId: EnvironmentId.make(a!),
        projectId: ProjectId.make(b!),
        tab: c,
        threadId: d === undefined ? null : ThreadId.make(d),
      };
    }
  } catch {
    // malformed percent-encoding
  }
  return HOME;
}

const enc = encodeURIComponent;

export function buildHash(route: Route): string {
  switch (route.name) {
    case "home":
      return "#/";
    case "caixa":
      return route.ref
        ? `#/caixa/${enc(route.ref.environmentId)}/${enc(route.ref.threadId)}`
        : "#/caixa";
    case "config":
      return `#/config/${route.page}`;
    case "uso":
    case "agendamentos":
    case "atividade":
      return `#/${route.name}`;
    case "thread":
      return `#/t/${enc(route.ref.environmentId)}/${enc(route.ref.threadId)}`;
    case "project": {
      const base = `#/p/${enc(route.environmentId)}/${enc(route.projectId)}/${route.tab}`;
      return route.threadId ? `${base}/${enc(route.threadId)}` : base;
    }
  }
}

export function navigate(route: Route, options?: { replace?: boolean }): void {
  if (options?.replace) window.location.replace(buildHash(route));
  else window.location.hash = buildHash(route);
}

/**
 * Where an old `#/t/` link goes: the agent's conversa once the shell knows its project, Painel when
 * the snapshot is ready and the thread is still unknown, and null (wait) before the snapshot.
 */
export function resolveThreadRoute(
  ref: ThreadRef,
  sidebar: {
    ready: boolean;
    projects: ReadonlyArray<{
      threads: ReadonlyArray<{ environmentId: EnvironmentId; id: ThreadId; projectId: ProjectId }>;
    }>;
  },
): Route | null {
  for (const { threads } of sidebar.projects) {
    const thread = threads.find(
      (t) => t.environmentId === ref.environmentId && t.id === ref.threadId,
    );
    if (thread) {
      return {
        name: "project",
        environmentId: thread.environmentId,
        projectId: thread.projectId,
        tab: "conversa",
        threadId: thread.id,
      };
    }
  }
  return sidebar.ready ? HOME : null;
}

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

// useSyncExternalStore needs a stable snapshot: the hash string, parsed per render.
export function useRoute(): Route {
  return parseHash(useSyncExternalStore(subscribe, () => window.location.hash));
}
