import { expect, it } from "vite-plus/test";

import { render } from "../../test/render";
import { splitUserImages } from "~/state/userImages";
import { UserImages } from "./UserImages";

it("shows sent images, inline or plain attachments, never the raw t3-context link", async () => {
  const { text, images } = splitUserImages({
    text: "veja ![shot.png](t3-context://v1/image/image_abc)",
    context: {
      version: 1,
      records: [{ kind: "image", contextId: "image_abc", attachmentId: "att-1" }],
    } as never,
    attachments: [
      { id: "att-1", name: "shot.png", type: "image" },
      { id: "att-2", name: "plain.png", type: "image" },
      { id: "att-3", name: "notes.txt", type: "file" },
    ],
  });
  expect(text).toBe("veja");
  expect(images).toEqual([
    { attachmentId: "att-1", name: "shot.png" },
    { attachmentId: "att-2", name: "plain.png" },
  ]);
  await using screen = await render(<UserImages environmentId={"env" as never} images={images} />);
  await expect.element(screen.getByText("shot.png")).toBeVisible();
  expect(screen.container.textContent).not.toContain("t3-context");
});
