import {
  ForkInstructionsError,
  type ForkListInstructionsInput,
  type ForkListInstructionsResult,
  type ForkReadInstructionInput,
  type ForkReadInstructionResult,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as SqlClient from "effect/sql/SqlClient";
import * as NodeOS from "node:os";

type InstructionFile = ForkListInstructionsResult["files"][number];

// The wire schema caps content at 262144 characters; the marker must fit under it.
const MAX_BYTES = 262_144 - 64;
export const TRUNCATED_MARKER = "\n\n[… arquivo truncado em 256 KB]";
const PROJECT_FILES = [["CLAUDE.md"], ["CLAUDE.local.md"], ["AGENTS.md"], [".claude", "CLAUDE.md"]];

const nonNull = <T>(items: ReadonlyArray<T | null>) =>
  items.filter((item): item is T => item !== null);

/** Folders from `start` up to the first one that holds `.git`; just `start` when none does. */
const walkFolders = Effect.fn("Instructions.walkFolders")(function* (start: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const folders: Array<string> = [];
  for (let dir = start; ; dir = path.dirname(dir)) {
    folders.push(dir);
    if (yield* fileSystem.exists(path.join(dir, ".git")).pipe(Effect.orElseSucceed(() => false))) {
      return folders;
    }
    if (path.dirname(dir) === dir) return [start];
  }
});

/** Every instruction file the agent reads from `start`; the only paths `readInstructionFile` accepts. */
export const scanInstructions = Effect.fn("Instructions.scan")(function* (
  start: string,
  home: string = NodeOS.homedir(),
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const within = (root: string, target: string) =>
    target === root || target.startsWith(root + path.sep);
  const realOrNull = (target: string) =>
    fileSystem.realPath(target).pipe(Effect.orElseSucceed(() => null));

  const folders = yield* walkFolders(start);
  const projectRoots = nonNull(yield* Effect.forEach(folders, realOrNull));
  const userRoots = nonNull(
    yield* Effect.forEach([".claude", ".codex"], (name) => realOrNull(path.join(home, name))),
  );
  const candidates = [
    ...folders.flatMap((dir) =>
      PROJECT_FILES.map((parts) => ({
        path: path.join(dir, ...parts),
        scope: "project" as const,
        roots: projectRoots,
      })),
    ),
    { path: path.join(home, ".claude", "CLAUDE.md"), scope: "user" as const, roots: userRoots },
    { path: path.join(home, ".codex", "AGENTS.md"), scope: "user" as const, roots: userRoots },
  ];
  const found = yield* Effect.forEach(
    candidates,
    Effect.fnUntraced(function* ({ path: file, scope, roots }) {
      const real = yield* realOrNull(file);
      if (real === null || !roots.some((root) => within(root, real))) return null;
      const info = yield* fileSystem.stat(real).pipe(Effect.orElseSucceed(() => null));
      if (info === null || info.type !== "File") return null;
      return {
        path: file,
        scope,
        sizeBytes: Number(info.size),
        mtimeMs: Option.match(info.mtime, { onNone: () => 0, onSome: (date) => date.getTime() }),
      } satisfies InstructionFile;
    }),
    { concurrency: 8 },
  );
  return nonNull(found);
});

/** Content of a path the scan lists; null for anything else. */
export const readInstructionFile = Effect.fn("Instructions.readFile")(function* (
  start: string,
  target: string,
  home?: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const files = yield* scanInstructions(start, home);
  if (!files.some((file) => file.path === target)) return null;
  return yield* Effect.scoped(
    Effect.gen(function* () {
      const handle = yield* fileSystem.open(yield* fileSystem.realPath(target));
      const chunk = Option.getOrElse(
        yield* handle.readAlloc(MAX_BYTES + 1),
        () => new Uint8Array(),
      );
      const text = new TextDecoder().decode(chunk.subarray(0, MAX_BYTES));
      return chunk.length > MAX_BYTES ? text + TRUNCATED_MARKER : text;
    }),
  );
});

export class Instructions extends Context.Service<
  Instructions,
  {
    readonly list: (
      input: ForkListInstructionsInput,
    ) => Effect.Effect<ForkListInstructionsResult, ForkInstructionsError>;
    readonly read: (
      input: ForkReadInstructionInput,
    ) => Effect.Effect<ForkReadInstructionResult, ForkInstructionsError>;
  }
>()("t3/fork/Instructions") {}

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const context = yield* Effect.context<FileSystem.FileSystem | Path.Path>();
  const fail = (cause: unknown) => new ForkInstructionsError({ message: String(cause) });

  const folderOf = Effect.fn("Instructions.folderOf")(function* (threadId: string) {
    const rows = yield* sql<{ readonly folder: string | null }>`
      SELECT COALESCE(
        json_extract(t.payload_json, '$.worktreePath'),
        p.workspace_root
      ) AS folder
      FROM orchestration_v2_projection_threads t
      LEFT JOIN projection_projects p ON p.project_id = t.project_id
      WHERE t.thread_id = ${threadId}
    `.pipe(Effect.mapError(fail));
    const folder = rows[0]?.folder;
    if (!folder)
      return yield* new ForkInstructionsError({ message: "Pasta da conversa não encontrada" });
    return folder;
  });

  const list = Effect.fn("Instructions.list")(function* (input: ForkListInstructionsInput) {
    const folder = yield* folderOf(input.threadId);
    const files = yield* scanInstructions(folder).pipe(
      Effect.provideContext(context),
      Effect.mapError(fail),
    );
    return { files };
  });

  const read = Effect.fn("Instructions.read")(function* (input: ForkReadInstructionInput) {
    const folder = yield* folderOf(input.threadId);
    const content = yield* readInstructionFile(folder, input.path).pipe(
      Effect.provideContext(context),
      Effect.mapError(fail),
    );
    if (content === null) {
      return yield* new ForkInstructionsError({ message: "Arquivo fora da lista de instruções" });
    }
    return { content };
  });

  return Instructions.of({ list, read });
});

export const layer = Layer.effect(Instructions, make);
