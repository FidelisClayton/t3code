import { useAtomValue } from "@effect/atom-react";
import { enabledEnvironmentIds } from "@t3tools/client-runtime/state/connections";
import type { ForkSettingsChangesResult } from "@t3tools/contracts/forkOrchestrationV2";
import { useEffect, useState } from "react";

import { cn } from "~/lib/utils";
import { environmentCatalog } from "~/state/atoms";
import { loadSettingsChanges } from "~/state/fork";
import { RUNTIME_MODE_LABELS } from "~/state/providers";
import { useClientSessions } from "~/state/settings";
import { Card, Changed, ErrorLine, PageHead } from "./ui";

type Change = ForkSettingsChangesResult["changes"][number];

const when = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "medium" });

const KEY_LABEL: Record<string, string> = {
  defaultRuntimeMode: "Permissões padrão",
  disabledSkills: "Skills desativadas",
  mcpServers: "Servidores MCP",
};

const SUBJECT_LABEL: Record<string, string> = { "one-time-token": "Pareamento" };

const MODE_LABEL: Record<string, string> = RUNTIME_MODE_LABELS;

/** Mapped values are words; anything else stays as the server stored it, in mono. */
const readable = (key: string, value: unknown) => {
  if (key === "defaultRuntimeMode" && typeof value === "string" && value in MODE_LABEL)
    return { text: MODE_LABEL[value] ?? value, mapped: true };
  if (typeof value === "string") return { text: value, mapped: false };
  if (typeof value === "boolean") return { text: value ? "sim" : "não", mapped: true };
  return { text: JSON.stringify(value), mapped: false };
};

/** One save writes one row per key with the same time and session; show them as one entry. */
const groupBySave = (changes: ReadonlyArray<Change>, currentSessionId: string | undefined) => {
  const saves: Array<{ id: string; at: string; who: string; changes: Array<Change> }> = [];
  for (const change of changes) {
    const last = saves.at(-1);
    if (last?.at === change.at && last.id === (change.sessionId ?? "")) last.changes.push(change);
    else
      saves.push({
        id: change.sessionId ?? "",
        at: change.at,
        who:
          SUBJECT_LABEL[change.subject ?? ""] ??
          change.subject ??
          (currentSessionId !== undefined && change.sessionId === currentSessionId
            ? "Este dispositivo"
            : "Outro dispositivo"),
        changes: [change],
      });
  }
  return saves;
};

function Values({ changes }: { changes: ReadonlyArray<Change> }) {
  const stored = changes.filter((change) => change.newValue !== null);
  if (stored.length === 0) return null;
  return (
    <dl className="m-0 mbs-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
      {stored.map((change) => {
        const after = readable(change.key, change.newValue);
        const before = change.oldValue === null ? null : readable(change.key, change.oldValue);
        return (
          <div key={change.key} className="contents">
            <dt className="text-fg-3">{KEY_LABEL[change.key] ?? change.key}</dt>
            <dd className={cn("m-0 min-w-0 break-words text-fg-2", !after.mapped && "font-mono")}>
              {before === null ? after.text : <Changed before={before.text} after={after.text} />}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

export function Historico() {
  const catalog = useAtomValue(environmentCatalog.catalogValueAtom);
  const environmentId = enabledEnvironmentIds(catalog).next().value ?? null;
  const [state, setState] = useState<
    | { status: "loading" }
    | { status: "error"; message: string }
    | { status: "ok"; changes: ReadonlyArray<Change> }
  >({ status: "loading" });

  useEffect(() => {
    if (environmentId === null) return;
    let current = true;
    void loadSettingsChanges(environmentId, { limit: 200 }).then((result) => {
      if (!current) return;
      setState(
        result.ok
          ? { status: "ok", changes: result.value.changes }
          : { status: "error", message: result.error },
      );
    });
    return () => {
      current = false;
    };
  }, [environmentId]);

  const currentSessionId = useClientSessions(environmentId)?.find(
    (session) => session.current,
  )?.sessionId;
  const saves = state.status === "ok" ? groupBySave(state.changes, currentSessionId) : [];

  return (
    <>
      <PageHead
        title="Histórico de ajustes"
        lead="Quem mudou as configurações do servidor e quando. Valores sensíveis nunca são guardados."
      />
      {environmentId === null ? (
        <p className="text-fg-2">Nenhum servidor pareado.</p>
      ) : state.status === "loading" ? (
        <p className="text-fg-3" role="status">
          Carregando…
        </p>
      ) : state.status === "error" ? (
        <ErrorLine>{state.message}</ErrorLine>
      ) : saves.length === 0 ? (
        <p className="text-fg-2">Nenhum ajuste registrado ainda.</p>
      ) : (
        <Card>
          <ol className="m-0 list-none p-0" aria-label="Ajustes">
            {saves.map((save, index) => (
              <li
                key={`${save.at}-${save.id}`}
                className="border-bs border-line px-3.5 py-2.5 first:border-bs-0"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-[13px] font-medium text-fg">{save.who}</span>
                  <time dateTime={save.at} className="text-xs tabular-nums text-fg-3">
                    {when.format(Date.parse(save.at))}
                  </time>
                </div>
                {index === 0 ? (
                  <Values changes={save.changes} />
                ) : save.changes.some((change) => change.newValue !== null) ? (
                  <details className="mbs-1.5 text-xs text-fg-3">
                    <summary className="w-fit cursor-pointer rounded-sm outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring active:opacity-80">
                      Ver valores
                    </summary>
                    <Values changes={save.changes} />
                  </details>
                ) : null}
              </li>
            ))}
          </ol>
        </Card>
      )}
    </>
  );
}
