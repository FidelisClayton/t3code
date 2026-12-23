import * as NodeAssert from "node:assert/strict";
import { describe, it } from "vite-plus/test";

import { buildCodexAdditionalContext } from "./CodexDeveloperInstructions.ts";

describe("buildCodexAdditionalContext (fork)", () => {
  it("puts the chat markup and presentation sections in their own entries, once", () => {
    const context = buildCodexAdditionalContext(
      { model: "custom-model", modelName: "Custom 🦊 Model", reasoningEffort: "xhigh" },
      { browser: true, device: true },
    );
    NodeAssert.equal(context.t3_code_markdown?.kind, "application");
    NodeAssert.match(context.t3_code_markdown!.value, /## Chat components/);
    NodeAssert.match(context.t3_code_presentation_01!.value, /## Reader with ADHD/);
    NodeAssert.match(context.t3_code_presentation_02!.value, /## Response presentation/);
    NodeAssert.doesNotMatch(context.t3_code_runtime!.value, /## Chat components/);
    NodeAssert.equal(
      Object.values(context)
        .map((entry) => entry.value)
        .join("\n")
        .split("## Chat components").length,
      2,
    );
  });
});
