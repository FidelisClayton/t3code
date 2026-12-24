import type {
  ForkListInstructionsResult,
  ForkReadInstructionResult,
} from "@t3tools/contracts/forkOrchestrationV2";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import { useEffect, useState } from "react";

import { Markdown } from "~/components/Markdown";
import { cn } from "~/lib/utils";
import type { CommandResult } from "~/state/commands";
import { listInstructions, readInstruction } from "~/state/fork";
import { useSettingsEnvironment } from "~/state/settings";
import { useSidebar } from "~/state/shell";
import { Card, CardHead, Chip, ErrorLine, PageHead, plural } from "./ui";

type InstructionFile = ForkListInstructionsResult["files"][number];
type Load<T> = { readonly key: string; readonly result: CommandResult<T> };

export interface MemoriaThread {
  readonly id: ThreadId;
  readonly title: string;
  readonly projectTitle: string;
}

const SCOPES = [
  { scope: "folder", title: "Da pasta" },
  { scope: "repo", title: "Do repositório" },
  { scope: "user", title: "Do usuário" },
] as const;

const WHEN = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
const sizeLabel = (bytes: number) =>
  bytes < 1024
    ? `${bytes} B`
    : `${(bytes / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} KB`;
const splitPath = (path: string) => {
  const cut = path.lastIndexOf("/");
  return { dir: path.slice(0, cut), name: path.slice(cut + 1) };
};

