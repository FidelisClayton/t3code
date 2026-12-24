import { assert, describe, it } from "@effect/vitest";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { ThreadId } from "@t3tools/contracts/baseSchemas";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { ProjectionStoreV2 } from "../orchestration-v2/ProjectionStore.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as TextGeneration from "../textGeneration/TextGeneration.ts";
import * as ReplyDraft from "./ReplyDraft.ts";

const threadId = ThreadId.make("thread:reply-draft");
const modelSelection = { instanceId: "codex", model: "gpt-5.1-codex" };

function harness(options: { pending: boolean; reply?: string }) {
  const prompts: Array<string> = [];
  const store = {
    getThreadRecords: (_id: unknown, fields: ReadonlyArray<string>) =>
      Effect.succeed(
        fields.includes("runtimeRequests")
          ? {
              thread: { projectId: "project:x" },
              runtimeRequests: options.pending
                ? [{ id: "req-1", nodeId: "node-1", kind: "user_input", status: "pending" }]
                : [{ id: "req-0", nodeId: "node-0", kind: "user_input", status: "resolved" }],
            }
          : {
              thread: { projectId: "project:x" },
              turnItems: [
                {
                  type: "user_input_request",
                  requestId: "req-1",
                  questions: [
                    {
                      header: "Escopo",
                      question: "Posso remover o arquivo?",
                      options: [{ label: "Sim" }, { label: "Não" }],
                    },
                  ],
                },
              ],
              messages: [{ role: "user", text: "Limpe os arquivos antigos." }],
            },
      ),
  };
  const layer = ReplyDraft.layer.pipe(
    Layer.provide(
      Layer.mergeAll(
        Layer.succeed(ProjectionStoreV2, store as never),
        Layer.succeed(TextGeneration.TextGeneration, {
          generateTranscriptionPostProcessing: (input: { prompt: string }) => {
            prompts.push(input.prompt);
            return Effect.succeed({ transcription: options.reply ?? "  Sim, pode remover.  " });
          },
        } as never),
        Layer.succeed(ServerSettings.ServerSettingsService, {
          getSettings: Effect.succeed({
            textGenerationModelSelection: modelSelection,
            providerInstances: {},
            projectSettingsOverrides: {},
          }),
        } as never),
        NodeServices.layer,
      ),
    ),
  );
  return { layer, prompts };
}

describe("ReplyDraft", () => {
  it.effect("drafts a reply from the pending question and recent turns", () => {
    const { layer, prompts } = harness({ pending: true });
    return Effect.gen(function* () {
      const service = yield* ReplyDraft.ReplyDraft;
      const result = yield* service.generate({ threadId });
      assert.strictEqual(result.text, "Sim, pode remover.");
      assert.include(prompts[0]!, "Posso remover o arquivo?");
      assert.include(prompts[0]!, "user: Limpe os arquivos antigos.");
      assert.include(prompts[0]!, "language of the user's own messages");
    }).pipe(Effect.provide(layer));
  });

  it.effect("fails with a typed error when nothing is pending", () => {
    const { layer, prompts } = harness({ pending: false });
    return Effect.gen(function* () {
      const service = yield* ReplyDraft.ReplyDraft;
      const error = yield* Effect.flip(service.generate({ threadId }));
      assert.strictEqual(error._tag, "ForkReplyDraftError");
      assert.include(error.message, "no pending");
      assert.strictEqual(prompts.length, 0);
    }).pipe(Effect.provide(layer));
  });
});

describe("formatHistory", () => {
  it("keeps the newest messages within the character budget", () => {
    const messages = Array.from({ length: 30 }, (_, index) => ({
      role: "user" as const,
      text: `${index}`.padEnd(1_000, "x"),
    }));
    const text = ReplyDraft.formatHistory(messages);
    assert.isAtMost(text.length, 6_000 + 200);
    assert.include(text, "user: 29x");
    assert.notInclude(text, "user: 0x");
  });
});
