import {
  FORK_NOT_IMPLEMENTED_MESSAGE,
  ForkReplyDraftError,
  type ForkGenerateReplyDraftInput,
  type ForkGenerateReplyDraftResult,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

export class ReplyDraft extends Context.Service<
  ReplyDraft,
  {
    readonly generate: (
      input: ForkGenerateReplyDraftInput,
    ) => Effect.Effect<ForkGenerateReplyDraftResult, ForkReplyDraftError>;
  }
>()("t3/fork/ReplyDraft") {}

const make = Effect.succeed(
  ReplyDraft.of({
    generate: Effect.fn("ReplyDraft.generate")(function* (_input: ForkGenerateReplyDraftInput) {
      return yield* new ForkReplyDraftError({ message: FORK_NOT_IMPLEMENTED_MESSAGE });
    }),
  }),
);

export const layer = Layer.effect(ReplyDraft, make);
