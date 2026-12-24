import type { VcsStatusResult } from "@t3tools/contracts/git";

// pt-BR text for Revisão. client-runtime's gitActions decides what is enabled; the words are here (R17).
// shortcut: PR only, no "MR" wording for GitLab, add it when a GitLab project shows up.

export type GitItem = "commit" | "push" | "create_pr" | "quick";

export interface GitCopyContext {
  readonly status: VcsStatusResult | null;
  /** A git action of this checkout is running. */
  readonly busy: boolean;
  /** Some agent is running in this checkout (KTD6). */
  readonly agentRunning: boolean;
  readonly hasOriginRemote: boolean;
}

/** Why the action is disabled, in the order the user can fix them. */
export function gitDisabledReason(item: GitItem, ctx: GitCopyContext): string {
  const { status } = ctx;
  if (ctx.agentRunning) return "Há um agente trabalhando neste checkout. Aguarde ele terminar.";
  if (ctx.busy) return "Ação do git em andamento.";
  if (status === null) return "O status do git não está disponível.";
  if (status.refName === null) {
    return "Crie e faça checkout de um branch antes de enviar ou abrir um PR.";
  }
  if (item === "commit") return "Não há alterações para commitar.";
  if (status.hasWorkingTreeChanges) return "Faça commit das alterações antes de enviar.";
  if (status.behindCount > 0) {
    return status.aheadCount > 0
      ? "O branch divergiu do upstream. Faça rebase ou merge antes."
      : "O branch está atrás do upstream. Atualize antes de enviar.";
  }
  if (!status.hasUpstream && !ctx.hasOriginRemote) {
    return 'Adicione um remoto "origin" antes de enviar ou criar um PR.';
  }
  if (item === "create_pr" && status.pr?.state === "open") {
    return "Já existe um PR aberto para este branch.";
  }
  if (item === "quick") return "O branch está em dia. Nada a fazer.";
  return "Não há commits locais para enviar.";
}

const ACTION_LABEL = {
  commit: "Commit",
  push: "Push",
  create_pr: "Criar PR",
  commit_push: "Commit e push",
  commit_push_pr: "Commit, push e PR",
} as const;

export type GitActionName = keyof typeof ACTION_LABEL;

export const gitActionLabel = (action: GitActionName): string => ACTION_LABEL[action];

export function defaultBranchConfirmCopy(
  action: GitActionName,
  branch: string,
): { readonly title: string; readonly description: string; readonly continueLabel: string } {
  return {
    title: `Enviar direto para ${branch}?`,
    description: `"${branch}" é o branch padrão. A ação "${ACTION_LABEL[action]}" muda o branch padrão diretamente.`,
    continueLabel: ACTION_LABEL[action],
  };
}

/** Shown when a default-branch action runs without the user's confirmation. */
export const DEFAULT_BRANCH_NEEDS_CONFIRMATION =
  "Esta ação muda o branch padrão e precisa de confirmação.";
