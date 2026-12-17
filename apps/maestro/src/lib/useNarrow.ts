import { useSyncExternalStore } from "react";

const NARROW = "(width < 52rem)";

/** True below 52rem: the sidebar and the live panel become sheets. */
export function useNarrow() {
  return useSyncExternalStore(
    (notify) => {
      const media = matchMedia(NARROW);
      media.addEventListener("change", notify);
      return () => media.removeEventListener("change", notify);
    },
    () => matchMedia(NARROW).matches,
  );
}
