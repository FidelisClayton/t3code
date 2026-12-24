import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as DateTime from "effect/DateTime";
import * as Atom from "effect/reactivity/Atom";

import { environmentThreadShells } from "./atoms";
import { appAtomRegistry } from "./registry";
import { SESSION_START, sessionRecap, supervisorAtom } from "./supervisor";
import type { Recap } from "../../supervisor/contract.ts";

const KEYS = {
  leftAt: "maestro.leftAt",
  returnedAt: "maestro.returnedAt",
  lastRoute: "maestro.lastRoute",
} as const;

/** The browser-kept anchor of "Onde eu estava?". `lastVisitedAt` is not used: it moves while you read. */
export interface ResumeAnchor {
  readonly leftAt: string | null;
  readonly returnedAt: string | null;
  readonly lastRoute: string | null;
}

export const FIRST_USE: ResumeAnchor = { leftAt: null, returnedAt: null, lastRoute: null };

/** localStorage can throw (blocked site data, private windows), so every access is guarded. */
export function readAnchor(
  storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage,
): ResumeAnchor {
  try {
    return {
      leftAt: storage?.getItem(KEYS.leftAt) ?? null,
      returnedAt: storage?.getItem(KEYS.returnedAt) ?? null,
      lastRoute: storage?.getItem(KEYS.lastRoute) ?? null,
    };
  } catch {
    return FIRST_USE;
  }
}

function writeKey(key: keyof typeof KEYS, value: string) {
  try {
    globalThis.localStorage.setItem(KEYS[key], value);
  } catch {
    // Storage is unavailable: resume then shows the first-use state.
  }
}

export type ResumeShell = Pick<
  EnvironmentThreadShell,
  | "environmentId"
  | "id"
  | "projectId"
  | "title"
  | "hasPendingApprovals"
  | "hasPendingUserInput"
  | "latestRun"
  | "source"
>;

export interface SinceEntry {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly projectId: ProjectId;
  readonly title: string;
  readonly change: "waiting" | "failed" | "finished";
  /** ISO time of the change. */
  readonly at: string;
}

/**
 * Each agent whose current state began between `leftAt` and `returnedAt`, listed once: the shell
 * keeps only the latest run, so this is not an event log.
 */
export function sinceYouLeft(
  shells: ReadonlyArray<ResumeShell>,
  anchor: ResumeAnchor,
): ReadonlyArray<SinceEntry> {
  if (anchor.leftAt === null || anchor.returnedAt === null) return [];
  const from = Date.parse(anchor.leftAt);
  const to = Date.parse(anchor.returnedAt);
  const inWindow = (iso: string | null | undefined): iso is string => {
    if (iso == null) return false;
    const time = Date.parse(iso);
    return time > from && time <= to;
  };
  const entries: SinceEntry[] = [];
  for (const shell of shells) {
    const request = shell.source.pendingRuntimeRequest;
    const requestAt = request === null ? null : DateTime.formatIso(request.createdAt);
    const runAt = shell.latestRun?.completedAt;
    let change: SinceEntry["change"] | null = null;
    let at: string | null = null;
    if ((shell.hasPendingApprovals || shell.hasPendingUserInput) && inWindow(requestAt)) {
      [change, at] = ["waiting", requestAt];
    } else if (inWindow(runAt) && shell.latestRun?.status === "failed") {
      [change, at] = ["failed", runAt];
    } else if (inWindow(runAt) && shell.latestRun?.status === "completed") {
      [change, at] = ["finished", runAt];
    }
    if (change === null || at === null) continue;
    entries.push({
      environmentId: shell.environmentId,
      threadId: shell.id,
      projectId: shell.projectId,
      title: shell.title,
      change,
      at,
    });
  }
  return entries;
}

/** Where "Retomar" goes back to. Null on first use, when there is no `leftAt`. */
export function resumeTarget(anchor: ResumeAnchor): { readonly route: string } | null {
  return anchor.leftAt === null || anchor.lastRoute === null ? null : { route: anchor.lastRoute };
}

/** "N min" away: `returnedAt` minus `leftAt`, so changes watched after returning are not added. */
export function minutesAway(anchor: ResumeAnchor): number {
  if (anchor.leftAt === null || anchor.returnedAt === null) return 0;
  return Math.max(
    0,
    Math.round((Date.parse(anchor.returnedAt) - Date.parse(anchor.leftAt)) / 60_000),
  );
}

/** The recap row's window replaces the localStorage one (KTD6); the route still comes from the browser. */
export function effectiveAnchor(local: ResumeAnchor, recap: Recap | null): ResumeAnchor {
  if (recap === null) return local;
  const iso = (ms: number) => DateTime.formatIso(DateTime.makeUnsafe(ms));
  return {
    leftAt: iso(recap.leftAt),
    returnedAt: iso(recap.returnedAt),
    lastRoute: local.lastRoute,
  };
}

// keepAlive: the card subscribes only while open; without it, writes made while closed are dropped.
const anchorAtom = Atom.keepAlive(Atom.make<ResumeAnchor>(readAnchor()));

const syncAnchor = () => appAtomRegistry.set(anchorAtom, readAnchor());

/** Records the last Tarefa route the user was on. */
export function saveLastRoute(route: string) {
  writeKey("lastRoute", route);
  syncAnchor();
}

/**
 * Writes `leftAt` when the window is hidden or unloads and `returnedAt` when it shows again and on
 * load. Call once at startup; the returned function removes the listeners.
 */
export function trackResume(): () => void {
  const returned = () => {
    writeKey("returnedAt", DateTime.formatIso(DateTime.nowUnsafe()));
    syncAnchor();
  };
  const left = () => writeKey("leftAt", DateTime.formatIso(DateTime.nowUnsafe()));
  const onVisibility = () => (document.visibilityState === "hidden" ? left() : returned());
  returned();
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", left);
  return () => {
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", left);
  };
}

export interface ResumeState {
  /** The supervisor's prose for the window, or null when it has none. */
  readonly recap: string | null;
  readonly leftAt: string | null;
  readonly since: ReadonlyArray<SinceEntry>;
  readonly target: { readonly route: string } | null;
  readonly minutes: number;
}

const resumeAtom = Atom.make((get): ResumeState => {
  const recap = sessionRecap(get(supervisorAtom), SESSION_START);
  const anchor = effectiveAnchor(get(anchorAtom), recap);
  return {
    recap: recap?.text ?? null,
    leftAt: anchor.leftAt,
    since: sinceYouLeft(get(environmentThreadShells.navigationThreadShellsAtom), anchor),
    target: resumeTarget(anchor),
    minutes: minutesAway(anchor),
  };
});

/** "Você parou aqui" and "Desde que você saiu". */
export const useResume = (): ResumeState => useAtomValue(resumeAtom);
