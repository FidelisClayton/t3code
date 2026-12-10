import { assert, it } from "@effect/vitest";

import { buildInvocation, parseCliResult } from "./haiku.ts";

const schema = { type: "object", properties: { line: { type: "string" } } };

it("the child env has no Claude Code session variables, even when the parent has them", () => {
  const { env } = buildInvocation("oi", schema, {
    PATH: "/bin",
    CLAUDECODE: "1",
    CLAUDE_CODE_SESSION_ID: "abc",
    CLAUDE_CODE_MESSAGING_TOKEN: "t",
    HOME: "/home/x",
  });
  assert.deepStrictEqual(env, { PATH: "/bin", HOME: "/home/x" });
});

it("the arguments isolate the call and the working folder is neutral", () => {
  const { args, cwd } = buildInvocation("oi", schema, {});
  const at = (flag: string) => args[args.indexOf(flag) + 1];
  assert.strictEqual(at("--setting-sources"), "");
  assert.strictEqual(at("--tools"), "");
  assert.strictEqual(at("--json-schema"), JSON.stringify(schema));
  assert.strictEqual(at("--model"), "claude-haiku-5-5");
  assert.strictEqual(at("--permission-mode"), "dontAsk");
  assert.strictEqual(at("--settings"), '{"disableAllHooks":true}');
  assert.include(args, "--no-session-persistence");
  assert.include(args, "--disable-slash-commands");
  assert.notInclude(cwd, "maestro");
});

it("valid structured_output returns ok with the parsed value", () => {
  const stdout = JSON.stringify({ type: "result", structured_output: { line: "Lendo o repo" } });
  assert.deepStrictEqual(parseCliResult({ stdout, stderr: "", exitCode: 0 }, 0), {
    status: "ok",
    value: { line: "Lendo o repo" },
  });
});

it("an exit 0 without structured_output is invalid-output", () => {
  const result = parseCliResult({ stdout: "not json", stderr: "", exitCode: 0 }, 0);
  assert.strictEqual(result.status, "invalid-output");
});

it("a usage limit with a reset time is rate-limited until then", () => {
  const stdout = JSON.stringify({
    is_error: true,
    result: "Claude AI usage limit reached|1800000000",
  });
  assert.deepStrictEqual(parseCliResult({ stdout, stderr: "", exitCode: 1 }, 0), {
    status: "rate-limited",
    resetAt: 1_800_000_000_000,
  });
});

it("a usage limit without a reset time is rate-limited with no time", () => {
  const result = parseCliResult(
    { stdout: "", stderr: "Error: rate limit exceeded", exitCode: 1 },
    0,
  );
  assert.deepStrictEqual(result, { status: "rate-limited" });
});

it("any other failure is failed", () => {
  const result = parseCliResult({ stdout: "", stderr: "boom", exitCode: 2 }, 0);
  assert.strictEqual(result.status, "failed");
});
