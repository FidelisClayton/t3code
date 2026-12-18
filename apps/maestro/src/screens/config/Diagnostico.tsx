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
import { Card, PageHead, Row } from "./ui";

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
    <>
      <PageHead
        title="Diagnóstico"
        lead="Cada etapa depende da anterior. Se uma falhar, as seguintes são puladas."
        action={
          <Button
            variant="outline"
            disabled={running || environmentId === null}
            onClick={() => void start()}
          >
            Rodar de novo
          </Button>
        }
      />
      {environmentId === null ? (
        <p className="text-fg-2">Nenhum servidor pareado. Pareie um para rodar as etapas.</p>
      ) : (
        <Card>
          <ol>
            {results.map((check) => {
              const { Icon, tone, label } = STATUS[check.status];
              return (
                <Row
                  key={check.id}
                  title={CHECK_LABEL[check.id]}
                  detail={
                    check.detail !== "" ? (
                      <span className={cn(check.status === "fail" && "text-del")}>
                        {check.detail}
                      </span>
                    ) : undefined
                  }
                  wrapDetail
                  leading={
                    <Icon aria-label={label} role="img" className={cn("size-4 shrink-0", tone)} />
                  }
                >
                  <span className="text-xs text-fg-3 tabular-nums">
                    {check.status === "skipped" ? (
                      "pulado"
                    ) : check.ms === null ? (
                      <>
                        <span aria-hidden>–</span>
                        <span className="sr-only">sem medida</span>
                      </>
                    ) : (
                      formatDuration(check.ms)
                    )}
                  </span>
                </Row>
              );
            })}
          </ol>
        </Card>
      )}
    </>
  );
}
