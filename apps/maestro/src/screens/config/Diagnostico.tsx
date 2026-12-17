import { useAtomValue } from "@effect/atom-react";
import { enabledEnvironmentIds } from "@t3tools/client-runtime/state/connections";
import { CircleAlert, CircleCheck, CircleDot, CircleMinus, CircleX, Circle } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { formatDuration } from "~/lib/format";
import { cn } from "~/lib/utils";
import { environmentCatalog } from "~/state/atoms";
import { CHECK_LABEL, type CheckResult, type CheckStatus, runChecks } from "~/state/diagnostics";
import { serverChecks } from "~/state/serverChecks";

const STATUS: Record<CheckStatus, { Icon: typeof Circle; tone: string; label: string }> = {
  pending: { Icon: Circle, tone: "text-fg-3", label: "Aguardando" },
  running: { Icon: CircleDot, tone: "text-running", label: "Verificando" },
  ok: { Icon: CircleCheck, tone: "text-working", label: "Ok" },
  warn: { Icon: CircleAlert, tone: "text-amber-ink", label: "Aviso" },
  fail: { Icon: CircleX, tone: "text-del", label: "Falhou" },
  skipped: { Icon: CircleMinus, tone: "text-fg-3", label: "Pulado" },
};

export function Diagnostico() {
  const catalog = useAtomValue(environmentCatalog.catalogValueAtom);
  const environmentId = enabledEnvironmentIds(catalog).next().value ?? null;
  const [results, setResults] = useState<ReadonlyArray<CheckResult>>([]);
  const [running, setRunning] = useState(false);
  const run = useRef(0);

  const start = async () => {
    if (environmentId === null) return;
    const mine = ++run.current;
    setRunning(true);
    await runChecks(serverChecks(environmentId), (next) => {
      if (run.current === mine) setResults(next);
    });
    if (run.current === mine) setRunning(false);
  };

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect, react/exhaustive-effect-dependencies -- starts the server checks when the page opens or the server changes
    void start();
    return () => {
      run.current++;
    };
  }, [environmentId]);

  return (
    <section className="flex max-w-2xl flex-col gap-4 p-6" aria-labelledby="diagnostico-titulo">
      <header className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h1 id="diagnostico-titulo" className="m-0 text-lg font-semibold text-fg">
            Diagnóstico
          </h1>
          <p className="m-0 text-xs text-fg-3">
            Cada etapa depende da anterior. Se uma falhar, as seguintes são puladas.
          </p>
        </div>
        <Button
          variant="outline"
          disabled={running || environmentId === null}
          onClick={() => void start()}
        >
          Rodar de novo
        </Button>
      </header>
      {environmentId === null ? (
        <p className="m-0 text-sm text-fg-2">
          Nenhum servidor pareado. Pareie um para rodar as etapas.
        </p>
      ) : (
        <ol className="m-0 flex list-none flex-col divide-y divide-line rounded-lg border border-line bg-surface p-0">
          {results.map((check) => {
            const { Icon, tone, label } = STATUS[check.status];
            return (
              <li key={check.id} className="flex items-center gap-3 px-3.5 py-2.5">
                <Icon aria-label={label} role="img" className={cn("size-4 shrink-0", tone)} />
                <div className="min-w-0 flex-1">
                  <p className="m-0 text-[13px] font-medium text-fg">{CHECK_LABEL[check.id]}</p>
                  {check.detail !== "" && (
                    <p
                      className={cn(
                        "m-0 text-xs",
                        check.status === "fail" ? "text-del" : "text-fg-3",
                      )}
                    >
                      {check.detail}
                    </p>
                  )}
                </div>
                <span className="text-xs text-fg-3 tabular-nums">
                  {check.status === "skipped"
                    ? "pulado"
                    : check.ms === null
                      ? "sem medida"
                      : formatDuration(check.ms)}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
