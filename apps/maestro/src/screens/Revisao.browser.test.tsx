import type { EnvironmentId, ProjectId, ThreadId, VcsStatusResult } from "@t3tools/contracts";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import "~/styles.css";
import { render } from "../../test/render";
import type { CheckoutGroup } from "~/state/review";
import { Revisao } from "./Revisao";

const env = "env" as EnvironmentId;
const projectId = "p" as ProjectId;

const mocks = vi.hoisted(() => ({
  checkouts: { current: [] as unknown[] },
  status: { current: null as unknown },
  patch: { current: null as string | null },
  runGitAction: vi.fn(),
}));

vi.mock("~/state/review", async (original) => ({
  ...(await original<typeof import("~/state/review")>()),
  useCheckouts: () => mocks.checkouts.current,
  useGitStatus: () => mocks.status.current,
  useGitBusy: () => false,
  useCheckpoints: () => [],
  useCheckpointDiff: () => ({ diff: null, error: null, isPending: false }),
  useWorkingTreeDiff: () => ({ patch: mocks.patch.current, error: null }),
}));
vi.mock("~/state/commands", async (original) => ({
  ...(await original<typeof import("~/state/commands")>()),
  runGitAction: mocks.runGitAction,
}));

const checkout = (anyAgentRunning = false): CheckoutGroup => ({
  cwd: "/repo",
  agents: [{ id: "a1" as ThreadId, title: "Agente um" }],
  anyAgentRunning,
});

const status = (patch: Partial<VcsStatusResult> = {}): VcsStatusResult =>
  ({
    isRepo: true,
    hasPrimaryRemote: false,
    isDefaultRef: false,
    refName: "feat",
    hasWorkingTreeChanges: true,
    workingTree: {
      files: [{ path: "src/a.ts", insertions: 1, deletions: 1 }],
      insertions: 1,
      deletions: 1,
    },
    hasUpstream: false,
    aheadCount: 0,
    behindCount: 0,
    pr: null,
    ...patch,
  }) as VcsStatusResult;

const PATCH = [
  "diff --git a/src/a.ts b/src/a.ts",
  "index 111..222 100644",
  "--- a/src/a.ts",
  "+++ b/src/a.ts",
  "@@ -1,3 +1,3 @@",
  " keep",
  "-old line",
  "+new line",
  " end",
  "",
].join("\n");

const ui = () => <Revisao environmentId={env} projectId={projectId} agentId={null} />;

beforeEach(() => {
  mocks.checkouts.current = [checkout()];
  mocks.status.current = status();
  mocks.patch.current = PATCH;
  mocks.runGitAction.mockReset();
  mocks.runGitAction.mockResolvedValue({ ok: true, value: undefined });
});

describe("Revisao", () => {
  it("disables commit with a pt-BR reason while an agent works", async () => {
    mocks.checkouts.current = [checkout(true)];
    await using screen = await render(ui());
    await expect.element(screen.getByRole("button", { name: "Commit" })).toBeDisabled();
    await expect.element(screen.getByText(/agente trabalhando neste checkout/)).toBeVisible();
  });

  it("asks before pushing the default branch, and cancel sends nothing", async () => {
    mocks.status.current = status({
      isDefaultRef: true,
      refName: "main",
      hasWorkingTreeChanges: false,
      hasUpstream: true,
      hasPrimaryRemote: true,
      aheadCount: 1,
    });
    await using screen = await render(ui());
    await screen.getByRole("button", { name: "Push" }).click();
    await expect.element(page.getByText("Enviar direto para main?")).toBeVisible();
    await page.getByRole("button", { name: "Cancelar" }).click();
    expect(mocks.runGitAction).not.toHaveBeenCalled();

    await screen.getByRole("button", { name: "Push" }).click();
    await page.getByRole("button", { name: "Push" }).last().click();
    expect(mocks.runGitAction).toHaveBeenCalledWith(
      { environmentId: env, cwd: "/repo" },
      expect.objectContaining({ action: "push", confirmedDefaultBranch: true }),
    );
  });

  it("blocks Continue when an agent starts running while the confirm dialog is open", async () => {
    mocks.status.current = status({
      isDefaultRef: true,
      refName: "main",
      hasWorkingTreeChanges: false,
      hasUpstream: true,
      hasPrimaryRemote: true,
      aheadCount: 1,
    });
    await using screen = await render(ui());
    await screen.getByRole("button", { name: "Push" }).click();
    await expect.element(page.getByText("Enviar direto para main?")).toBeVisible();

    mocks.checkouts.current = [checkout(true)];
    await screen.rerender(ui());
    const proceed = page.getByRole("button", { name: "Push" }).last();
    await expect.element(proceed).toBeDisabled();
    (proceed.element() as HTMLElement).click();
    expect(mocks.runGitAction).not.toHaveBeenCalled();
  });

  it("shows the server message when commit fails and keeps the action available", async () => {
    mocks.runGitAction.mockResolvedValue({ ok: false, error: "O hook de pre-commit falhou" });
    await using screen = await render(ui());
    await screen.getByRole("button", { name: "Commit" }).click();
    await expect.element(screen.getByText("O hook de pre-commit falhou")).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Commit" })).toBeEnabled();
  });

  it("expands a file row into its diff with added and removed lines marked", async () => {
    await using screen = await render(ui());
    await screen.getByRole("button", { name: /src\/a\.ts/ }).click();
    await expect.element(screen.getByText("new line")).toBeVisible();
    expect(screen.container.querySelectorAll('[data-kind="add"]')).toHaveLength(1);
    expect(screen.container.querySelectorAll('[data-kind="del"]')).toHaveLength(1);
  });

  it("says the folder is not a git repo and offers no actions", async () => {
    mocks.status.current = status({ isRepo: false });
    await using screen = await render(ui());
    await expect.element(screen.getByText("Esta pasta não usa git")).toBeVisible();
    expect(screen.container.querySelector("button")).toBeNull();
  });
});
