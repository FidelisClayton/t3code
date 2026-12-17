import { expect, it } from "vite-plus/test";

import { render } from "../../../test/render";
import { QueuedSends } from "./QueuedSends";

it("lists queued sends with their position and marks a held one", async () => {
  await using screen = await render(
    <QueuedSends
      runs={[
        { id: "r1", position: 1, held: false, text: "rode os testes" },
        { id: "r2", position: 2, held: true, text: "depois, o build" },
      ]}
    />,
  );
  await expect.element(screen.getByText("Aguardando envio · posição 1")).toBeVisible();
  await expect.element(screen.getByText("Aguardando envio · posição 2")).toBeVisible();
  await expect.element(screen.getByText("Em espera")).toBeVisible();
  expect(screen.getByText("Em espera").elements()).toHaveLength(1);
});

it("renders nothing for an empty queue", async () => {
  await using screen = await render(<QueuedSends runs={[]} />);
  expect(screen.container.innerHTML).toBe("");
});
