import {
  FORK_NOT_IMPLEMENTED_MESSAGE,
  ForkScheduledTaskExtrasError,
  type ForkScheduledTaskRunsInput,
  type ForkScheduledTaskRunsResult,
  type ForkScheduledTaskSkipNextInput,
  type ForkScheduledTaskSkipNextResult,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

export class ScheduledTaskExtras extends Context.Service<
  ScheduledTaskExtras,
  {
    readonly skipNext: (
      input: ForkScheduledTaskSkipNextInput,
    ) => Effect.Effect<ForkScheduledTaskSkipNextResult, ForkScheduledTaskExtrasError>;
    readonly runs: (
      input: ForkScheduledTaskRunsInput,
    ) => Effect.Effect<ForkScheduledTaskRunsResult, ForkScheduledTaskExtrasError>;
  }
>()("t3/fork/ScheduledTaskExtras") {}

const make = Effect.succeed(
  ScheduledTaskExtras.of({
    skipNext: Effect.fn("ScheduledTaskExtras.skipNext")(function* (
      _input: ForkScheduledTaskSkipNextInput,
    ) {
      return yield* new ForkScheduledTaskExtrasError({ message: FORK_NOT_IMPLEMENTED_MESSAGE });
    }),
    runs: Effect.fn("ScheduledTaskExtras.runs")(function* (_input: ForkScheduledTaskRunsInput) {
      return yield* new ForkScheduledTaskExtrasError({ message: FORK_NOT_IMPLEMENTED_MESSAGE });
    }),
  }),
);

export const layer = Layer.effect(ScheduledTaskExtras, make);
