import { FilePen, Terminal, Wrench } from "lucide-react";
import { useState } from "react";

import { formatDuration } from "~/lib/format";
import { cn } from "~/lib/utils";
import { useActivityFeed } from "~/state/activity";
import {
  filterByThread,
  groupByDay,
  KIND_LABEL,
  type ActivityEntry,
  type ActivityKind,
} from "~/state/activityLog";
import { projectListAtom } from "~/state/shell";
import { useAtomValue } from "@effect/atom-react";
import * as DateTime from "effect/DateTime";

const ICON = { comandos: Terminal, edicoes: FilePen, ferramentas: Wrench } as const;
const KINDS = Object.keys(KIND_LABEL) as ActivityKind[];
const timeFormat = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });

const control =
  "h-7 rounded-md border border-line-strong bg-surface px-2 text-[13px] text-fg outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring";

function Chip({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "inline-flex h-7 cursor-default items-center gap-1.5 rounded-full border px-3 text-[13px] outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring active:scale-[0.97] motion-safe:transition-transform motion-safe:duration-150",
        pressed
          ? "border-accent/50 bg-accent-wash text-accent-ink"
          : "border-line-strong text-fg-2 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover",
      )}
    >
      {children}
    </button>
  );
}

function Row({ entry }: { entry: ActivityEntry }) {
  const Icon = ICON[entry.kind];
  return (
    <li className="grid grid-cols-[44px_28px_minmax(0,1fr)] items-center gap-3 border-bs border-line px-4 py-2 first:border-bs-0">
      <time
        dateTime={DateTime.formatIso(DateTime.makeUnsafe(entry.at))}
        className="text-xs text-fg-3 tabular-nums"
      >
        {timeFormat.format(entry.at)}
      </time>
      <span
        aria-label={KIND_LABEL[entry.kind]}
        role="img"
        className="grid size-7 place-items-center rounded-md bg-hover text-fg-2"
      >
        <Icon aria-hidden className="size-3.5" />
      </span>
      <div className="min-w-0">
        <p className="m-0 flex min-w-0 items-baseline gap-1.5">
          <span className="shrink-0">{entry.verb}</span>
          {entry.arg ? (
            <code className="truncate rounded bg-hover px-1.5 py-px font-mono text-xs">
              {entry.arg}
            </code>
          ) : null}
          {entry.delta ? (
            <span className="shrink-0 text-xs tabular-nums">
              <span className="text-working">+{entry.delta.additions}</span>{" "}
              <span className="text-del">−{entry.delta.deletions}</span>
            </span>
          ) : null}
        </p>
        <p className="m-0 flex min-w-0 gap-2 text-xs text-fg-3">
          {entry.failed ? <span className="shrink-0 font-medium text-del">Falhou</span> : null}
          <span className="truncate">{entry.thread.title}</span>
          {entry.durationMs !== null && entry.durationMs >= 1000 ? (
            <span className="shrink-0 tabular-nums">{formatDuration(entry.durationMs)}</span>
          ) : null}
        </p>
        {entry.failure ? <p className="m-0 truncate text-xs text-del">{entry.failure}</p> : null}
      </div>
    </li>
  );
}

