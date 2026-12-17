import { describe, expect, it } from "vite-plus/test";

import {
  DEFAULT_NOTIFICATION_PREFS,
  RUNTIME_PRESETS,
  parseMcpDraft,
  parseNotificationPrefs,
  recordChange,
  sameSet,
  setDisabled,
} from "./settings";

describe("settings helpers", () => {
  it("explains all four runtime modes once", () => {
    expect(RUNTIME_PRESETS.map((preset) => preset.mode)).toEqual([
      "approval-required",
      "auto-accept-edits",
      "auto",
      "full-access",
    ]);
  });

  it("switches a skill off and on without duplicates", () => {
    expect(setDisabled(["a"], "b", true)).toEqual(["a", "b"]);
    expect(setDisabled(["a", "b"], "a", true)).toEqual(["b", "a"]);
    expect(setDisabled(["a", "b"], "a", false)).toEqual(["b"]);
    expect(sameSet(["a", "b"], ["b", "a"])).toBe(true);
    expect(sameSet(["a"], ["a", "b"])).toBe(false);
  });

  it("keeps the first old value and drops an edit that returns to it", () => {
    const once = recordChange({}, "mode", "Pedir aprovação", "Automático");
    const twice = recordChange(once, "mode", "Automático", "Acesso total");
    expect(twice["mode"]).toEqual({ before: "Pedir aprovação", after: "Acesso total" });
    expect(recordChange(twice, "mode", "Acesso total", "Pedir aprovação")).toEqual({});
  });

  it("validates a new MCP server", () => {
    const http = parseMcpDraft({ kind: "http", name: "docs", url: "https://x.dev/mcp" }, []);
    expect(http).toMatchObject({ ok: true, name: "docs" });
    const stdio = parseMcpDraft({ kind: "stdio", name: "fs", command: " npx -y pkg " }, []);
    expect(stdio).toMatchObject({
      ok: true,
      config: { transport: { type: "stdio", command: "npx", args: ["-y", "pkg"] } },
    });
    expect(parseMcpDraft({ kind: "stdio", name: "Bad Name", command: "x" }, [])).toMatchObject({
      ok: false,
    });
    expect(parseMcpDraft({ kind: "stdio", name: "fs", command: "x" }, ["fs"])).toMatchObject({
      ok: false,
    });
    expect(parseMcpDraft({ kind: "http", name: "docs", url: "ftp://x" }, [])).toMatchObject({
      ok: false,
    });
    expect(parseMcpDraft({ kind: "stdio", name: "fs", command: "  " }, [])).toMatchObject({
      ok: false,
    });
  });

  it("reads notification prefs, falling back per field", () => {
    expect(parseNotificationPrefs(null)).toEqual(DEFAULT_NOTIFICATION_PREFS);
    expect(parseNotificationPrefs("{oops")).toEqual(DEFAULT_NOTIFICATION_PREFS);
    expect(parseNotificationPrefs('{"finished":true,"failed":"x"}')).toEqual({
      ...DEFAULT_NOTIFICATION_PREFS,
      finished: true,
    });
  });
});
