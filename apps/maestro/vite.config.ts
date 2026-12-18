// oxlint-disable effecttsgo/node-builtin-import -- UI code runs in React handlers and hooks, outside an Effect runtime.
import * as NodePath from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";
import { defineProject, type TestProjectInlineConfiguration } from "vite-plus/test/config";
import "vite-plus/test/config";

import { DEV_PROXIED_PATH_PREFIXES } from "@t3tools/shared/devProxy";

// scripts/dev.ts passes --home-dir <worktree>/.t3; the worktree itself sits under ~/.t3, so match the exact dir.
const stateDir = NodePath.resolve(import.meta.dirname, "../../.t3");

// Set by scripts/dev.ts; never T3CODE_PORT, which agent shells inherit from the daily T3.
const serverPort = Number(process.env.MAESTRO_SERVER_PORT);
const webPort = Number(process.env.MAESTRO_WEB_PORT ?? 5773);
const supervisorPort = Number(process.env.MAESTRO_SUPERVISOR_PORT);

const unitProject = {
  extends: true,
  test: {
    name: "unit",
    include: ["src/**/*.test.{ts,tsx}", "supervisor/**/*.test.ts"],
    exclude: ["src/**/*.browser.test.{ts,tsx}"],
  },
} satisfies TestProjectInlineConfiguration;

const browserProject = {
  extends: true,
  test: {
    name: "browser",
    include: ["src/**/*.browser.test.{ts,tsx}"],
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: "chromium" }],
      screenshotFailures: false,
    },
  },
} satisfies TestProjectInlineConfiguration;

export default defineConfig({
  run: {
    tasks: {
      typecheck: {
        command: "effect-tsgo tsrs --noEmit",
        cache: { input: [{ auto: true }, "!*.tsbuildinfo"] },
      },
    },
  },
  plugins: [react({ compiler: true }), tailwindcss()],
  resolve: { tsconfigPaths: true, dedupe: ["react", "react-dom"] },
  server: {
    host: "127.0.0.1",
    port: webPort,
    strictPort: true,
    allowedHosts: [".ts.net"],
    // The dev server state (sessions, secrets) lives in <worktree>/.t3, inside the workspace root.
    // Setting deny replaces Vite's defaults, so they are repeated here.
    fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", `${stateDir}/**`] },
    proxy: {
      ...(Number.isInteger(serverPort) && serverPort > 0
        ? Object.fromEntries(
            DEV_PROXIED_PATH_PREFIXES.map((prefix) => [
              prefix,
              {
                target: `http://127.0.0.1:${serverPort}/`,
                changeOrigin: false,
                ...(prefix === "/ws" || prefix === "/api" ? { ws: true } : {}),
              },
            ]),
          )
        : {}),
      // Maestro's own supervisor, which is not part of the shared T3 prefixes.
      ...(Number.isInteger(supervisorPort) && supervisorPort > 0
        ? {
            // Only its routes: the app also imports source files from /supervisor/*.ts.
            "^/supervisor/(stream|presence|focus)\\b": {
              target: `http://127.0.0.1:${supervisorPort}/`,
              changeOrigin: false,
            },
          }
        : {}),
    },
  },
  test: {
    projects: [defineProject(unitProject), defineProject(browserProject)],
  },
});
