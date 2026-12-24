import {
  ForkReplyDraftError,
  type ForkGenerateReplyDraftInput,
  type ForkGenerateReplyDraftResult,
} from "@t3tools/contracts/forkOrchestrationV2";
import {
  type OrchestrationV2ConversationMessage,
  type OrchestrationV2ProjectedTurnItem,
} from "@t3tools/contracts/orchestrationV2";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";

import { ProjectionStoreV2 } from "../orchestration-v2/ProjectionStore.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as TextGeneration from "../textGeneration/TextGeneration.ts";

const RECENT_MESSAGE_LIMIT = 12;
const HISTORY_CHAR_BUDGET = 6_000;
const MESSAGE_CHAR_CAP = 1_500;

type Role = OrchestrationV2ConversationMessage["role"];
type RequestItem = Extract<
  OrchestrationV2ProjectedTurnItem["item"],
  { type: "approval_request" | "user_input_request" }
>;

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text);

/** Newest messages first until the budget runs out, returned oldest first. */
export function formatHistory(messages: ReadonlyArray<{ role: Role; text: string }>): string {
  const lines: Array<string> = [];
  let used = 0;
  for (const message of messages.toReversed()) {
    const line = `${message.role}: ${clip(message.text.trim(), MESSAGE_CHAR_CAP)}`;
    if (used + line.length > HISTORY_CHAR_BUDGET && lines.length > 0) break;
    lines.push(line);
    used += line.length;
  }
  return lines.toReversed().join("\n\n");
}

function describeRequest(item: RequestItem): string {
  if (item.type === "approval_request") {
    const options = (item.options ?? []).map((option) => option.label).join(", ");
    return [
      `The agent asks for approval (${item.requestKind}).`,
      item.prompt && `Request: ${clip(item.prompt, MESSAGE_CHAR_CAP)}`,
      item.reason && `Reason: ${clip(item.reason, MESSAGE_CHAR_CAP)}`,
      options && `Options: ${options}`,
    ]
      .filter(Boolean)
      .join("\n");
  }
  const questions = item.questions
    .map((question) => {
      const options = question.options.map((option) => `- ${option.label}`).join("\n");
      return `${question.header}: ${question.question}${options ? `\n${options}` : ""}`;
    })
    .join("\n\n");
  return `The agent asks the user:\n${clip(questions, MESSAGE_CHAR_CAP)}`;
}

function buildReplyPrompt(request: string, history: string): string {
  return `You draft the user's reply to a coding agent that is waiting on them.
Write one short message, in first person as the user, in the language of the user's own messages in the conversation (the "user:" lines); if there are none, in the language of the pending request. Answer what the agent asks; do not add new tasks. Return only the reply text, no quotes or preamble.

<pending_request>
${request}
</pending_request>

<recent_conversation>
${history}
</recent_conversation>`;
}

export class ReplyDraft extends Context.Service<
  ReplyDraft,
  {
    readonly generate: (
      input: ForkGenerateReplyDraftInput,
    ) => Effect.Effect<ForkGenerateReplyDraftResult, ForkReplyDraftError>;
  }
>()("t3/fork/ReplyDraft") {}

const make = Effect.gen(function* () {
  const store = yield* ProjectionStoreV2;
  const textGeneration = yield* TextGeneration.TextGeneration;
  const settingsService = yield* ServerSettings.ServerSettingsService;
  const fileSystem = yield* FileSystem.FileSystem;

  const generate = Effect.fn("ReplyDraft.generate")(
    function* (input: ForkGenerateReplyDraftInput) {
      const requests = yield* store.getThreadRecords(input.threadId, ["runtimeRequests"]);
      const pending = requests.runtimeRequests.findLast(
        (request) =>
          request.status === "pending" &&
          request.kind !== "auth_refresh" &&
          request.kind !== "dynamic_tool_call",
      );
      if (!pending) {
        return yield* new ForkReplyDraftError({
          message: "This thread has no pending approval or question to answer.",
        });
      }
      const context = yield* store.getThreadRecords(input.threadId, ["turnItems", "messages"], {
        turnItemNodeIds: [pending.nodeId],
        recentMessageLimit: RECENT_MESSAGE_LIMIT,
      });
      const item = context.turnItems.findLast(
        (candidate): candidate is RequestItem =>
          (candidate.type === "approval_request" || candidate.type === "user_input_request") &&
          candidate.requestId === pending.id,
      );
      if (!item) {
        return yield* new ForkReplyDraftError({
          message: "The pending request has no details to draft a reply from.",
        });
      }
      const settings = resolveProjectSettings(
        yield* settingsService.getSettings,
        context.thread.projectId,
      ).settings;
      // Providers run in a working directory; a reply draft needs no checkout.
      const cwd = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-reply-draft-" });
      const generated = yield* textGeneration.generateTranscriptionPostProcessing({
        cwd,
        prompt: buildReplyPrompt(describeRequest(item), formatHistory(context.messages)),
        modelSelection: settings.textGenerationModelSelection,
      });
      const text = generated.transcription.trim();
      if (text.length === 0) {
        return yield* new ForkReplyDraftError({ message: "The model returned an empty draft." });
      }
      return { text };
    },
    Effect.scoped,
    Effect.mapError((error) =>
      error._tag === "ForkReplyDraftError"
        ? error
        : new ForkReplyDraftError({ message: error.message }),
    ),
  );

  return ReplyDraft.of({ generate });
});

export const layer = Layer.effect(ReplyDraft, make);
