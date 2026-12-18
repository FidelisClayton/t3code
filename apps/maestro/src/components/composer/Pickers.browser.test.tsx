import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { ProviderPicker } from "~/components/ProviderPicker";
import type { ProviderOption } from "~/state/providers";
import { FolderChip } from "./FolderChip";
import { EffortPicker } from "./EffortPicker";
import { ModePicker } from "./ModePicker";
import "~/styles.css";

const providers: ProviderOption[] = [
  {
    instanceId: "claudeAgent",
    name: "Claude",
    available: true,
    setupHint: null,
    models: [{ slug: "opus", name: "Opus", isDefault: true }],
    supportedRuntimeModes: [],
  },
  {
    instanceId: "codex",
    name: "Codex",
    available: true,
    setupHint: null,
    models: [{ slug: "gpt", name: "GPT", isDefault: true }],
    supportedRuntimeModes: [],
  },
];

it("lists the models under each provider's logo and picks one", async () => {
  let picked: unknown = null;
  await using screen = await render(
    <ProviderPicker
      providers={providers}
      value={{ instanceId: "claudeAgent", model: "opus" }}
      onChange={(next) => (picked = next)}
    />,
  );
  await expect.element(screen.getByRole("img", { name: "Claude" })).toBeVisible();
  await screen.getByRole("button", { name: "Modelo" }).click();
  const codex = page.getByRole("img", { name: "Codex", includeHidden: true });
  await expect.element(codex).toBeVisible();
  expect(getComputedStyle(codex.element()).maskImage).toContain("url(");
  await page.getByRole("menuitemradio", { name: "GPT" }).click();
  expect(picked).toEqual({ instanceId: "codex", model: "gpt" });
});

it("draws Acesso total in the danger color", async () => {
  await using screen = await render(
    <ModePicker
      modes={["approval-required", "auto", "full-access"]}
      value="approval-required"
      onChange={() => {}}
    />,
  );
  await screen.getByRole("button", { name: "Modo de execução" }).click();
  const full = page.getByRole("menuitemradio", { name: /Acesso total/ });
  const probe = document.createElement("span");
  probe.className = "text-del";
  document.body.append(probe);
  const danger = getComputedStyle(probe).color;
  probe.remove();
  expect(getComputedStyle(full.element()).color).toBe(danger);
  expect(
    getComputedStyle(page.getByRole("menuitemradio", { name: /Automático/ }).element()).color,
  ).not.toBe(danger);
});

it("shows effort only for a model that offers it", async () => {
  const effort = {
    optionId: "effort",
    choices: [
      { id: "low", label: "Baixo" },
      { id: "high", label: "Alto" },
    ],
    defaultId: "high",
  };
  await using screen = await render(<EffortPicker effort={effort} onChange={() => {}} />);
  await expect
    .element(screen.getByRole("button", { name: "Esforço" }))
    .toHaveTextContent("Esforço Alto");
  await screen.rerender(<EffortPicker effort={undefined} onChange={() => {}} />);
  expect(screen.container.innerHTML).toBe("");
});

it("shows the project folder, and the worktree when there is one", async () => {
  await using screen = await render(<FolderChip root="/srv/proj" worktree="/srv/wt/feat-x" />);
  await expect.element(screen.getByText("proj", { exact: true })).toBeVisible();
  await expect.element(screen.getByText("feat-x")).toBeVisible();
});
