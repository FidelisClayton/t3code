import {
  ForkHunkApplyError,
  type ForkApplyHunkInput,
  type ForkApplyHunkResult,
} from "@t3tools/contracts/forkOrchestrationV2";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import * as ProjectStore from "../orchestration-v2/ProjectStore.ts";
import * as GitVcsDriver from "../vcs/GitVcsDriver.ts";
import * as KnownWorkspaces from "../workspace/KnownWorkspaces.ts";

export class HunkApply extends Context.Service<
  HunkApply,
  {
    readonly apply: (
      input: ForkApplyHunkInput,
    ) => Effect.Effect<ForkApplyHunkResult, ForkHunkApplyError>;
  }
>()("t3/fork/HunkApply") {}

// Paths inside the git dir that exist while one of these operations waits for the user.
const IN_PROGRESS = [
  ["MERGE_HEAD", "uma mesclagem"],
  ["rebase-merge", "um rebase"],
  ["rebase-apply", "um rebase"],
  ["CHERRY_PICK_HEAD", "um cherry-pick"],
] as const;

const make = Effect.gen(function* () {
  const git = yield* GitVcsDriver.GitVcsDriver;
  const known = yield* KnownWorkspaces.KnownWorkspaces;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const fail = (message: string) => new ForkHunkApplyError({ message });
  const run = (cwd: string, args: ReadonlyArray<string>, stdin?: string) =>
    git
      .execute({
        operation: "HunkApply.git",
        cwd,
        args,
        ...(stdin === undefined ? {} : { stdin }),
        allowNonZeroExit: true,
        timeoutMs: 15_000,
      })
      .pipe(Effect.mapError((cause) => fail(cause.message)));

  const apply: HunkApply["Service"]["apply"] = Effect.fn("HunkApply.apply")(function* (input) {
    yield* known.assertContains(input.cwd).pipe(Effect.mapError((cause) => fail(cause.message)));

    for (const [name, label] of IN_PROGRESS) {
      const located = yield* run(input.cwd, ["rev-parse", "--git-path", name]);
      if (located.exitCode !== 0)
        return yield* fail(located.stderr.trim() || "Não é um repositório git.");
      const present = yield* fileSystem
        .exists(path.resolve(input.cwd, located.stdout.trim()))
        .pipe(Effect.orElseSucceed(() => false));
      if (present) return yield* fail(`Há ${label} em andamento. Conclua ou cancele antes.`);
    }

    const flags = input.mode === "stage" ? ["--cached"] : ["-R"];
    const patch = input.patch.endsWith("\n") ? input.patch : `${input.patch}\n`;
    for (const extra of [["--check"], []]) {
      const result = yield* run(input.cwd, ["apply", ...flags, ...extra, "-"], patch);
      if (result.exitCode !== 0) {
        return yield* fail(result.stderr.trim() || result.stdout.trim() || "git apply falhou.");
      }
    }
    return { ok: true } as const;
  });

  return HunkApply.of({ apply });
});

/** `layerWithWorkspaces` lets a test supply its own KnownWorkspaces and git driver. */
export const layerWithWorkspaces = Layer.effect(HunkApply, make);
// Built here as server.ts builds it, so the shared fork layer asks its host for nothing new.
export const layer = layerWithWorkspaces.pipe(
  Layer.provide(KnownWorkspaces.layer.pipe(Layer.provide(ProjectStore.layer))),
  Layer.provide(GitVcsDriver.layer),
);
