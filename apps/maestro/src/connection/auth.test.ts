import { describe, expect, it, vi } from "vite-plus/test";

import { resolveAuth } from "./auth";

const SESSION_URL = "/api/auth/session";
const PAIR_URL = "/api/auth/browser-session";

function setup(input: { href: string; authenticated: boolean; reject?: boolean }) {
  const location = { href: input.href };
  vi.stubGlobal("window", {
    location,
    history: {
      state: null,
      replaceState: (_state: unknown, _title: string, url: string) => {
        location.href = new URL(url, location.href).toString();
      },
    },
  });
  const requests: Array<{ path: string; method: string; body: unknown }> = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const path = new URL(url, location.href).pathname;
    requests.push({
      path,
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    });
    if (path === SESSION_URL) return Response.json({ authenticated: input.authenticated });
    if (input.reject) {
      return Response.json(
        { _tag: "EnvironmentAuthInvalidError", reason: "invalid_credential" },
        { status: 401 },
      );
    }
    return Response.json({ authenticated: true });
  });
  return { location, requests };
}

describe("resolveAuth", () => {
  it("submits the pairing token once and removes it from the URL", async () => {
    const { location, requests } = setup({
      href: "http://maestro.test/pair#token=abc",
      authenticated: false,
    });
    expect(await resolveAuth()).toEqual({ status: "authenticated" });
    expect(requests.filter((request) => request.path === PAIR_URL)).toEqual([
      { path: PAIR_URL, method: "POST", body: { credential: "abc" } },
    ]);
    expect(location.href).toBe("http://maestro.test/");
  });

  it("reports unauthenticated without a token or session", async () => {
    const { requests } = setup({ href: "http://maestro.test/", authenticated: false });
    expect(await resolveAuth()).toEqual({ status: "unauthenticated" });
    expect(requests.map((request) => request.path)).toEqual([SESSION_URL]);
  });

  it("stays authenticated on reload without sending a pairing request", async () => {
    const { requests } = setup({ href: "http://maestro.test/", authenticated: true });
    expect(await resolveAuth()).toEqual({ status: "authenticated" });
    expect(requests.map((request) => request.path)).toEqual([SESSION_URL]);
  });

  it("surfaces the server rejection and keeps the token out of the URL", async () => {
    const { location } = setup({
      href: "http://maestro.test/pair#token=bad",
      authenticated: false,
      reject: true,
    });
    const state = await resolveAuth();
    expect(state).toMatchObject({ status: "unauthenticated" });
    expect(state.status === "unauthenticated" && state.error).toContain("invalid_credential");
    expect(location.href).not.toContain("bad");
  });
});
