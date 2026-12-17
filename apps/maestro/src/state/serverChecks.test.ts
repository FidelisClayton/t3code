import { describe, expect, it, vi } from "vite-plus/test";

import { waitUntil } from "./serverChecks";

describe("waitUntil", () => {
  it("resolves and unsubscribes when the first emission is synchronous", async () => {
    const unsubscribe = vi.fn();
    await waitUntil(
      (onValue) => {
        onValue(true);
        return unsubscribe;
      },
      1000,
      "timeout",
    );
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("resolves on a later emission", async () => {
    let emit: (ready: boolean) => void = () => undefined;
    const unsubscribe = vi.fn();
    const waiting = waitUntil(
      (onValue) => {
        emit = onValue;
        onValue(false);
        return unsubscribe;
      },
      1000,
      "timeout",
    );
    emit(true);
    await waiting;
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("rejects with the message when nothing arrives in time", async () => {
    const unsubscribe = vi.fn();
    await expect(waitUntil(() => unsubscribe, 5, "sem estado")).rejects.toThrow("sem estado");
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});
