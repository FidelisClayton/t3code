import {
  FORK_NOT_IMPLEMENTED_MESSAGE,
  ForkActivityFeedError,
  type ForkActivityFeedInput,
  type ForkActivityFeedResult,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

export class ActivityFeed extends Context.Service<
  ActivityFeed,
  {
    readonly list: (
      input: ForkActivityFeedInput,
    ) => Effect.Effect<ForkActivityFeedResult, ForkActivityFeedError>;
  }
>()("t3/fork/ActivityFeed") {}

const make = Effect.succeed(
  ActivityFeed.of({
    list: Effect.fn("ActivityFeed.list")(function* (_input: ForkActivityFeedInput) {
      return yield* new ForkActivityFeedError({ message: FORK_NOT_IMPLEMENTED_MESSAGE });
    }),
  }),
);

export const layer = Layer.effect(ActivityFeed, make);
