// oxlint-disable effecttsgo/global-date, effecttsgo/node-builtin-import -- Plain Node supervisor process, not an Effect service.
import * as NodeChildProcess from "node:child_process";
import * as NodeOS from "node:os";

import * as Effect from "effect/Effect";

export type HaikuResult =
  | { readonly status: "ok"; readonly value: unknown }
  | { readonly status: "rate-limited"; readonly resetAt?: number }
  | { readonly status: "invalid-output" }
  | { readonly status: "failed"; readonly detail: string };

/** The seam tests replace with a fake. */
export interface HaikuRunner {
  readonly run: (prompt: string, schema: object) => Effect.Effect<HaikuResult>;
}

const TIMEOUT_MS = 60_000;
// A Claude Code session that launched us exports these; a child with them would join that session.
const HOST_SESSION =
  /^(CLAUDECODE|CLAUDE_CODE_.*|CLAUDE_EFFORT|CLAUDE_PID|CLAUDE_AGENT_SDK_VERSION)$/;

/** The flags are copied from apps/server/src/textGeneration/ClaudeTextGeneration.ts. */
export const buildInvocation = (
  prompt: string,
  schema: object,
  parentEnv: NodeJS.ProcessEnv,
  model = "claude-haiku-5-5",
) => ({
  args: [
    "-p",
    "--output-format",
    "json",
    "--json-schema",
    JSON.stringify(schema),
    "--model",
    model,
    "--settings",
    JSON.stringify({ disableAllHooks: true }),
    "--tools",
    "",
    "--setting-sources",
    "",
    "--disable-slash-commands",
    "--no-session-persistence",
    "--strict-mcp-config",
    "--permission-mode",
    "dontAsk",
  ],
  stdin: prompt,
  env: Object.fromEntries(Object.entries(parentEnv).filter(([name]) => !HOST_SESSION.test(name))),
  cwd: NodeOS.tmpdir(),
});

const LIMIT = /usage limit|rate limit|limit reached|too many requests|\b429\b/i;
const RESET_EPOCH = /limit reached\|(\d{9,})/i;

const tryParse = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

export const parseCliResult = (
  run: { stdout: string; stderr: string; exitCode: number },
  _now: number,
): HaikuResult => {
  const body = tryParse(run.stdout) as
    | { structured_output?: unknown; is_error?: boolean; result?: string; errors?: string[] }
    | undefined;
  const failure = [body?.result, ...(body?.errors ?? []), run.stderr, run.stdout]
    .filter((text): text is string => typeof text === "string" && text.length > 0)
    .join("\n");
  if (run.exitCode === 0 && !body?.is_error) {
    return body?.structured_output === undefined
      ? { status: "invalid-output" }
      : { status: "ok", value: body.structured_output };
  }
  if (LIMIT.test(failure)) {
    const epoch = RESET_EPOCH.exec(failure)?.[1];
    return epoch
      ? { status: "rate-limited", resetAt: Number(epoch) * 1000 }
      : { status: "rate-limited" };
  }
  return { status: "failed", detail: failure.slice(0, 300) || `exit ${run.exitCode}` };
};

/** Runs `claude -p` with Clayton's existing login. The caller passes `process.env`; `model` defaults to Haiku. */
export const makeCliRunner = (options: {
  readonly env: NodeJS.ProcessEnv;
  readonly binary?: string;
  readonly model?: string;
}): HaikuRunner => ({
  run: (prompt, schema) =>
    Effect.callback<HaikuResult>((resume) => {
      const invocation = buildInvocation(prompt, schema, options.env, options.model);
      const child = NodeChildProcess.spawn(options.binary ?? "claude", invocation.args, {
        cwd: invocation.cwd,
        env: invocation.env,
        timeout: TIMEOUT_MS,
      });
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (chunk) => (stdout += chunk));
      child.stderr.on("data", (chunk) => (stderr += chunk));
      child.on("error", (error) =>
        resume(Effect.succeed({ status: "failed", detail: error.message })),
      );
      child.on("close", (code, signal) =>
        resume(
          Effect.succeed(
            signal
              ? { status: "failed", detail: `killed by ${signal}` }
              : parseCliResult({ stdout, stderr, exitCode: code ?? 1 }, Date.now()),
          ),
        ),
      );
      child.stdin.end(invocation.stdin);
      return Effect.sync(() => void child.kill());
    }),
});
