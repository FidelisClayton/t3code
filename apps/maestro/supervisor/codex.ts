// oxlint-disable effecttsgo/global-json-in-effect, effecttsgo/node-builtin-import -- Plain Node supervisor process, not an Effect service.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import * as Effect from "effect/Effect";

import type { HaikuResult, HaikuRunner } from "./haiku.ts";

const TIMEOUT_MS = 60_000;
const HOST_SESSION = /^(CODEX_.*|CLAUDECODE|CLAUDE_CODE_.*|CLAUDE_EFFORT|CLAUDE_PID)$/;
// CODEX_HOME holds the login, so it is the one CODEX_ variable the child keeps.
const KEEP = "CODEX_HOME";

/** Flags follow apps/server/src/textGeneration/CodexTextGeneration.ts; `--ignore-user-config` also skips the user's hooks, MCP servers, plugins and global instructions in config.toml. */
export const buildCodexInvocation = (
  prompt: string,
  parentEnv: NodeJS.ProcessEnv,
  model: string,
  files: { readonly schemaPath: string; readonly outputPath: string },
) => ({
  args: [
    "exec",
    "--ignore-user-config",
    "--ignore-rules",
    "--ephemeral",
    "--skip-git-repo-check",
    "-s",
    "read-only",
    "--model",
    model,
    "--config",
    'model_reasoning_effort="low"',
    "--config",
    "features.codex_hooks=false",
    "--config",
    "features.hooks=false",
    "--config",
    "features.connectors=false",
    "--config",
    "features.plugins=false",
    "--config",
    "features.apps=false",
    "--output-schema",
    files.schemaPath,
    "--output-last-message",
    files.outputPath,
    "-",
  ],
  stdin: prompt,
  env: Object.fromEntries(
    Object.entries(parentEnv).filter(([name]) => name === KEEP || !HOST_SESSION.test(name)),
  ),
  cwd: NodeOS.tmpdir(),
});

const LIMIT = /usage limit|rate limit|too many requests|\b429\b/i;
const RESET_AT =
  /try again (?:at|after)\s+([^\n.]*\d{4}[^\n]*?|[^\n]*?\d{1,2}:\d{2}[^\n]*?)\s*(?:\.|\n|$)/i;

/** Codex words the reset time like "try again at Dec 18th, 2026 3:04 PM". */
const resetTime = (text: string): number | undefined => {
  const said = RESET_AT.exec(text)?.[1]?.replace(/(\d)(st|nd|rd|th)\b/g, "$1");
  const at = said ? Date.parse(said) : Number.NaN;
  return Number.isNaN(at) ? undefined : at;
};

export const parseCodexResult = (run: {
  readonly lastMessage: string | undefined;
  readonly stderr: string;
  readonly exitCode: number;
}): HaikuResult => {
  if (run.exitCode === 0) {
    if (!run.lastMessage) return { status: "invalid-output" };
    try {
      return { status: "ok", value: JSON.parse(run.lastMessage) };
    } catch {
      return { status: "invalid-output" };
    }
  }
  if (LIMIT.test(run.stderr)) {
    const resetAt = resetTime(run.stderr);
    return resetAt === undefined ? { status: "rate-limited" } : { status: "rate-limited", resetAt };
  }
  return { status: "failed", detail: run.stderr.trim().slice(-300) || `exit ${run.exitCode}` };
};

/** Runs `codex exec` with Clayton's existing Codex login. The caller passes `process.env`. */
export const makeCodexRunner = (options: {
  readonly env: NodeJS.ProcessEnv;
  readonly model: string;
  readonly binary?: string;
}): HaikuRunner => ({
  run: (prompt, schema) =>
    Effect.callback<HaikuResult>((resume) => {
      const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "maestro-codex-"));
      const files = {
        schemaPath: NodePath.join(dir, "schema.json"),
        outputPath: NodePath.join(dir, "out.json"),
      };
      const finish = (result: HaikuResult) => {
        NodeFS.rmSync(dir, { recursive: true, force: true });
        resume(Effect.succeed(result));
      };
      NodeFS.writeFileSync(files.schemaPath, JSON.stringify(schema));
      const invocation = buildCodexInvocation(prompt, options.env, options.model, files);
      const child = NodeChildProcess.spawn(options.binary ?? "codex", invocation.args, {
        cwd: invocation.cwd,
        env: invocation.env,
        timeout: TIMEOUT_MS,
      });
      let stderr = "";
      child.stderr.on("data", (chunk) => (stderr += chunk));
      child.stdout.resume();
      child.on("error", (error) => finish({ status: "failed", detail: error.message }));
      child.on("close", (code, signal) => {
        if (signal) return finish({ status: "failed", detail: `killed by ${signal}` });
        const lastMessage = NodeFS.existsSync(files.outputPath)
          ? NodeFS.readFileSync(files.outputPath, "utf8")
          : undefined;
        finish(parseCodexResult({ lastMessage, stderr, exitCode: code ?? 1 }));
      });
      child.stdin.end(invocation.stdin);
      return Effect.sync(() => void child.kill());
    }),
});

/** `MAESTRO_SUPERVISOR_MODEL` is `codex:<model>` or `claude:<model>`; the default is GPT Luna. */
export const parseSupervisorModel = (value: string | undefined) => {
  const [provider, ...rest] = (value || "codex:gpt-6-luna").split(":");
  const model = rest.join(":");
  if ((provider !== "codex" && provider !== "claude") || !model)
    throw new Error(
      `MAESTRO_SUPERVISOR_MODEL must be codex:<model> or claude:<model>, got "${value}"`,
    );
  return { provider, model };
};
