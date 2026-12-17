import { Folder, GitBranch } from "lucide-react";

import { StaticChip } from "./PickerMenu";

const tail = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;

/** The folder the agent works in: the project, and its worktree when the thread has one. */
export function FolderChip({ root, worktree }: { root: string | null; worktree?: string | null }) {
  const path = worktree ?? root;
  if (!path) return null;
  return (
    <StaticChip>
      <Folder className="size-3.5 shrink-0" aria-hidden />
      <span className="max-w-64 truncate">{root ?? path}</span>
      {worktree ? (
        <>
          <GitBranch className="size-3 shrink-0" aria-hidden />
          <span className="truncate">{tail(worktree)}</span>
        </>
      ) : null}
    </StaticChip>
  );
}
