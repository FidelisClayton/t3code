import { describe, expect, it } from "vite-plus/test";

import { keyAllowed } from "./keys";

const target = (tag: string, editable = false) => ({
  closest: (selector: string) => (selector.split(",").includes(tag.toLowerCase()) ? {} : null),
  isContentEditable: editable,
});
const noDialog = { querySelector: () => null };
const event = (over: object = {}) => ({ target: target("body"), isComposing: false, ...over });

describe("keyAllowed", () => {
  it("accepts a keydown on the body", () => {
    expect(keyAllowed(event(), noDialog)).toBe(true);
  });

  it("rejects editable targets", () => {
    for (const tag of ["textarea", "input", "select"]) {
      expect(keyAllowed(event({ target: target(tag) }), noDialog)).toBe(false);
    }
    expect(keyAllowed(event({ target: target("div", true) }), noDialog)).toBe(false);
  });

  it("rejects IME composition", () => {
    expect(keyAllowed(event({ isComposing: true }), noDialog)).toBe(false);
    expect(keyAllowed(event({ keyCode: 229 }), noDialog)).toBe(false);
  });

  it("rejects while a dialog is open", () => {
    expect(keyAllowed(event(), { querySelector: () => ({}) })).toBe(false);
  });
});
