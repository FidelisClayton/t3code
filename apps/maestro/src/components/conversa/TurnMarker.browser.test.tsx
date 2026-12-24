// oxlint-disable t3code/no-mock-soup-in-tests -- This test stubs the live T3 server connection and state hooks, which a browser test cannot run.
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import "~/styles.css";
import { render } from "../../../test/render";
import { draftKey, useComposerDraft } from "~/state/composerDraft";
import { LiveMarker, StepActions } from "./TurnMarker";

const mocks = vi.hoisted(() => ({ rollbackToCheckpoint: vi.fn() }));
vi.mock("~/state/commands", () => ({ rollbackToCheckpoint: mocks.rollbackToCheckpoint }));

const threadRef = { environmentId: "env" as EnvironmentId, threadId: "t" as ThreadId };
const rewind = { checkpointId: "cp-1", scopeId: "scope-1" };

function Harness() {
  const draft = useComposerDraft(draftKey(threadRef));
  return (
    <>
      <StepActions threadRef={threadRef} summary="Leu 3 arquivos" rewind={rewind} />
      <output aria-label="rascunho">{draft.text}</output>
    </>
  );
}

beforeEach(() => mocks.rollbackToCheckpoint.mockReset());

describe("StepActions", () => {
  it("quotes the step in the composer draft", async () => {
    await using screen = await render(<Harness />);
    await screen.getByRole("button", { name: "Perguntar por quê" }).click();
    const draft = screen.getByLabelText("rascunho");
    await expect.element(draft).toBeVisible();
    expect(draft.element().textContent).toContain("Leu 3 arquivos");
  });

  it("asks before rewinding and dispatches only after Desfazer", async () => {
    mocks.rollbackToCheckpoint.mockResolvedValue({ ok: true, value: undefined });
    await using screen = await render(<Harness />);
    await screen.getByRole("button", { name: "Desfazer até aqui" }).click();

    const dialog = page.getByRole("alertdialog");
    await expect.element(dialog).toBeVisible();
    expect(dialog.element().textContent).toContain("arquivos no disco são reescritos");
    await expect.element(page.getByRole("button", { name: "Cancelar" })).toHaveFocus();
    expect(mocks.rollbackToCheckpoint).not.toHaveBeenCalled();

    await page.getByRole("button", { name: "Desfazer", exact: true }).click();
    expect(mocks.rollbackToCheckpoint).toHaveBeenCalledWith(threadRef, rewind);
    await expect.element(dialog).not.toBeInTheDocument();
  });

  it("does not dispatch when the dialog is cancelled", async () => {
    await using screen = await render(<Harness />);
    await screen.getByRole("button", { name: "Desfazer até aqui" }).click();
    await page.getByRole("button", { name: "Cancelar" }).click();
    expect(mocks.rollbackToCheckpoint).not.toHaveBeenCalled();
  });

  it("hides Desfazer when no checkpoint can restore the turn", async () => {
    await using screen = await render(
      <StepActions threadRef={threadRef} summary="x" rewind={null} />,
    );
    expect(screen.getByRole("button", { name: "Desfazer até aqui" }).elements()).toHaveLength(0);
  });
});

describe("LiveMarker", () => {
  it("shows the start time and the elapsed time of the active run", async () => {
    const since = Date.UTC(2026, 11, 9, 14, 2, 0);
    vi.setSystemTime(since + 65_000);
    await using screen = await render(<LiveMarker since={since} />);
    const marker = screen.getByRole("status");
    await expect.element(marker).toBeVisible();
    expect(marker.element().parentElement?.textContent).toMatch(
      /Trabalhando…\s*desde \d{2}:\d{2} · 1 min/,
    );
  });
});
