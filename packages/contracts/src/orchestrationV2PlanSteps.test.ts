import { describe, expect, it } from "@effect/vitest";
import * as Schema from "effect/Schema";

import { OrchestrationV2AuthoredPlanSteps } from "./orchestrationV2.ts";

const decode = Schema.decodeUnknownSync(OrchestrationV2AuthoredPlanSteps);
const step = (id: string, parentId?: string) => ({
  id,
  text: id,
  status: "pending",
  ...(parentId === undefined ? {} : { parentId }),
});

describe("authored plan hierarchy", () => {
  it("preserves nested steps, including parents later in the list", () => {
    const steps = [step("child", "root"), step("leaf", "child"), step("root")];
    expect(decode(steps)).toEqual(steps);
  });

  it("keeps flat plans unchanged", () => {
    const steps = [step("one"), step("two")];
    expect(decode(steps)).toEqual(steps);
  });

  it.each([
    ["duplicate ids", [step("one"), step("one")]],
    ["missing parent", [step("one", "missing")]],
    ["self parent", [step("one", "one")]],
    ["parent cycle", [step("one", "two"), step("two", "three"), step("three", "one")]],
    ["empty parent", [step("one", " ")]],
  ])("rejects %s", (_name, steps) => {
    expect(() => decode(steps)).toThrow();
  });
});
