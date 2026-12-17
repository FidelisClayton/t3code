import { describe, expect, it } from "vite-plus/test";

import { type CheckStep, runChecks } from "./diagnostics";

const ok = (id: CheckStep["id"]): CheckStep => ({
  id,
  run: async () => ({ status: "ok", detail: "ok" }),
});

describe("runChecks", () => {
  it("skips every step after the first failure and times the ones that ran", async () => {
    let clock = 0;
    const steps: CheckStep[] = [
      ok("auth"),
      { id: "socket", run: async () => Promise.reject(new Error("sem socket")) },
      ok("sync"),
    ];
    const results = await runChecks(
      steps,
      () => undefined,
      () => (clock += 10),
    );
    expect(results.map((r) => r.status)).toEqual(["ok", "fail", "skipped"]);
    expect(results[0]!.ms).toBe(10);
    expect(results[1]!.detail).toBe("sem socket");
    expect(results[2]!.ms).toBeNull();
  });

  it("keeps going after a warning and leaves untimed steps without latency", async () => {
    const steps: CheckStep[] = [
      {
        id: "providers",
        run: async () => ({ status: "warn", detail: "1 com aviso", timed: false }),
      },
      ok("processes"),
    ];
    const seen: string[] = [];
    const results = await runChecks(steps, (r) => seen.push(r.map((x) => x.status).join()));
    expect(results.map((r) => r.status)).toEqual(["warn", "ok"]);
    expect(results[0]!.ms).toBeNull();
    expect(seen[0]).toBe("running,pending");
  });
});