export function AtividadeView({
  entries,
  kind,
  onKind,
  loading,
  error,
  more,
  onLoadMore,
  onRetry,
}: {
  entries: ReadonlyArray<ActivityEntry>;
  kind: ActivityKind | null;
  onKind: (kind: ActivityKind | null) => void;
  loading: boolean;
  error: string | null;
  more: boolean;
  onLoadMore: () => void;
  onRetry: () => void;
}) {
  const [thread, setThread] = useState<string | null>(null);
  const [now] = useState(() => DateTime.toEpochMillis(DateTime.nowUnsafe()));
  const threads = [...new Map(entries.map((e) => [e.thread.id, e.thread.title]))];
  const shown = filterByThread(entries, thread);

  return (
    <>
      <div role="group" aria-label="Filtros" className="flex flex-wrap items-center gap-2">
        <Chip pressed={kind === null} onClick={() => onKind(null)}>
          Tudo
        </Chip>
        {KINDS.map((k) => (
          <Chip key={k} pressed={kind === k} onClick={() => onKind(kind === k ? null : k)}>
            {KIND_LABEL[k]}
          </Chip>
        ))}
        <label className="ms-auto">
          <span className="sr-only">Thread</span>
          <select
            className={cn(control, "max-w-[240px]")}
            value={thread ?? ""}
            onChange={(event) => setThread(event.target.value || null)}
          >
            <option value="">Todas as threads</option>
            {threads.map(([id, title]) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>
        </label>
      </div>
      {shown.length === 0 && !loading && !error ? (
        <p className="m-0 text-fg-3">
          {entries.length === 0
            ? "Nenhum comando, edição ou chamada de ferramenta neste projeto."
            : "Nada com esses filtros nas ações carregadas."}
        </p>
      ) : (
        groupByDay(shown, now).map((group) => (
          <section key={group.label} aria-label={group.label} className="flex flex-col gap-1.5">
            <h2 className="m-0 text-xs font-semibold text-fg-2">{group.label}</h2>
            <ul className="m-0 list-none overflow-clip rounded-xl bg-surface p-0 ring-1 ring-line">
              {group.entries.map((entry) => (
                <Row key={entry.key} entry={entry} />
              ))}
            </ul>
          </section>
        ))
      )}
      {error ? (
        <p role="alert" className="m-0 flex items-center gap-2 text-del">
          {error}
          <button type="button" className={cn(control, "cursor-default")} onClick={onRetry}>
            Tentar de novo
          </button>
        </p>
      ) : null}
      {loading ? <p className="m-0 text-xs text-fg-3">Carregando…</p> : null}
      {more && !loading && !error ? (
        <button
          type="button"
          className={cn(control, "cursor-default self-start active:scale-[0.97]")}
          onClick={onLoadMore}
        >
          Carregar mais
        </button>
      ) : null}
    </>
  );
}

function Log({
  environmentId,
  projectId,
}: {
  environmentId: Parameters<typeof useActivityFeed>[0];
  projectId: Parameters<typeof useActivityFeed>[1];
}) {
  const [kind, setKind] = useState<ActivityKind | null>(null);
  const feed = useActivityFeed(environmentId, projectId, kind);
  return (
    <AtividadeView
      entries={feed.entries}
      kind={kind}
      onKind={setKind}
      loading={feed.loading}
      error={feed.error}
      more={feed.more}
      onLoadMore={feed.loadMore}
      onRetry={feed.retry}
    />
  );
}

export function Atividade() {
  const { projects } = useAtomValue(projectListAtom);
  const [picked, setPicked] = useState<string | null>(null);
  const keyOf = (p: (typeof projects)[number]) => `${p.environmentId}\u0000${p.id}`;
  const project = projects.find((p) => keyOf(p) === picked) ?? projects[0];

  return (
    <div className="h-full overflow-y-auto scrollbar-gutter-both">
      <div className="mx-auto flex max-w-[880px] flex-col gap-4 p-6">
        <header>
          <h1 className="m-0 text-lg font-semibold text-fg">Atividade</h1>
        </header>
        {projects.length > 1 ? (
          <label className="flex items-center gap-2 text-xs text-fg-2">
            Projeto
            <select
              className={control}
              value={project ? keyOf(project) : ""}
              onChange={(event) => setPicked(event.target.value)}
            >
              {projects.map((p) => (
                <option key={keyOf(p)} value={keyOf(p)}>
                  {p.title}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {project ? (
          <Log key={keyOf(project)} environmentId={project.environmentId} projectId={project.id} />
        ) : (
          <p className="m-0 text-fg-3">Nenhum projeto ainda.</p>
        )}
      </div>
    </div>
  );
}
