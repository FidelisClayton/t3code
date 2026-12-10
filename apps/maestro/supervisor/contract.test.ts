import { assert, it } from "@effect/vitest";

import { agentFingerprint, tarefaFingerprint } from "./contract.ts";

const shell = {
  activityRunStatus: "running",
  latestRunId: "run-1",
  pendingRuntimeRequest: null,
  planProgress: { current: "Passo 1" },
  updatedAt: 1,
};

it("agent fingerprint follows the request id and ignores updatedAt", () => {
  const later = { ...shell, updatedAt: 2 };
  assert.strictEqual(agentFingerprint(shell), agentFingerprint(later));
  assert.notStrictEqual(
    agentFingerprint(shell),
    agentFingerprint({ ...shell, pendingRuntimeRequest: { id: "req-1" } }),
  );
});

it("tarefa fingerprint changes with the count per status, not the order", () => {
  assert.strictEqual(
    tarefaFingerprint("running", ["running", "waiting"]),
    tarefaFingerprint("running", ["waiting", "running"]),
  );
  assert.notStrictEqual(
    tarefaFingerprint("running", ["running", "waiting"]),
    tarefaFingerprint("running", ["running", "running"]),
  );
});
