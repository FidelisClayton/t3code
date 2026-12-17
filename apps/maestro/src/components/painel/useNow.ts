import * as DateTime from "effect/DateTime";
import { useEffect, useState } from "react";

const nowMs = () => DateTime.toEpochMillis(DateTime.nowUnsafe());

/** Epoch ms that refreshes on a slow timer (never faster than 30 s), so ages and bars stay current. */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(nowMs);
  useEffect(() => {
    // oxlint-disable-next-line effecttsgo/global-timers -- a browser clock for ages and bars, outside an Effect runtime.
    const id = setInterval(() => setNow(nowMs()), Math.max(intervalMs, 30_000));
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
