#!/usr/bin/env node
// Maestro dev: an isolated T3 server (state in <repo>/.t3) plus Maestro's Vite, which proxies it.
import * as NodeChildProcess from "node:child_process";
import * as NodePath from "node:path";

const OFFSET = 40; // fixed, so the launchpad tile and pairing URL survive restarts
const serverPort = 13773 + OFFSET;
const webPort = 5733 + OFFSET;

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

// vp does not forward SIGTERM, so signal each child's whole process group.
let stopping = false;
function stop(signal: NodeJS.Signals, code: number) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) {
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
process.on("SIGINT", () => stop("SIGINT", 0));
process.on("SIGTERM", () => stop("SIGTERM", 0));
