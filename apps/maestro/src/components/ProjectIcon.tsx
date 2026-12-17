import { useAtomValue } from "@effect/atom-react";
import { isProjectFaviconFallbackUrl } from "@t3tools/shared/projectFavicon";
import { useState } from "react";

import { cn } from "~/lib/utils";
import { deriveProjectIdentity } from "~/lib/projectIdentity";
import type { ProjectSummary } from "~/state/shell";
import { projectFaviconUrlAtom } from "~/state/projectFavicon";

export function ProjectIcon(props: { project: ProjectSummary; className?: string }) {
  const { project, className } = props;
  const src = useAtomValue(
    projectFaviconUrlAtom({ environmentId: project.environmentId, cwd: project.workspaceRoot }),
  );
  const [failed, setFailed] = useState<string | null>(null);
  if (src && !isProjectFaviconFallbackUrl(src) && failed !== src) {
    return (
      <img
        src={src}
        alt=""
        className={cn("size-4 shrink-0 rounded-[25%] object-contain", className)}
        onError={() => setFailed(src)}
      />
    );
  }
  const { monogram, colorClass } = deriveProjectIdentity(project.title);
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-4 shrink-0 items-center justify-center rounded-[25%] font-mono text-[9px] leading-none font-bold",
        colorClass,
        className,
      )}
      style={{ backgroundColor: "color-mix(in srgb, currentColor 14%, transparent)" }}
    >
      {monogram}
    </span>
  );
}
