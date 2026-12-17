import {
  FORK_NOT_IMPLEMENTED_MESSAGE,
  ForkHunkApplyError,
  type ForkApplyHunkInput,
  type ForkApplyHunkResult,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

export class HunkApply extends Context.Service<
  HunkApply,
  {
    readonly apply: (
      input: ForkApplyHunkInput,
    ) => Effect.Effect<ForkApplyHunkResult, ForkHunkApplyError>;
  }
>()("t3/fork/HunkApply") {}

const make = Effect.succeed(
  HunkApply.of({
    apply: Effect.fn("HunkApply.apply")(function* (_input: ForkApplyHunkInput) {
      return yield* new ForkHunkApplyError({ message: FORK_NOT_IMPLEMENTED_MESSAGE });
    }),
  }),
);

export const layer = Layer.effect(HunkApply, make);
