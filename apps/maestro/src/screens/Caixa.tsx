import * as DateTime from "effect/DateTime";
import { useEffect, useRef, useState } from "react";

import { ApprovalCard } from "~/components/ApprovalCard";
import { QuestionCard } from "~/components/QuestionCard";
import { StatusGlyph } from "~/components/parts";
import { useShortcuts } from "~/lib/keys";
import { cn } from "~/lib/utils";
import { respondToApproval, respondToUserInput } from "~/state/commands";
import { useInbox, type InboxEntry } from "~/state/inbox";
import { buildHash, navigate } from "~/router";
import type { ThreadRef } from "~/state/thread";

const NOT_RESUMABLE = "Não pode mais ser respondido";

const isDead = (entry: InboxEntry) =>
  entry.request.kind === "approval"
    ? entry.request.approval.responseCapability === "not_resumable"
    : entry.request.kind === "input" && entry.request.input.responseCapability === "not_resumable";

const createdAt = (entry: InboxEntry) =>
  entry.request.kind === "approval"
    ? entry.request.approval.createdAt
    : entry.request.kind === "input"
      ? entry.request.input.createdAt
      : null;

function summary(entry: InboxEntry): { text: string; kind: string } {
  const { request } = entry;
  if (request.kind === "approval") {
    const { detail, reason } = request.approval;
    return { text: (detail ?? reason ?? "Pedido de aprovação").split("\n")[0]!, kind: "Aprovação" };
  }
  if (request.kind === "input") {
    return { text: request.input.questions[0]?.question ?? "Pergunta", kind: "Pergunta" };
  }
  return { text: "Esperando você", kind: "Abrir conversa" };
}

function age(iso: string | null): string {
  if (!iso) return "";
  const minutes = Math.max(
    0,
    Math.round(
      (DateTime.toEpochMillis(DateTime.nowUnsafe()) -
        DateTime.toEpochMillis(DateTime.makeUnsafe(iso))) /
        60_000,
    ),
  );
  return minutes < 60 ? `há ${minutes} min` : `há ${Math.floor(minutes / 60)} h`;
}

const conversaHref = (entry: InboxEntry) =>
  buildHash({
    name: "project",
    environmentId: entry.environmentId,
    projectId: entry.projectId,
    tab: "conversa",
    threadId: entry.threadId,
  });

type Track = <R extends { readonly ok: boolean }>(answer: Promise<R>) => Promise<R>;

function Card({ entry, track }: { entry: InboxEntry; track: Track }) {
  const ref = { environmentId: entry.environmentId, threadId: entry.threadId };
  const { request } = entry;
  if (request.kind === "approval") {
    return (
      <ApprovalCard
        variant="page"
        approval={request.approval}
        onRespond={(decision) =>
          track(respondToApproval(ref, request.approval.requestId, decision))
        }
      />
    );
  }
  if (request.kind === "open" || request.input.responseMode === "message") {
    return (
      <div className="flex flex-col gap-2 rounded-xl px-4 py-3.5 ring-1 ring-amber/40">
        <p className="m-0 text-[13px]">
          {request.kind === "open"
            ? "Esperando: abra a conversa"
            : request.input.questions[0]?.question}
        </p>
        <a href={conversaHref(entry)} className="self-start text-[13px] text-accent-ink underline">
          {request.kind === "open" ? "Abrir a conversa" : "Responder na conversa"}
        </a>
      </div>
    );
  }
  const { input } = request;
  return (
    <fieldset
      disabled={input.responseCapability === "not_resumable"}
      className="m-0 min-w-0 border-0 p-0"
    >
      <QuestionCard
        variant="page"
        request={input}
        onSubmit={(answers) => track(respondToUserInput(ref, input.requestId, answers))}
      />
    </fieldset>
  );
}

