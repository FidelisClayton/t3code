import { useAtomValue } from "@effect/atom-react";
import { parseThreadKey, threadKey } from "@t3tools/client-runtime/state/entities";
import type { ThreadPullRequestLink } from "@t3tools/contracts/threadPullRequest";
import * as Atom from "effect/reactivity/Atom";

import { environmentThreadShells } from "./atoms";
import type { ThreadRef } from "./commands";

const NONE: ReadonlyArray<ThreadPullRequestLink> = [];

const pullRequestsAtom = Atom.family((key: string) => {
  const shellAtom = environmentThreadShells.threadShellAtom(parseThreadKey(key));
  return Atom.make((get) => get(shellAtom)?.pullRequests ?? NONE);
});

/** The pull requests linked to an agent. They ride on the always-live shell, so no detail subscription. */
export const usePullRequests = (ref: ThreadRef): ReadonlyArray<ThreadPullRequestLink> =>
  useAtomValue(pullRequestsAtom(threadKey(ref)));
