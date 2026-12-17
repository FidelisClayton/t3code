import { describe, expect, it, vi } from "vite-plus/test";

import "~/styles.css";
import { render } from "../../../test/render";
import { HtmlRender } from "./HtmlRender";

describe("HtmlRender", () => {
  it("mounts a sandboxed blob iframe and ignores height messages from other windows", async () => {
    await using screen = await render(<HtmlRender source="<p>oi</p>" />);
    const frame = await vi.waitFor(() => {
      const el = screen.container.querySelector("iframe");
      expect(el).not.toBeNull();
      return el!;
    });
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts allow-forms");
    expect(frame.src.startsWith("blob:")).toBe(true);

    const wrapper = frame.parentElement!;
    const before = wrapper.style.blockSize;
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { jsonrpc: "2.0", method: "ui/notifications/size-changed", params: { height: 500 } },
        source: window,
      }),
    );
    expect(wrapper.style.blockSize).toBe(before);
    expect(screen.container.querySelector("[role=status]")).not.toBeNull();
  });
});
