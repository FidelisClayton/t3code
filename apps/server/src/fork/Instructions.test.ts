import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import { readInstructionFile, scanInstructions, TRUNCATED_MARKER } from "./Instructions.ts";

const fixture = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const base = yield* fileSystem.makeTempDirectoryScoped({ prefix: "instructions-" });
  const home = path.join(base, "home");
  const repo = path.join(base, "repo");
  const sub = path.join(repo, "packages", "app");
  yield* fileSystem.makeDirectory(path.join(home, ".claude"), { recursive: true });
  yield* fileSystem.makeDirectory(path.join(repo, ".git"), { recursive: true });
  yield* fileSystem.makeDirectory(path.join(sub, ".claude"), { recursive: true });
  yield* fileSystem.writeFileString(path.join(home, ".claude", "CLAUDE.md"), "user");
  yield* fileSystem.writeFileString(path.join(repo, "AGENTS.md"), "repo agents");
  yield* fileSystem.writeFileString(path.join(sub, ".claude", "CLAUDE.md"), "folder claude");
  yield* fileSystem.writeFileString(path.join(base, "CLAUDE.md"), "above the repo");
  yield* fileSystem.writeFileString(path.join(base, "secret.md"), "secret");
  return { fileSystem, path, base, home, repo, sub };
});

it.effect("walks up to the repo root and adds the user files, never going above", () =>
  Effect.scoped(
    Effect.gen(function* () {
      const { path, home, repo, sub } = yield* fixture;
      const files = yield* scanInstructions(sub, home);
      assert.deepStrictEqual(
        files.map((file) => [file.path, file.scope]),
        [
          [path.join(sub, ".claude", "CLAUDE.md"), "project"],
          [path.join(repo, "AGENTS.md"), "project"],
          [path.join(home, ".claude", "CLAUDE.md"), "user"],
        ],
      );
      assert.strictEqual(files[1]?.sizeBytes, "repo agents".length);
    }),
  ).pipe(Effect.provide(NodeServices.layer)),
);

it.effect("refuses a symlink that leaves the allowed roots", () =>
  Effect.scoped(
    Effect.gen(function* () {
      const { fileSystem, path, base, home, repo, sub } = yield* fixture;
      yield* fileSystem.symlink(path.join(base, "secret.md"), path.join(sub, "AGENTS.md"));
      yield* fileSystem.symlink(path.join(base, "secret.md"), path.join(repo, "CLAUDE.md"));
      const paths = (yield* scanInstructions(sub, home)).map((file) => file.path);
      assert.notInclude(paths, path.join(sub, "AGENTS.md"));
      assert.notInclude(paths, path.join(repo, "CLAUDE.md"));
      assert.isNull(yield* readInstructionFile(sub, path.join(sub, "AGENTS.md"), home));
    }),
  ).pipe(Effect.provide(NodeServices.layer)),
);

it.effect("reads a listed path and refuses an unlisted one", () =>
  Effect.scoped(
    Effect.gen(function* () {
      const { path, base, home, repo, sub } = yield* fixture;
      assert.strictEqual(
        yield* readInstructionFile(sub, path.join(repo, "AGENTS.md"), home),
        "repo agents",
      );
      assert.isNull(yield* readInstructionFile(sub, path.join(base, "secret.md"), home));
      assert.isNull(yield* readInstructionFile(sub, "/etc/passwd", home));
    }),
  ).pipe(Effect.provide(NodeServices.layer)),
);

it.effect("truncates a large file and says so", () =>
  Effect.scoped(
    Effect.gen(function* () {
      const { fileSystem, path, home, repo, sub } = yield* fixture;
      yield* fileSystem.writeFileString(path.join(repo, "CLAUDE.md"), "a".repeat(300_000));
      const content = yield* readInstructionFile(sub, path.join(repo, "CLAUDE.md"), home);
      assert.isTrue(content?.endsWith(TRUNCATED_MARKER));
      assert.isAtMost(content?.length ?? 0, 262_144);
    }),
  ).pipe(Effect.provide(NodeServices.layer)),
);
