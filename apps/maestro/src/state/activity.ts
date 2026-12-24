import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ForkActivityFeedResult } from "@t3tools/contracts/forkOrchestrationV2";
import { useEffect, useState } from "react";

import { KIND_TYPES, toActivityEntry, type ActivityEntry, type ActivityKind } from "./activityLog";
import { loadActivityFeed } from "./fork";

export const ACTIVITY_PAGE = 50;

type Cursor = NonNullable<ForkActivityFeedResult["next"]>;

interface Feed {
  readonly key: string;
  readonly entries: ReadonlyArray<ActivityEntry>;
  readonly next: Cursor | null;
  readonly loading: boolean;
  readonly error: string | null;
}

const fetchPage = async (
  environmentId: EnvironmentId,
  projectId: ProjectId,
  kind: ActivityKind | null,
  before: Cursor | null,
) => {
  const result = await loadActivityFeed(environmentId, {
    projectId,
    ...(kind ? { kinds: KIND_TYPES[kind] } : {}),
    ...(before ? { before } : {}),
    limit: ACTIVITY_PAGE,
  });
  return result.ok
    ? {
        ok: true as const,
        entries: result.value.items.map(toActivityEntry),
        next: result.value.next ?? null,
      }
    : result;
};

/** Pages of a project's tool activity, newest first, read from the server's turn items. */
export function useActivityFeed(
  environmentId: EnvironmentId,
  projectId: ProjectId,
  kind: ActivityKind | null,
) {
  const [attempt, setAttempt] = useState(0);
  const key = `${environmentId}\u0000${projectId}\u0000${kind ?? ""}\u0000${attempt}`;
  const [feed, setFeed] = useState<Feed | null>(null);

  useEffect(() => {
    let live = true;
    void fetchPage(environmentId, projectId, kind, null).then((page) => {
      if (!live) return;
      setFeed(
        page.ok
          ? { key, entries: page.entries, next: page.next, loading: false, error: null }
          : { key, entries: [], next: null, loading: false, error: page.error },
      );
    });
    return () => {
      live = false;
    };
  }, [key, environmentId, projectId, kind]);

  const current = feed?.key === key ? feed : null;
  const loadMore = () => {
    if (!current || current.loading || !current.next) return;
    setFeed({ ...current, loading: true, error: null });
    void fetchPage(environmentId, projectId, kind, current.next).then((page) =>
      setFeed((latest) => {
        if (latest?.key !== key) return latest;
        if (!page.ok) return { ...latest, loading: false, error: page.error };
        return {
          ...latest,
          entries: [...latest.entries, ...page.entries],
          next: page.next,
          loading: false,
          error: null,
        };
      }),
    );
  };
  return {
    entries: current?.entries ?? [],
    loading: current === null || current.loading,
    error: current?.error ?? null,
    more: current?.next != null,
    loadMore,
    retry: () => (current?.next ? loadMore() : setAttempt((n) => n + 1)),
  };
}
