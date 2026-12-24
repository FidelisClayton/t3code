import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import { buildHash, parseHash, resolveThreadRoute, type Route } from "./router";

const environmentId = EnvironmentId.make("env1");
const projectId = ProjectId.make("proj1");
const threadId = ThreadId.make("thr1");
const ref = { environmentId, threadId };

const routes: Route[] = [
  { name: "home" },
  { name: "caixa", ref: null },
  { name: "caixa", ref },
  { name: "project", environmentId, projectId, tab: "conversa", threadId: null },
  { name: "project", environmentId, projectId, tab: "plano", threadId },
  { name: "project", environmentId, projectId, tab: "revisao", threadId: null },
  { name: "project", environmentId, projectId, tab: "orquestracao", threadId },
  { name: "project", environmentId, projectId, tab: "orquestracao", threadId: null },
  { name: "project", environmentId, projectId, tab: "relatorio", threadId },
  { name: "thread", ref },
  { name: "config", page: "mcp" },
  { name: "config", page: "memoria" },
  { name: "config", page: "historico" },
  { name: "uso" },
  { name: "agendamentos" },
  { name: "atividade" },
];

describe("router", () => {
  it("builds the documented hashes", () => {
    expect(buildHash({ name: "home" })).toBe("#/");
    expect(buildHash({ name: "caixa", ref: null })).toBe("#/caixa");
    expect(buildHash({ name: "caixa", ref })).toBe("#/caixa/env1/thr1");
    expect(buildHash(routes[4]!)).toBe("#/p/env1/proj1/plano/thr1");
    expect(buildHash(routes[3]!)).toBe("#/p/env1/proj1/conversa");
    expect(buildHash(routes[6]!)).toBe("#/p/env1/proj1/orquestracao/thr1");
    expect(buildHash({ name: "thread", ref })).toBe("#/t/env1/thr1");
    expect(buildHash({ name: "config", page: "skills" })).toBe("#/config/skills");
    expect(buildHash({ name: "config", page: "historico" })).toBe("#/config/historico");
    expect(buildHash({ name: "uso" })).toBe("#/uso");
    expect(parseHash("#/config")).toEqual({ name: "config", page: "permissoes" });
    expect(parseHash("#/config/notificacoes")).toEqual({ name: "config", page: "permissoes" });
    expect(parseHash("#/config/nope")).toEqual({ name: "home" });
  });

  it("round-trips every route through build and parse", () => {
    for (const route of routes) expect(parseHash(buildHash(route))).toEqual(route);
    const odd: Route = {
      name: "caixa",
      ref: { environmentId: EnvironmentId.make("a/b"), threadId: ThreadId.make("c d") },
    };
    expect(parseHash(buildHash(odd))).toEqual(odd);
  });

  it("falls back to home for unknown hashes", () => {
    for (const hash of [
      "",
      "#",
      "#/",
      "#/x",
      "#/t/env1",
      "#/t//thr1",
      "#/t/a/b/c",
      "#/caixa/env1",
      "#/p/env1/proj1",
      "#/p/env1/proj1/outra",
      "#/p/env1/proj1/plano/thr1/extra",
    ]) {
      expect(parseHash(hash)).toEqual({ name: "home" });
    }
  });
});

describe("resolveThreadRoute", () => {
  const known = (ready: boolean) => ({
    ready,
    projects: ready
      ? [{ threads: [{ environmentId, id: threadId, projectId }] }]
      : [{ threads: [] }],
  });

  it("goes to the conversa route once the shell knows the thread's project", () => {
    expect(resolveThreadRoute(ref, known(true))).toEqual({
      name: "project",
      environmentId,
      projectId,
      tab: "conversa",
      threadId,
    });
  });

  it("waits while the snapshot has not arrived, then lands on the agent", () => {
    expect(resolveThreadRoute(ref, { ready: false, projects: [] })).toBeNull();
    expect(resolveThreadRoute(ref, known(true))).toMatchObject({ name: "project", threadId });
  });

  it("falls back to Painel when the snapshot is ready and the thread is unknown", () => {
    expect(resolveThreadRoute(ref, { ready: true, projects: [{ threads: [] }] })).toEqual({
      name: "home",
    });
  });
});
