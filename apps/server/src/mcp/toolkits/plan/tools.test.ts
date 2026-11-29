import { describe, expect, it } from "@effect/vitest";
import * as Schema from "effect/Schema";

import { PlanToolkit } from "./tools.ts";

const decode = Schema.decodeUnknownSync(PlanToolkit.tools.t3_plan_update.parametersSchema);
const step = (id: string, parentId?: string) => ({
  id,
  text: id,
  status: "pending",
  ...(parentId === undefined ? {} : { parentId }),
});

describe("t3_plan_update", () => {
  it("accepts native substeps with assignees", () => {
    const steps = [step("root"), { ...step("child", "root"), assignee: "child-thread" }];
    expect(decode({ steps })).toEqual({ steps });
  });

  it.each([
    [step("one"), step("one")],
    [step("one", "missing")],
    [step("one", "one")],
    [step("one", "two"), step("two", "one")],
  ])("rejects invalid parent links or duplicate ids: %j", (...steps) => {
    expect(() => decode({ steps })).toThrow();
  });
});
