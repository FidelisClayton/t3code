import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { buildHash, parseHash, type Route } from "./router";

const thread: Route = {
  name: "thread",
  ref: { environmentId: EnvironmentId.make("env1"), threadId: ThreadId.make("thr1") },
};

describe("router", () => {
  it("parses a thread hash into environment and thread ids", () => {
    expect(parseHash("#/t/env1/thr1")).toEqual(thread);
  });

  it("falls back to home for unknown hashes", () => {
    for (const hash of ["", "#", "#/", "#/x", "#/t/env1", "#/t//thr1", "#/t/a/b/c"]) {
      expect(parseHash(hash)).toEqual({ name: "home" });
    }
  });

  it("round-trips build and parse", () => {
    for (const route of [{ name: "home" } as Route, thread]) {
      expect(parseHash(buildHash(route))).toEqual(route);
    }
    const odd: Route = {
      name: "thread",
      ref: { environmentId: EnvironmentId.make("a/b"), threadId: ThreadId.make("c d") },
    };
    expect(parseHash(buildHash(odd))).toEqual(odd);
  });
});
