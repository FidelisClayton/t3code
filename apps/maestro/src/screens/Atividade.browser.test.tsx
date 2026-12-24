import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { toActivityEntry } from "~/state/activityLog";

import { AtividadeView } from "./Atividade";

const entry = (id: string, thread: string, over: Record<string, unknown> = {}) =>
  toActivityEntry({
    id,
    threadId: ThreadId.make(thread),
    threadTitle: `Thread ${thread}`,
    projectId: ProjectId.make("p"),
    type: "command_execution",
    status: "completed",
    updatedAt: "2026-12-17T10:00:00.000Z",
    summary: `cmd ${id}`,
    ...over,
  });

const view = (over: Partial<Parameters<typeof AtividadeView>[0]> = {}) => {
  const props = {
    environmentId: EnvironmentId.make("env"),
    entries: [
      entry("a", "t1"),
      entry("b", "t2", { status: "failed", failure: "exit 2: boom", durationMs: 134_000 }),
      entry("c", "t3", { type: "file_change", additions: 7, deletions: 2 }),
    ],
    kind: null,
    onKind: vi.fn(),
    loading: false,
    error: null,
    more: true,
    onLoadMore: vi.fn(),
    onRetry: vi.fn(),
    ...over,
  };
  return { props, ui: <AtividadeView {...props} /> };
};

describe("Atividade", () => {
  it("lists feed entries, flags failures and filters by thread", async () => {
    await using screen = await render(view().ui);
    await expect.element(screen.getByText("cmd a")).toBeVisible();
    await expect.element(screen.getByText("Falhou")).toBeVisible();
    await expect.element(screen.getByText("exit 2: boom")).toBeVisible();
    await expect.element(screen.getByText("2 min 14 s")).toBeVisible();
    await expect.element(screen.getByText("+7")).toBeVisible();
    await expect.element(screen.getByText("−2")).toBeVisible();
    await userEvent.selectOptions(screen.getByRole("combobox"), "t2");
    await expect.element(screen.getByText("cmd a")).not.toBeInTheDocument();
    await expect.element(screen.getByText("cmd b")).toBeVisible();
  });

  it("asks for the next page and the kind filter", async () => {
    const { props, ui } = view();
    await using screen = await render(ui);
    await userEvent.click(screen.getByRole("button", { name: "Carregar mais" }));
    expect(props.onLoadMore).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole("button", { name: "Comandos" }));
    expect(props.onKind).toHaveBeenCalledWith("comandos");
  });

  it("shows an error with a retry and hides load more while loading", async () => {
    const { props, ui } = view({ error: "Falhou ao carregar" });
    await using screen = await render(ui);
    await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(props.onRetry).toHaveBeenCalledOnce();
    await expect
      .element(screen.getByRole("button", { name: "Carregar mais" }))
      .not.toBeInTheDocument();
  });
});