export function Caixa({ selected }: { selected: ThreadRef | null }) {
  const inbox = useInbox();
  // Live requests first, the dead ones in their own group; j/k walk the list as shown.
  const entries = [...inbox.filter((e) => !isDead(e)), ...inbox.filter(isDead)];
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [resolvedElsewhere, setResolvedElsewhere] = useState(false);
  const previous = useRef<InboxEntry[]>([]);
  // Requests answered here, so their disappearance is not reported as "elsewhere".
  const answeredHere = useRef(new Set<string>());

  const forThread = (ref: Pick<InboxEntry, "environmentId" | "threadId">) =>
    entries.find((e) => e.environmentId === ref.environmentId && e.threadId === ref.threadId);
  const current =
    entries.find((e) => e.key === selectedKey) ?? (selected && forThread(selected)) ?? entries[0];

  // The route's agent (a link from Painel or the toolbar) selects that agent's oldest request.
  const routeId = selected ? `${selected.environmentId}:${selected.threadId}` : null;
  const [seenRoute, setSeenRoute] = useState(routeId);
  if (seenRoute !== routeId) {
    setSeenRoute(routeId);
    const target = selected && forThread(selected);
    if (target && current?.threadId !== target.threadId) setSelectedKey(target.key);
  }

  // R14: the selected request left the inbox; move to the next one and say so.
  const lastKey = useRef<string | null>(null);
  useEffect(() => {
    const keys = entries.map((e) => e.key);
    if (lastKey.current !== null && !keys.includes(lastKey.current)) {
      const gone = previous.current.find((e) => e.key === lastKey.current);
      const sameThread = gone?.request.kind === "open" ? forThread(gone) : undefined;
      if (sameThread) {
        // The thread's placeholder became its real request: keep it selected, say nothing.
        setSelectedKey(sameThread.key);
        lastKey.current = sameThread.key;
        previous.current = entries;
        return;
      }
      const next =
        entries[
          Math.min(
            previous.current.findIndex((e) => e.key === lastKey.current),
            entries.length - 1,
          )
        ];
      setSelectedKey(next?.key ?? null);
      setResolvedElsewhere(!answeredHere.current.delete(lastKey.current));
      navigate(
        {
          name: "caixa",
          ref: next ? { environmentId: next.environmentId, threadId: next.threadId } : null,
        },
        { replace: true },
      );
      lastKey.current = next?.key ?? null;
    } else {
      lastKey.current = current?.key ?? null;
    }
    previous.current = entries;
  });

  function move(step: number) {
    if (entries.length === 0) return;
    const at = current ? entries.indexOf(current) : 0;
    setSelectedKey(entries[(at + step + entries.length) % entries.length]!.key);
    setResolvedElsewhere(false);
  }

  useShortcuts((event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "j" || event.key === "ArrowDown") move(1);
    else if (event.key === "k" || event.key === "ArrowUp") move(-1);
    else return;
    event.preventDefault();
  });

  if (entries.length === 0) {
    return (
      <div className="grid h-full place-items-center px-8">
        <div className="flex flex-col items-center gap-2 text-center">
          <StatusGlyph status="done" />
          <h2 className="m-0 text-[15px] font-semibold">Nada esperando por você</h2>
          <p role="status" aria-live="polite" className="m-0 max-w-[40ch] text-fg-2">
            {resolvedElsewhere ? "Respondido em outro lugar. " : ""}
            Os agentes avisam aqui quando precisarem de você.
          </p>
        </div>
      </div>
    );
  }

  const groups = (list: InboxEntry[]) =>
    [...new Set(list.map((e) => `${e.environmentId}:${e.projectId}`))].map((id) => ({
      id,
      title: list.find((e) => `${e.environmentId}:${e.projectId}` === id)!.projectTitle,
      items: list.filter((e) => `${e.environmentId}:${e.projectId}` === id),
    }));
  const live = entries.filter((e) => !isDead(e));
  const dead = entries.filter(isDead);
  const optionId = (entry: InboxEntry) => `caixa-${entry.key}`;

  const renderGroup = (id: string, title: string, items: InboxEntry[]) => (
    <div key={id} role="group" aria-labelledby={`caixa-g-${id}`}>
      <h2 id={`caixa-g-${id}`} className="m-0 px-4 pt-4 pb-1 text-xs font-medium text-fg-3">
        {title}
      </h2>
      {items.map((entry) => {
        const { text, kind } = summary(entry);
        return (
          <div
            key={entry.key}
            id={optionId(entry)}
            role="option"
            aria-selected={entry === current}
            onClick={() => {
              setSelectedKey(entry.key);
              setResolvedElsewhere(false);
            }}
            className={cn(
              "flex cursor-default items-start gap-2.5 border-y border-line px-4 py-2.5",
              entry === current ? "bg-accent-wash" : "hover:bg-hover",
            )}
          >
            <span className="mt-1">
              <StatusGlyph status="waiting" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{text}</span>
              <span className="mt-0.5 block text-xs text-fg-3">
                {kind} · {entry.threadTitle}
                {age(createdAt(entry)) && ` · ${age(createdAt(entry))}`}
              </span>
            </span>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="flex h-full">
      <div className="w-[300px] shrink-0 overflow-y-auto border-r border-line">
        <div
          role="listbox"
          aria-label="Pedidos"
          tabIndex={0}
          aria-activedescendant={current ? optionId(current) : undefined}
          className="outline-offset-[-2px]"
        >
          {groups(live).map((g) => renderGroup(g.id, g.title, g.items))}
          {dead.length > 0 && renderGroup("dead", NOT_RESUMABLE, dead)}
        </div>
      </div>
      <div className="min-w-0 flex-1 overflow-y-auto p-6 scrollbar-gutter-both">
        <p role="status" aria-live="polite" className="m-0 mb-3 text-xs text-fg-3">
          {resolvedElsewhere ? "Respondido em outro lugar" : ""}
        </p>
        {current && (
          <div className="mx-auto flex max-w-[640px] flex-col gap-3">
            <h2 className="m-0 text-[15px] font-semibold">{current.threadTitle}</h2>
            <p className="m-0 text-xs text-fg-3">
              {current.projectTitle} · {current.model}
            </p>
            <Card
              key={current.key}
              entry={current}
              track={async (answer) => {
                const { key } = current;
                answeredHere.current.add(key);
                const result = await answer;
                if (!result.ok) answeredHere.current.delete(key);
                return result;
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
