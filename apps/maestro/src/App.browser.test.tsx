// oxlint-disable t3code/no-mock-soup-in-tests -- This test stubs the live T3 server connection and state hooks, which a browser test cannot run.
import { beforeEach, expect, it, vi } from "vite-plus/test";

import { render } from "../test/render";

vi.mock("~/components/ConnectionBanner", () => ({ ConnectionBanner: () => null }));
vi.mock("~/components/Inspector", () => ({ Inspector: () => null }));
vi.mock("~/components/ResumeCard", () => ({ ResumeCard: () => null }));
vi.mock("~/components/Sidebar", () => ({ Sidebar: () => null }));
vi.mock("~/components/Toolbar", () => ({ Toolbar: () => null }));
vi.mock("~/screens/Caixa", () => ({ Caixa: () => null }));
vi.mock("~/screens/Painel", () => ({ Painel: () => null }));
vi.mock("~/screens/Tarefa", () => ({
  Tarefa: (props: { threadId: string | null; newThread: boolean; onNewThread: () => void }) => (
    <button type="button" onClick={props.onNewThread}>
      {props.threadId} {props.newThread ? "form aberto" : "form fechado"}
    </button>
  ),
}));
vi.mock("~/state/connection", () => ({ useConnection: () => "connected" }));
vi.mock("~/state/inbox", () => ({ useInboxCount: () => 0 }));
vi.mock("~/state/projects", () => ({ useProjects: () => ({ ready: true, projects: [] }) }));
vi.mock("~/state/resume", () => ({ saveLastRoute: vi.fn(), trackResume: () => () => {} }));
vi.mock("~/state/shell", () => ({ useSidebar: () => ({}) }));

import { App } from "./App";

beforeEach(() => {
  window.location.hash = "#/p/env/p/conversa/a1";
});

it("does not bring the new-thread form back when the user returns to its hash", async () => {
  await using screen = await render(<App />);

  await screen.getByRole("button", { name: "a1 form fechado" }).click();
  await expect.element(screen.getByRole("button", { name: "a1 form aberto" })).toBeVisible();

  window.location.hash = "#/p/env/p/conversa/a2";
  await expect.element(screen.getByRole("button", { name: "a2 form fechado" })).toBeVisible();
  window.location.hash = "#/p/env/p/conversa/a1";

  await expect.element(screen.getByRole("button", { name: "a1 form fechado" })).toBeVisible();
});
