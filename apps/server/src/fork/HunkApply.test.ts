import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import * as ServerConfig from "../config.ts";
import * as GitVcsDriver from "../vcs/GitVcsDriver.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import * as KnownWorkspaces from "../workspace/KnownWorkspaces.ts";
import * as HunkApply from "./HunkApply.ts";

const PREFIX = "t3-hunk-apply-";
const layerKnown = Layer.succeed(
  KnownWorkspaces.KnownWorkspaces,
  KnownWorkspaces.KnownWorkspaces.of({
    contains: (realPath) => Effect.succeed(realPath.includes(PREFIX)),
    assertContains: (cwd) =>
      cwd.includes(PREFIX)
        ? Effect.void
        : Effect.fail(new KnownWorkspaces.UnknownWorkspaceError({ cwd })),
  }),
);
const layerGit = GitVcsDriver.layer.pipe(
  Layer.provide(ServerConfig.layerTest(process.cwd(), { prefix: PREFIX })),
  Layer.provideMerge(VcsProcess.layer),
  Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
);
const layerTest = HunkApply.layerWithWorkspaces.pipe(
  Layer.provideMerge(layerKnown),
  Layer.provideMerge(layerGit),
);

const ONE_HUNK = [
  "diff --git a/f.txt b/f.txt",
  "--- a/f.txt",
  "+++ b/f.txt",
  "@@ -1,3 +1,3 @@",
  " one",
  "-two",
  "+TWO",
  " three",
].join("\n");

const setup = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const git = yield* GitVcsDriver.GitVcsDriver;
  const cwd = yield* fileSystem.makeTempDirectoryScoped({ prefix: PREFIX });
  const run = (...args: string[]) =>
    git.execute({ operation: "HunkApply.test", cwd, args, timeoutMs: 10_000 });
  yield* run("init", "-q");
  yield* run("config", "user.email", "t@example.com");
  yield* run("config", "user.name", "T");
  yield* run("config", "commit.gpgsign", "false");
  yield* fileSystem.writeFileString(path.join(cwd, "f.txt"), "one\ntwo\nthree\n");
  yield* run("add", ".");
  yield* run("commit", "-qm", "init");
  yield* fileSystem.writeFileString(path.join(cwd, "f.txt"), "one\nTWO\nthree\n");
  return { cwd, run, read: fileSystem.readFileString(path.join(cwd, "f.txt")) };
});

it.layer(layerTest)("HunkApply", (it) => {
  it.effect("stages a hunk into the index only", () =>
    Effect.gen(function* () {
      const { cwd, run } = yield* setup;
      const service = yield* HunkApply.HunkApply;
      yield* service.apply({ cwd, patch: ONE_HUNK, mode: "stage" });
      assert.include((yield* run("diff", "--cached")).stdout, "+TWO");
      assert.equal((yield* run("diff")).stdout, "");
    }),
  );

  it.effect("reverts a hunk in the working tree", () =>
    Effect.gen(function* () {
      const { cwd, read } = yield* setup;
      const service = yield* HunkApply.HunkApply;
      yield* service.apply({ cwd, patch: ONE_HUNK, mode: "revert" });
      assert.equal(yield* read, "one\ntwo\nthree\n");
    }),
  );

  it.effect("fails with git's message when the check fails, and changes nothing", () =>
    Effect.gen(function* () {
      const { cwd, run, read } = yield* setup;
      const service = yield* HunkApply.HunkApply;
      const stale = ONE_HUNK.replace("+TWO", "+XXX");
      const error = yield* service.apply({ cwd, patch: stale, mode: "revert" }).pipe(Effect.flip);
      assert.equal(error._tag, "ForkHunkApplyError");
      assert.include(error.message, "patch does not apply");
      assert.equal(yield* read, "one\nTWO\nthree\n");
      assert.equal((yield* run("diff", "--cached")).stdout, "");
    }),
  );

  it.effect("refuses while a merge is in progress", () =>
    Effect.gen(function* () {
      const { cwd, run } = yield* setup;
      const service = yield* HunkApply.HunkApply;
      const head = (yield* run("rev-parse", "HEAD")).stdout.trim();
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      yield* fileSystem.writeFileString(path.join(cwd, ".git", "MERGE_HEAD"), `${head}\n`);
      const error = yield* service.apply({ cwd, patch: ONE_HUNK, mode: "stage" }).pipe(Effect.flip);
      assert.include(error.message, "mesclagem");
      assert.equal((yield* run("diff", "--cached")).stdout, "");
    }),
  );

  it.effect("refuses a folder the server does not track", () =>
    Effect.gen(function* () {
      const service = yield* HunkApply.HunkApply;
      const error = yield* service
        .apply({ cwd: "/", patch: ONE_HUNK, mode: "stage" })
        .pipe(Effect.flip);
      assert.include(error.message, "not a registered project");
    }),
  );
});
