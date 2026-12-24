import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import "~/styles.css";
import { render } from "../../../test/render";
import { MemoriaView } from "./Memoria";

const thread = { id: "t1" as ThreadId, title: "Ajustar login", projectTitle: "App" };
const files = {
  ok: true as const,
  value: {
    files: [
      {
        path: "/repo/AGENTS.md",
        scope: "repo" as const,
        sizeBytes: 2048,
        mtimeMs: 1_700_000_000_000,
      },
      {
        path: "/repo/app/CLAUDE.md",
        scope: "folder" as const,
        sizeBytes: 5,
        mtimeMs: 1_700_000_000_000,
      },
      {
        path: "/home/u/.claude/CLAUDE.md",
        scope: "user" as const,
        sizeBytes: 12,
        mtimeMs: 1_700_000_000_000,
      },
    ],
  },
};

describe("Memoria", () => {
  it("groups files by scope and opens one on click", async () => {
    const onOpen = vi.fn();
    await using screen = await render(
      <MemoriaView
        threads={[thread]}
        threadId={thread.id}
        onThread={vi.fn()}
        files={files}
        openPath="/repo/AGENTS.md"
        onOpen={onOpen}
        content={{ ok: true, value: { content: "# Regras\n\nUse tabs.", truncated: true } }}
      />,
    );
    await expect.element(screen.getByText("Do repositório")).toBeVisible();
    await expect.element(screen.getByText("Da pasta")).toBeVisible();
    await expect.element(screen.getByText("Arquivo truncado em 256 KB.")).toBeVisible();
    await expect.element(screen.getByText("Do usuário")).toBeVisible();
    await expect.element(screen.getByText("Use tabs.")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: /\.claude/ }));
    expect(onOpen).toHaveBeenCalledWith("/home/u/.claude/CLAUDE.md");
  });

  it("shows the empty and error states", async () => {
    await using screen = await render(
      <MemoriaView
        threads={[thread]}
        threadId={thread.id}
        onThread={vi.fn()}
        files={{ ok: true, value: { files: [] } }}
        openPath={null}
        onOpen={vi.fn()}
        content={null}
      />,
    );
    await expect.element(screen.getByText(/Nenhum arquivo de instrução/)).toBeVisible();
    await screen.rerender(
      <MemoriaView
        threads={[thread]}
        threadId={thread.id}
        onThread={vi.fn()}
        files={{ ok: false, error: "Falhou" }}
        openPath={null}
        onOpen={vi.fn()}
        content={null}
      />,
    );
    await expect.element(screen.getByRole("alert")).toHaveTextContent("Falhou");
  });
});
