import {
  FORK_NOT_IMPLEMENTED_MESSAGE,
  ForkSettingsHistoryError,
  type ForkSettingsChangesInput,
  type ForkSettingsChangesResult,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

export class SettingsHistory extends Context.Service<
  SettingsHistory,
  {
    readonly list: (
      input: ForkSettingsChangesInput,
    ) => Effect.Effect<ForkSettingsChangesResult, ForkSettingsHistoryError>;
  }
>()("t3/fork/SettingsHistory") {}

const make = Effect.succeed(
  SettingsHistory.of({
    list: Effect.fn("SettingsHistory.list")(function* (_input: ForkSettingsChangesInput) {
      return yield* new ForkSettingsHistoryError({ message: FORK_NOT_IMPLEMENTED_MESSAGE });
    }),
  }),
);

export const layer = Layer.effect(SettingsHistory, make);
