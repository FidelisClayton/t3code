import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { Diagnostico } from "./Diagnostico";

const { runs } = vi.hoisted(() => ({ runs: { count: 0 } }));

// oxlint-disable-next-line t3code/no-mock-soup-in-tests -- the page needs a live socket; the test scripts the checks and the environment list
vi.mock("@t3tools/client-runtime/state/connections", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  enabledEnvironmentIds: () => ["env"][Symbol.iterator](),
}));
// oxlint-disable-next-line t3code/no-mock-soup-in-tests -- the page needs a live socket; the test scripts the checks and the environment list
vi.mock("~/state/serverChecks", () => ({
  serverChecks: () => {
    runs.count++;
    const failing = runs.count === 1;
    const ok = (id: string) => ({ id, run: async () => ({ status: "ok", detail: "ok" }) });
    return [
      ok("auth"),
      {
        id: "socket",
        run: async () =>
          failing ? Promise.reject(new Error("Socket closed.")) : { status: "ok", detail: "ok" },
      },
      ok("sync"),
    ];
  },
}));

describe("Diagnostico", () => {
  it("skips the checks after a failure and runs them again on request", async () => {
    await using screen = await render(<Diagnostico />);
    await expect.element(screen.getByText("Socket closed.")).toBeVisible();
    await expect.element(screen.getByText("pulado")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Rodar de novo" }));
    await expect.element(screen.getByText("pulado")).not.toBeInTheDocument();
    await expect.element(screen.getByText("Socket closed.")).not.toBeInTheDocument();
  });
});
