import { expect, it } from "vite-plus/test";

import { withDraftedReply } from "./composerDraft";

it("fills an empty draft and appends below typed text", () => {
  expect(withDraftedReply("Sim.")({ text: "", answers: "" }).text).toBe("Sim.");
  expect(withDraftedReply("Sim.")({ text: "Antes\n", answers: "Selected x" })).toEqual({
    text: "Antes\n\nSim.",
    answers: "Selected x",
  });
});
