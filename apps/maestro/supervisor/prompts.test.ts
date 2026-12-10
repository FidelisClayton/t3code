import { assert, it } from "@effect/vitest";

import {
  agentLinePrompt,
  recapPrompt,
  redact,
  requestContextPrompt,
  tarefaLinePrompt,
} from "./prompts.ts";

const base = {
  threadTitle: "Corrigir login",
  tarefaName: "Auth",
  status: "running",
  planStep: "Rodar testes",
  lastAssistantMessage: "Vou rodar os testes.",
};

it("a 3,000-character assistant message reaches the prompt as 1,500 characters", () => {
  const { prompt } = agentLinePrompt({ ...base, lastAssistantMessage: "a".repeat(3000) });
  assert.include(prompt, "a".repeat(1500));
  assert.notInclude(prompt, "a".repeat(1501));
});

it("request detail is cut at 500 characters", () => {
  const { prompt } = requestContextPrompt({
    ...base,
    requestKind: "approval",
    detail: "b".repeat(900),
  });
  assert.include(prompt, "b".repeat(500));
  assert.notInclude(prompt, "b".repeat(501));
});

it("secrets are replaced by a redaction marker, also in the cut part of a message", () => {
  const text = [
    "export OPENAI_API_KEY=sk-abc123def456ghi789",
    "token ghp_abcdefghijklmnopqrstuvwxyz0123456789",
    "curl -H 'Authorization: Bearer xyz.abc-123'",
    "aws AKIAIOSFODNN7EXAMPLE",
  ].join("\n");
  const out = redact(text);
  for (const secret of ["sk-abc123", "ghp_abcdef", "xyz.abc-123", "AKIAIOSFODNN7EXAMPLE"])
    assert.notInclude(out, secret);
  assert.include(out, "[redigido]");
  assert.notInclude(agentLinePrompt({ ...base, lastAssistantMessage: text }).prompt, "sk-abc123");
});

it("each prompt asks for pt-BR and carries its schema and limits", () => {
  const agent = agentLinePrompt(base);
  const tarefa = tarefaLinePrompt({
    tarefaName: "Auth",
    status: "running",
    agents: [{ title: "A", status: "running" }],
  });
  const request = requestContextPrompt({
    ...base,
    requestKind: "question",
    detail: "Posso apagar?",
  });
  const recap = recapPrompt({ eventLines: ["Agente A terminou"] });
  for (const p of [agent, tarefa, request, recap]) assert.include(p.prompt, "pt-BR");
  assert.include(agent.prompt, "90");
  assert.include(tarefa.prompt, "90");
  assert.include(request.prompt, "duas frases");
  assert.include(recap.prompt, "Agente A terminou");
  assert.strictEqual((agent.schema as { required: string[] }).required[0], "line");
});

it("the request-context prompt never asks Haiku to judge safety", () => {
  const { prompt } = requestContextPrompt({ ...base, requestKind: "approval", detail: "rm -rf /" });
  assert.include(prompt, "não julgue");
});
