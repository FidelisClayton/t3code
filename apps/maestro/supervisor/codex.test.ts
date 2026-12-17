import { assert, it } from "@effect/vitest";

import { buildCodexInvocation, parseCodexResult, parseSupervisorModel } from "./codex.ts";

const files = { schemaPath: "/t/schema.json", outputPath: "/t/out.json" };

it("the arguments isolate the call, pass the files and read the prompt from stdin", () => {
  const { args, stdin, cwd } = buildCodexInvocation("oi", {}, "gpt-6-luna", files);
  const at = (flag: string) => args[args.indexOf(flag) + 1];
  assert.strictEqual(args[0], "exec");
  for (const flag of [
    "--ignore-user-config",
    "--ignore-rules",
    "--ephemeral",
    "--skip-git-repo-check",
  ])
    assert.include(args, flag);
  assert.strictEqual(at("-s"), "read-only");
  assert.strictEqual(at("--model"), "gpt-6-luna");
  assert.strictEqual(at("--output-schema"), files.schemaPath);
  assert.strictEqual(at("--output-last-message"), files.outputPath);
  assert.include(args, "features.hooks=false");
  assert.strictEqual(args.at(-1), "-");
  assert.strictEqual(stdin, "oi");
  assert.notInclude(cwd, "maestro");
});

it("the child env drops host sessions but keeps the Codex login folder", () => {
  const { env } = buildCodexInvocation(
    "oi",
    { PATH: "/bin", CODEX_HOME: "/h", CODEX_THREAD_ID: "x", CLAUDECODE: "1" },
    "m",
    files,
  );
  assert.deepStrictEqual(env, { PATH: "/bin", CODEX_HOME: "/h" });
});

it("a valid last message is ok and anything else on exit 0 is invalid-output", () => {
  assert.deepStrictEqual(
    parseCodexResult({ lastMessage: '{"ok":true}', stderr: "", exitCode: 0 }),
    {
      status: "ok",
      value: { ok: true },
    },
  );
  assert.strictEqual(
    parseCodexResult({ lastMessage: "nope", stderr: "", exitCode: 0 }).status,
    "invalid-output",
  );
  assert.strictEqual(
    parseCodexResult({ lastMessage: undefined, stderr: "", exitCode: 0 }).status,
    "invalid-output",
  );
});

it("a usage limit maps to rate-limited, with the reset time when the message has one", () => {
  const stderr = "ERROR: You've hit your usage limit. Try again at Dec 18th, 2026 3:04 PM.";
  const result = parseCodexResult({ lastMessage: undefined, stderr, exitCode: 1 });
  assert.strictEqual(result.status, "rate-limited");
  assert.strictEqual((result as { resetAt?: number }).resetAt, Date.parse("Dec 18, 2026 3:04 PM"));
  assert.deepStrictEqual(
    parseCodexResult({ lastMessage: undefined, stderr: "429 Too Many Requests", exitCode: 1 }),
    { status: "rate-limited" },
  );
});

it("another failure is failed with the end of stderr", () => {
  assert.deepStrictEqual(
    parseCodexResult({ lastMessage: undefined, stderr: "boom\n", exitCode: 2 }),
    {
      status: "failed",
      detail: "boom",
    },
  );
});

it("MAESTRO_SUPERVISOR_MODEL defaults to Luna and accepts both providers", () => {
  assert.deepStrictEqual(parseSupervisorModel(undefined), {
    provider: "codex",
    model: "gpt-6-luna",
  });
  assert.deepStrictEqual(parseSupervisorModel("claude:claude-haiku-5-5"), {
    provider: "claude",
    model: "claude-haiku-5-5",
  });
  assert.throws(() => parseSupervisorModel("gemini:x"));
});
