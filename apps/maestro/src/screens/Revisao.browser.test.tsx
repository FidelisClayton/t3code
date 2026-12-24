// oxlint-disable t3code/no-mock-soup-in-tests -- This test stubs the live T3 server connection and state hooks, which a browser test cannot run.
import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { VcsStatusResult } from "@t3tools/contracts/git";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import "~/styles.css";
import { render } from "../../test/render";
import { hunkKey, parsePatch } from "~/lib/hunks";
import type { CheckoutGroup } from "~/state/review";
import { Revisao } from "./Revisao";

const env = "env" as EnvironmentId;
const projectId = "p" as ProjectId;

const mocks = vi.hoisted(() => ({
  checkouts: { current: [] as unknown[] },
  status: { current: null as unknown },
  patch: { current: null as string | null },
  runGitAction: vi.fn(),
  sendMessage: vi.fn(),
  applyHunkAndRefresh: vi.fn(),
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
  sendMessage: mocks.sendMessage,
}));

vi.mock("~/state/hunkApply", () => ({ applyHunkAndRefresh: mocks.applyHunkAndRefresh }));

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
  sessionStorage.clear();
  mocks.sendMessage.mockReset();
  mocks.sendMessage.mockResolvedValue({ ok: true, value: undefined });
  mocks.applyHunkAndRefresh.mockReset();
  mocks.applyHunkAndRefresh.mockResolvedValue({ ok: true, value: undefined });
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

  it("shows a small file's hunks open, with added and removed lines marked", async () => {
    await using screen = await render(ui());
    await expect.element(screen.getByText("new line")).toBeVisible();
    expect(screen.container.querySelectorAll('[data-kind="add"]')).toHaveLength(1);
    expect(screen.container.querySelectorAll('[data-kind="del"]')).toHaveLength(1);
    await screen.getByRole("button", { name: /src\/a\.ts/ }).click();
    expect(screen.container.querySelector('[data-kind="add"]')).toBeNull();
  });

  it("keeps a file with more than 400 changed lines closed until opened", async () => {
    const big = Array.from({ length: 401 }, (_, i) => `+line ${i}`);
    mocks.patch.current = [
      "diff --git a/src/a.ts b/src/a.ts",
      "--- a/src/a.ts",
      "+++ b/src/a.ts",
      "@@ -0,0 +1,401 @@",
      ...big,
      "",
    ].join("\n");
    await using screen = await render(ui());
    expect(screen.container.querySelector('[data-kind="add"]')).toBeNull();
    await screen.getByRole("button", { name: /src\/a\.ts/ }).click();
    await expect.element(screen.getByText("line 400")).toBeVisible();
  });

  it("counts an untracked file from its patch, not from git status", async () => {
    mocks.patch.current = [
      "diff --git a/src/new.ts b/src/new.ts",
      "new file mode 100644",
      "--- /dev/null",
      "+++ b/src/new.ts",
      "@@ -0,0 +1 @@",
      "+hello",
      "",
    ].join("\n");
    mocks.status.current = status({
      workingTree: {
        files: [{ path: "src/", insertions: 0, deletions: 0 }],
        insertions: 0,
        deletions: 0,
      },
    });
    await using screen = await render(ui());
    await expect
      .element(screen.getByRole("button", { name: /src\/new\.ts/ }))
      .toHaveTextContent("src/new.ts+1−0");
    expect(screen.container.textContent).not.toContain("Sem diff de texto");
  });

  describe("marks storage", () => {
    const key = "maestro.review.marks:env:/repo";
    it("restores marks seeded in sessionStorage", async () => {
      const hunk = parsePatch(PATCH)[0]!.hunks[0]!;
      sessionStorage.setItem(key, JSON.stringify({ [hunkKey("src/a.ts", hunk)]: "ok" }));
      await using screen = await render(ui());
      await expect.element(screen.getByText("1 de 1 trecho revisado")).toBeVisible();
    });

    it("treats invalid JSON as no marks", async () => {
      sessionStorage.setItem(key, "{not json");
      await using screen = await render(ui());
      await expect.element(screen.getByText("0 de 1 trecho revisado")).toBeVisible();
    });
  });

  describe("hunk review", () => {
    const TWO = [
      PATCH.trimEnd(),
      "@@ -10,2 +10,2 @@ function b()",
      " ctx",
      "-second old",
      "+second new",
      "diff --git a/src/b.ts b/src/b.ts",
      "--- a/src/b.ts",
      "+++ b/src/b.ts",
      "@@ -1 +1 @@",
      "-third old",
      "+third new",
      "",
    ].join("\n");
    const twoFiles = () => {
      mocks.patch.current = TWO;
      mocks.status.current = status({
        workingTree: {
          files: [
            { path: "src/a.ts", insertions: 2, deletions: 2 },
            { path: "src/b.ts", insertions: 1, deletions: 1 },
          ],
          insertions: 3,
          deletions: 3,
        },
      });
    };
    const press = (key: string) =>
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key, shiftKey: key === "R", bubbles: true }),
      );
    const focused = (screen: { container: HTMLElement }) =>
      screen.container.querySelector('[aria-current="true"]')?.getAttribute("aria-label");

    it("moves across files with J and K, stages with Y, marks a fix by button, and undoes with U", async () => {
      twoFiles();
      await using screen = await render(ui());
      await expect.element(screen.getByText("0 de 3 trechos revisados")).toBeVisible();
      expect(focused(screen)).toBe("Trecho 1 de 3 em src/a.ts");

      press("j");
      await expect
        .element(screen.getByLabelText("Trecho 2 de 3 em src/a.ts"))
        .toHaveAttribute("aria-current", "true");
      press("j");
      await expect
        .element(screen.getByLabelText("Trecho 3 de 3 em src/b.ts"))
        .toHaveAttribute("aria-current", "true");
      press("y");
      await expect.element(screen.getByText("1 de 3 trechos revisados")).toBeVisible();
      press("k");
      await expect
        .element(screen.getByLabelText("Trecho 2 de 3 em src/a.ts"))
        .toHaveAttribute("aria-current", "true");
      await screen.getByRole("button", { name: /^Precisa de ajuste/ }).click();
      await expect.element(screen.getByText(/2 de 3 trechos revisados/)).toBeVisible();
      await expect.element(screen.getByText(/1 precisa de ajuste/)).toBeVisible();
      expect(screen.container.querySelector('[data-mark="fix"]')).not.toBeNull();
      press("u");
      await expect.element(screen.getByText("1 de 3 trechos revisados")).toBeVisible();
      expect(JSON.parse(sessionStorage.getItem("maestro.review.marks:env:/repo")!)).toEqual({
        [Object.keys(JSON.parse(sessionStorage.getItem("maestro.review.marks:env:/repo")!))[0]!]:
          "ok",
      });
    });

    it("stages the focused hunk with Y as a single-hunk patch, then marks it", async () => {
      twoFiles();
      await using screen = await render(ui());
      press("j");
      await expect
        .element(screen.getByLabelText("Trecho 2 de 3 em src/a.ts"))
        .toHaveAttribute("aria-current", "true");
      press("y");
      await expect.element(screen.getByText("1 de 3 trechos revisados")).toBeVisible();
      expect(mocks.applyHunkAndRefresh).toHaveBeenCalledWith(
        env,
        "/repo",
        "diff --git a/src/a.ts b/src/a.ts\nindex 111..222 100644\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -10,2 +10,2 @@ function b()\n ctx\n-second old\n+second new\n",
        "stage",
      );
    });

    it("shows git's message and leaves the hunk unmarked when staging fails", async () => {
      mocks.applyHunkAndRefresh.mockResolvedValue({ ok: false, error: "patch does not apply" });
      await using screen = await render(ui());
      press("y");
      await expect.element(screen.getByRole("alert")).toHaveTextContent("patch does not apply");
      await expect.element(screen.getByText("0 de 1 trecho revisado")).toBeVisible();
    });

    it("asks before reverting with Shift+R, and Cancelar reverts nothing", async () => {
      await using screen = await render(ui());
      press("R");
      await expect.element(screen.getByText("Reverter este trecho?")).toBeVisible();
      await expect.element(screen.getByText(/será desfeita no arquivo e perdida/)).toBeVisible();
      await screen.getByRole("button", { name: "Cancelar" }).click();
      expect(mocks.applyHunkAndRefresh).not.toHaveBeenCalled();
    });

    it("reverts the hunk after the confirm", async () => {
      await using screen = await render(ui());
      press("R");
      await screen.getByRole("button", { name: "Reverter trecho" }).click();
      await vi.waitFor(() => expect(mocks.applyHunkAndRefresh).toHaveBeenCalledTimes(1));
      expect(mocks.applyHunkAndRefresh.mock.calls[0]?.slice(0, 1)).toEqual([env]);
      expect(mocks.applyHunkAndRefresh.mock.calls[0]?.[3]).toBe("revert");
      await expect.element(screen.getByText("Reverter este trecho?")).not.toBeInTheDocument();
    });

    it("ignores the keys while typing in the commit message", async () => {
      twoFiles();
      await using screen = await render(ui());
      const input = screen.getByLabelText(/Mensagem do commit/);
      await input.click();
      await page.getByLabelText(/Mensagem do commit/).fill("y");
      await expect.element(screen.getByText("0 de 3 trechos revisados")).toBeVisible();
    });

    it("quotes the hunk in an editable diff message and sends it to the agent", async () => {
      await using screen = await render(ui());
      await screen.getByRole("button", { name: /^Precisa de ajuste/ }).click();
      await screen.getByRole("button", { name: "Pedir ajuste" }).click();
      const box = screen.getByLabelText(/Mensagem ao agente/);
      await expect
        .element(box)
        .toHaveValue(
          expect.stringContaining(
            "```diff\n@@ -1,3 +1,3 @@\n keep\n-old line\n+new line\n end\n```",
          ),
        );
      await box.fill("```diff\n@@ -1,3 +1,3 @@\n-old line\n```\n\nTroque por X.");
      await screen.getByRole("button", { name: "Enviar ao agente" }).click();
      expect(mocks.sendMessage).toHaveBeenCalledWith(
        { environmentId: env, threadId: "a1" },
        "```diff\n@@ -1,3 +1,3 @@\n-old line\n```\n\nTroque por X.",
      );
      await expect.element(screen.getByText("Enviado ao agente.")).toBeVisible();
    });
  });

  it("says the folder is not a git repo and offers no actions", async () => {
    mocks.status.current = status({ isRepo: false });
    await using screen = await render(ui());
    await expect.element(screen.getByText("Esta pasta não usa git")).toBeVisible();
    expect(screen.container.querySelector("button")).toBeNull();
  });
});
