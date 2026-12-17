import claude from "~/assets/providers/claude.svg";
import openai from "~/assets/providers/openai.svg";
import { cn } from "~/lib/utils";
import { providerDisplayName } from "~/state/providers";

// A mask, so the logo takes its color from the class: Codex follows the theme, Claude keeps its coral.
const LOGOS: Record<string, { url: string; color: string }> = {
  claudeAgent: { url: claude, color: "bg-[oklch(0.68_0.135_38)]" },
  codex: { url: openai, color: "bg-fg" },
};

export function ProviderIcon({
  instanceId,
  className,
}: {
  instanceId: string;
  className?: string;
}) {
  const logo = LOGOS[instanceId];
  if (!logo) return null;
  const maskImage = `url("${logo.url}")`;
  return (
    <span
      role="img"
      aria-label={providerDisplayName(instanceId)}
      data-provider={instanceId}
      className={cn("inline-block size-3.5 shrink-0", logo.color, className)}
      style={{ maskImage, maskSize: "contain", maskRepeat: "no-repeat", maskPosition: "center" }}
    />
  );
}
