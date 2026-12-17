export type CheckId = "auth" | "socket" | "sync" | "config" | "providers" | "processes";

export type CheckStatus = "pending" | "running" | "ok" | "warn" | "fail" | "skipped";

export interface CheckResult {
  readonly id: CheckId;
  readonly status: CheckStatus;
  /** Client-timed; null when the check never ran or only read a value another check fetched. */
  readonly ms: number | null;
  readonly detail: string;
}

export interface CheckStep {
  readonly id: CheckId;
  /** Resolves to the outcome, or rejects with a reason. `timed: false` leaves the latency out. */
  readonly run: () => Promise<{ status: "ok" | "warn"; detail: string; timed?: boolean }>;
}

export const CHECK_LABEL: Record<CheckId, string> = {
  auth: "Pareamento e sessão",
  socket: "Conexão (socket)",
  sync: "Sincronização",
  config: "Configuração do servidor",
  providers: "Saúde dos provedores",
  processes: "Processos do servidor",
};

const message = (error: unknown) =>
  error instanceof Error && error.message ? error.message : "Sem resposta do servidor.";

/**
 * Runs the steps in order and reports every change. After a failure the rest are "skipped";
 * a "warn" is not a failure and later steps still run.
 */
export async function runChecks(
  steps: ReadonlyArray<CheckStep>,
  onChange: (results: ReadonlyArray<CheckResult>) => void,
  now: () => number = performance.now.bind(performance),
): Promise<ReadonlyArray<CheckResult>> {
  const results: CheckResult[] = steps.map(({ id }) => ({
    id,
    status: "pending",
    ms: null,
    detail: "",
  }));
  const publish = () => onChange([...results]);
  let failed = false;
  for (const [index, step] of steps.entries()) {
    if (failed) {
      results[index] = {
        id: step.id,
        status: "skipped",
        ms: null,
        detail: "Pulado: uma etapa anterior falhou.",
      };
      continue;
    }
    results[index] = { id: step.id, status: "running", ms: null, detail: "" };
    publish();
    const start = now();
    try {
      const outcome = await step.run();
      results[index] = {
        id: step.id,
        status: outcome.status,
        ms: outcome.timed === false ? null : Math.round(now() - start),
        detail: outcome.detail,
      };
    } catch (error) {
      failed = true;
      results[index] = {
        id: step.id,
        status: "fail",
        ms: Math.round(now() - start),
        detail: message(error),
      };
    }
    publish();
  }
  publish();
  return results;
}
