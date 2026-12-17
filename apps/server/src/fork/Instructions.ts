import {
  FORK_NOT_IMPLEMENTED_MESSAGE,
  ForkInstructionsError,
  type ForkListInstructionsInput,
  type ForkListInstructionsResult,
  type ForkReadInstructionInput,
  type ForkReadInstructionResult,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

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

const make = Effect.succeed(
  Instructions.of({
    list: Effect.fn("Instructions.list")(function* (_input: ForkListInstructionsInput) {
      return yield* new ForkInstructionsError({ message: FORK_NOT_IMPLEMENTED_MESSAGE });
    }),
    read: Effect.fn("Instructions.read")(function* (_input: ForkReadInstructionInput) {
      return yield* new ForkInstructionsError({ message: FORK_NOT_IMPLEMENTED_MESSAGE });
    }),
  }),
);

export const layer = Layer.effect(Instructions, make);
