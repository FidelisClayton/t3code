import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";
import { defineProject, type TestProjectInlineConfiguration } from "vite-plus/test/config";
import "vite-plus/test/config";

import { DEV_PROXIED_PATH_PREFIXES } from "@t3tools/shared/devProxy";

// Set by scripts/dev.ts; never T3CODE_PORT, which agent shells inherit from the daily T3.
const serverPort = Number(process.env.MAESTRO_SERVER_PORT);
const webPort = Number(process.env.MAESTRO_WEB_PORT ?? 5773);

const unitProject = {
  extends: true,
  test: {
    name: "unit",
    include: ["src/**/*.test.{ts,tsx}"],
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
    ...(Number.isInteger(serverPort) && serverPort > 0
      ? {
          proxy: Object.fromEntries(
            DEV_PROXIED_PATH_PREFIXES.map((prefix) => [
              prefix,
              {
                target: `http://127.0.0.1:${serverPort}/`,
                changeOrigin: false,
                ...(prefix === "/ws" || prefix === "/api" ? { ws: true } : {}),
              },
            ]),
          ),
        }
      : {}),
  },
  test: {
    projects: [defineProject(unitProject), defineProject(browserProject)],
  },
});
