#!/usr/bin/env node
// oxlint-disable effecttsgo/global-console, effecttsgo/global-date, effecttsgo/global-timers, effecttsgo/node-builtin-import -- Plain Node supervisor process, not an Effect service.
// Maestro dev: an isolated T3 server (state in <repo>/.t3) plus Maestro's Vite, which proxies it.
import * as NodeChildProcess from "node:child_process";
import * as NodePath from "node:path";

const OFFSET = 40; // fixed, so the launchpad tile and pairing URL survive restarts
const serverPort = 13773 + OFFSET;
const webPort = 5733 + OFFSET;
const supervisorPort = 13873 + OFFSET; // loopback only; Vite proxies /supervisor to it

const appDir = NodePath.resolve(import.meta.dirname, "..");
const repoRoot = NodePath.resolve(appDir, "../..");

// Agent shells inherit the daily T3's T3CODE_PORT/T3CODE_HOME; neither child may see them.
const env: NodeJS.ProcessEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    ([key]) =>
      !key.startsWith("T3CODE_") &&
      !key.startsWith("T3_SERVICE_") &&
      key !== "T3_BOOT_SERVICE_UNIT",
  ),
);
delete env.VITE_HTTP_URL;
delete env.VITE_WS_URL;
env.MAESTRO_SERVER_PORT = String(serverPort);
env.MAESTRO_WEB_PORT = String(webPort);
env.MAESTRO_SUPERVISOR_PORT = String(supervisorPort);

const children: NodeChildProcess.ChildProcess[] = [
  // --no-seed: start empty instead of copying the daily T3's database.
  NodeChildProcess.spawn(
    process.execPath,
    [
      "scripts/dev-runner.ts",
      "dev:server",
      "--port",
      String(serverPort),
      "--dev-url",
      `http://127.0.0.1:${webPort}`,
      "--home-dir",
      NodePath.join(repoRoot, ".t3"),
      "--no-seed",
    ],
    { cwd: repoRoot, env, stdio: "inherit", detached: true },
  ),
  NodeChildProcess.spawn("vp", ["dev"], { cwd: appDir, env, stdio: "inherit", detached: true }),
];

// The supervisor is not part of the stack's all-or-nothing rule: it restarts alone, with backoff.
const supervisorEnv: NodeJS.ProcessEnv = {
  ...env,
  MAESTRO_SERVER_PORT: String(serverPort),
  MAESTRO_BASE_DIR: NodePath.join(repoRoot, ".t3"),
  MAESTRO_SUPERVISOR_DB: NodePath.join(repoRoot, ".t3", "maestro", "supervisor.sqlite"),
  MAESTRO_SUPERVISOR_PORT: String(supervisorPort),
};
const MIN_BACKOFF_MS = 2_000;
const MAX_BACKOFF_MS = 30_000;
let backoff = MIN_BACKOFF_MS;
let supervisor: NodeChildProcess.ChildProcess | undefined;
function startSupervisor() {
  const startedAt = Date.now();
  const child = NodeChildProcess.spawn(process.execPath, ["supervisor/main.ts"], {
    cwd: appDir,
    env: supervisorEnv,
    stdio: "inherit",
    detached: true,
  });
  supervisor = child;
  child.on("error", (error) => console.error(error));
  child.on("exit", (code) => {
    if (stopping) return;
    // A run that lasted resets the backoff; a crash loop climbs to the cap.
    backoff = Date.now() - startedAt > MAX_BACKOFF_MS ? MIN_BACKOFF_MS : backoff;
    console.error(`supervisor exited (${code}); restarting in ${backoff / 1000}s`);
    setTimeout(startSupervisor, backoff).unref();
    backoff = Math.min(backoff * 2, MAX_BACKOFF_MS);
  });
}

// vp does not forward SIGTERM, so signal each child's whole process group.
let stopping = false;
function stop(signal: NodeJS.Signals, code: number) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of supervisor ? [...children, supervisor] : children) {
    if (child.pid !== undefined && child.exitCode === null) {
      try {
        process.kill(-child.pid, signal);
      } catch {}
    }
  }
  setTimeout(() => process.exit(code), 2000).unref();
}

for (const child of children) {
  // A busy port makes one child exit; take the other down instead of running half a stack.
  child.on("exit", (code) => stop("SIGTERM", code || 1));
  child.on("error", (error) => {
    console.error(error);
    stop("SIGTERM", 1);
  });
}
startSupervisor();
process.on("SIGINT", () => stop("SIGINT", 0));
process.on("SIGTERM", () => stop("SIGTERM", 0));
