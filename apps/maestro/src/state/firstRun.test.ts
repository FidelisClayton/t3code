import { describe, expect, it } from "vite-plus/test";

import { deriveFirstRun, readDismissed } from "./firstRun";

describe("deriveFirstRun", () => {
  it("is incomplete with the next action as each subtitle", () => {
    const { steps, complete } = deriveFirstRun({
      paired: true,
      providers: 0,
      projects: 0,
      threads: 0,
    });
    expect(complete).toBe(false);
    expect(steps.map((s) => s.done)).toEqual([true, false, false, false]);
    expect(steps[1]!.subtitle).toBe("Instale e entre no Claude ou no Codex");
  });

  it("turns each subtitle into its result and completes", () => {
    const { steps, complete } = deriveFirstRun({
      paired: true,
      providers: 2,
      projects: 1,
      threads: 3,
    });
    expect(complete).toBe(true);
    expect(steps.map((s) => s.subtitle)).toEqual([
      "Conectado ao servidor",
      "2 provedores disponíveis",
      "1 projeto",
      "3 tarefas criadas",
    ]);
  });
});

describe("readDismissed", () => {
  it("reads the flag and survives a throwing storage", () => {
    expect(readDismissed({ getItem: () => "true" })).toBe(true);
    expect(readDismissed({ getItem: () => null })).toBe(false);
    expect(
      readDismissed({
        getItem: () => {
          throw new Error("blocked");
        },
      }),
    ).toBe(false);
  });
});