export function MemoriaView({
  threads,
  threadId,
  onThread,
  files,
  openPath,
  onOpen,
  content,
}: {
  threads: ReadonlyArray<MemoriaThread>;
  threadId: ThreadId | null;
  onThread: (id: ThreadId) => void;
  /** Null while loading. */
  files: CommandResult<ForkListInstructionsResult> | null;
  openPath: string | null;
  onOpen: (path: string) => void;
  /** Null while loading. */
  content: CommandResult<ForkReadInstructionResult> | null;
}) {
  return (
    <>
      <PageHead
        title="Memória"
        lead="Arquivos CLAUDE.md e AGENTS.md que os agentes leem na conversa escolhida."
      />
      {threads.length === 0 ? (
        <p className="text-fg-2">
          Nenhuma conversa ainda. Abra uma para ver seus arquivos de instrução.
        </p>
      ) : (
        <label className="flex items-center gap-2 text-[13px] text-fg-2">
          Conversa
          <select
            value={threadId ?? ""}
            onChange={(event) => onThread(event.target.value as ThreadId)}
            className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-fg focus-visible:outline-2 focus-visible:outline-ring"
          >
            {[...new Set(threads.map((thread) => thread.projectTitle))].map((project) => (
              <optgroup key={project} label={project}>
                {threads
                  .filter((thread) => thread.projectTitle === project)
                  .map((thread) => (
                    <option key={thread.id} value={thread.id}>
                      {thread.title}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
      )}
      {threadId === null ? null : files === null ? (
        <p className="text-fg-2">Procurando arquivos…</p>
      ) : !files.ok ? (
        <ErrorLine>{files.error}</ErrorLine>
      ) : files.value.files.length === 0 ? (
        <p className="text-fg-2">Nenhum arquivo de instrução encontrado para esta conversa.</p>
      ) : (
        SCOPES.map(({ scope, title }) => {
          const group = files.value.files.filter((file) => file.scope === scope);
          if (group.length === 0) return null;
          return (
            <Card key={scope}>
              <CardHead title={title} meta={plural(group.length, "arquivo", "arquivos")} />
              <ul>
                {group.map((file) => (
                  <FileRow
                    key={file.path}
                    file={file}
                    open={file.path === openPath}
                    onOpen={onOpen}
                  />
                ))}
              </ul>
            </Card>
          );
        })
      )}
      {openPath === null ? null : (
        <Card>
          <CardHead title={splitPath(openPath).name} meta={openPath} />
          <div className="max-h-[28rem] overflow-auto px-3.5 pbe-3 [&>div]:text-[13px] [&_div_h1]:text-sm [&_div_h2]:text-[13px] [&_div_h3]:text-[13px]">
            {content === null ? (
              <p className="text-fg-2">Carregando…</p>
            ) : !content.ok ? (
              <ErrorLine>{content.error}</ErrorLine>
            ) : content.value.content === "" ? (
              <p className="text-fg-2">Arquivo vazio.</p>
            ) : (
              <>
                {content.value.truncated ? (
                  <p className="text-xs text-amber-ink">Arquivo truncado em 256 KB.</p>
                ) : null}
                <Markdown text={content.value.content} />
              </>
            )}
          </div>
        </Card>
      )}
    </>
  );
}

function FileRow({
  file,
  open,
  onOpen,
}: {
  file: InstructionFile;
  open: boolean;
  onOpen: (path: string) => void;
}) {
  const { dir, name } = splitPath(file.path);
  return (
    <li className="border-bs border-line first:border-bs-0">
      <button
        type="button"
        aria-pressed={open}
        onClick={() => onOpen(file.path)}
        className={cn(
          "flex min-h-11 w-full items-center gap-3 px-3.5 py-1.5 text-start outline-offset-[-2px] focus-visible:outline-2 focus-visible:outline-ring active:bg-hover [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover",
          open && "bg-accent-wash",
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium text-fg">{name}</span>
          <span className="block truncate text-left text-xs text-fg-3" dir="rtl">
            <bdi>{dir}</bdi>
          </span>
        </span>
        <Chip>{sizeLabel(file.sizeBytes)}</Chip>
        <span className="text-xs text-fg-3 tabular-nums">{WHEN.format(file.mtimeMs)}</span>
      </button>
    </li>
  );
}

export function Memoria() {
  const environmentId = useSettingsEnvironment();
  const { projects } = useSidebar();
  const threads = projects
    .flatMap(({ project, threads }) =>
      threads
        .filter((thread) => thread.environmentId === environmentId)
        .map((thread) => ({
          id: thread.id,
          title: thread.title,
          projectTitle: project.title,
          at: thread.latestActivityAt,
        })),
    )
    .toSorted((a, b) => b.at.localeCompare(a.at));
  const [picked, setPicked] = useState<ThreadId | null>(null);
  const threadId = picked ?? threads[0]?.id ?? null;
  const [opened, setOpened] = useState<{ threadId: ThreadId; path: string } | null>(null);
  const [files, setFiles] = useState<Load<ForkListInstructionsResult> | null>(null);
  const [text, setText] = useState<Load<ForkReadInstructionResult> | null>(null);

  const openPath = opened !== null && opened.threadId === threadId ? opened.path : null;
  useEffect(() => {
    if (environmentId === null || threadId === null) return;
    let live = true;
    void listInstructions(environmentId, { threadId }).then((result) => {
      if (live) setFiles({ key: threadId, result });
    });
    return () => {
      live = false;
    };
  }, [environmentId, threadId]);
  useEffect(() => {
    if (environmentId === null || threadId === null || openPath === null) return;
    let live = true;
    void readInstruction(environmentId, { threadId, path: openPath }).then((result) => {
      if (live) setText({ key: `${threadId}\u0000${openPath}`, result });
    });
    return () => {
      live = false;
    };
  }, [environmentId, threadId, openPath]);

  const fresh = <T,>(load: Load<T> | null, key: string) => (load?.key === key ? load.result : null);
  return (
    <MemoriaView
      threads={threads}
      threadId={threadId}
      onThread={setPicked}
      files={fresh(files, threadId ?? "")}
      openPath={openPath}
      onOpen={(path) => threadId !== null && setOpened({ threadId, path })}
      content={fresh(text, `${threadId}\u0000${openPath}`)}
    />
  );
}
