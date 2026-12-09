import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useSyncExternalStore } from "react";
import type { ThreadRef } from "~/state/thread";

export type Route = { name: "home" } | { name: "thread"; ref: ThreadRef };

const HOME: Route = { name: "home" };

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/");
  if (parts.length !== 3 || parts[0] !== "t" || !parts[1] || !parts[2]) return HOME;
  try {
    return {
      name: "thread",
      ref: {
        environmentId: EnvironmentId.make(decodeURIComponent(parts[1])),
        threadId: ThreadId.make(decodeURIComponent(parts[2])),
      },
    };
  } catch {
    return HOME; // malformed percent-encoding
  }
}

export function buildHash(route: Route): string {
  if (route.name === "home") return "#/";
  const { environmentId, threadId } = route.ref;
  return `#/t/${encodeURIComponent(environmentId)}/${encodeURIComponent(threadId)}`;
}

export function navigate(route: Route): void {
  window.location.hash = buildHash(route);
}

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

// useSyncExternalStore needs a stable snapshot: the hash string, parsed per render.
export function useRoute(): Route {
  return parseHash(useSyncExternalStore(subscribe, () => window.location.hash));
}
