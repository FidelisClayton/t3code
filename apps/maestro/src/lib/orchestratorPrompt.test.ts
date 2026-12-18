import { describe, expect, it } from "vite-plus/test";

import { orchestratorPrompt } from "./orchestratorPrompt";

describe("orchestratorPrompt", () => {
  const prompt = orchestratorPrompt("Migrar o painel\ncom testes");

  it("ends with the goal, verbatim", () => {
    expect(prompt.endsWith("Migrar o painel\ncom testes")).toBe(true);
  });

  it("names the delegation and plan tools", () => {
    for (const tool of ["delegate_task", "task_status", "task_cancel", "t3_plan_update"]) {
      expect(prompt).toContain(tool);
    }
  });

  it("has the no-news reply and the final report block", () => {
    expect(prompt).toContain("[sem novidade]");
    expect(prompt).toContain("```maestro-relatorio");
  });

  it("tells the agent to reply to Clayton in Portuguese", () => {
    expect(prompt).toMatch(/Portuguese/);
  });
});
