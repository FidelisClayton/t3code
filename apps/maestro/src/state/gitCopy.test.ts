import type { VcsStatusResult } from "@t3tools/contracts/git";
import { describe, expect, it } from "vite-plus/test";

import { defaultBranchConfirmCopy, gitDisabledReason, type GitCopyContext } from "./gitCopy";

// A clean branch with one local commit and an upstream; each test overrides what it exercises.
const status = (patch: Partial<VcsStatusResult> = {}): VcsStatusResult =>
  ({
    isRepo: true,
    hasPrimaryRemote: true,
    isDefaultRef: false,
    refName: "feature/x",
    hasWorkingTreeChanges: false,
    hasUpstream: true,
    aheadCount: 1,
    behindCount: 0,
    pr: null,
    ...patch,
  }) as VcsStatusResult;

const ctx = (patch: Partial<GitCopyContext> = {}): GitCopyContext => ({
  status: status(),
  busy: false,
  agentRunning: false,
  hasOriginRemote: true,
  ...patch,
});

describe("gitDisabledReason", () => {
  it("explains an action in progress", () => {
    expect(gitDisabledReason("commit", ctx({ busy: true }))).toBe("Ação do git em andamento.");
  });
  it("explains a missing status", () => {
    expect(gitDisabledReason("commit", ctx({ status: null }))).toBe(
      "O status do git não está disponível.",
    );
  });
  it("explains a clean tree on commit", () => {
    expect(gitDisabledReason("commit", ctx())).toBe("Não há alterações para commitar.");
  });
  it("explains a detached HEAD", () => {
    expect(gitDisabledReason("push", ctx({ status: status({ refName: null }) }))).toBe(
      "Crie e faça checkout de um branch antes de enviar ou abrir um PR.",
    );
  });
  it("explains nothing to push", () => {
    expect(gitDisabledReason("push", ctx({ status: status({ aheadCount: 0 }) }))).toBe(
      "Não há commits locais para enviar.",
    );
  });
  it("explains an open PR on create", () => {
    const pr = { number: 1, state: "open" } as VcsStatusResult["pr"];
    expect(gitDisabledReason("create_pr", ctx({ status: status({ pr }) }))).toBe(
      "Já existe um PR aberto para este branch.",
    );
  });
  it("explains a running agent first, before every other reason", () => {
    expect(gitDisabledReason("commit", ctx({ agentRunning: true, busy: true }))).toBe(
      "Há um agente trabalhando neste checkout. Aguarde ele terminar.",
    );
  });
});

describe("defaultBranchConfirmCopy", () => {
  it("names the branch and the action in pt-BR", () => {
    const copy = defaultBranchConfirmCopy("commit_push", "main");
    expect(copy.title).toContain("main");
    expect(copy.continueLabel).toBe("Commit e push");
  });
});
