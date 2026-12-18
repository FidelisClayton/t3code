import { Check } from "lucide-react";

import type { ThreadStatus } from "~/state/shell";

export const STATUS_LABEL: Record<ThreadStatus, string> = {
  waiting: "Aguardando você",
  working: "Trabalhando",
  error: "Com erro",
  done: "Concluída",
  idle: "Ociosa",
};

/** `decorative` hides the glyph from screen readers where the text beside it already says the status. */
export function StatusIcon({
  status,
  size = 10,
  decorative,
}: {
  status: ThreadStatus;
  size?: number;
  decorative?: boolean;
}) {
  const label = STATUS_LABEL[status];
  const a11y = decorative
    ? ({ "aria-hidden": true } as const)
    : { role: "img", "aria-label": label };
  if (status === "done") {
    return (
      <Check
        {...a11y}
        width={size + 2}
        height={size + 2}
        strokeWidth={2.75}
        className="-mx-px shrink-0 text-fg-2"
      />
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 10 10" {...a11y} className="shrink-0">
      {status === "working" && (
        <>
          <circle cx="5" cy="5" r="4.2" fill="none" stroke="var(--running)" strokeWidth="1" />
          <circle cx="5" cy="5" r="2.2" fill="var(--running)" />
        </>
      )}
      {status === "idle" && (
        <rect x="1" y="1" width="8" height="8" rx="1.5" fill="var(--stopped)" />
      )}
      {status === "error" && <circle cx="5" cy="5" r="4.2" fill="var(--del)" />}
      {status === "waiting" && (
        <path
          d="M5 0.8 9.4 9 0.6 9Z"
          fill="var(--amber)"
          stroke="var(--amber)"
          strokeWidth="0.8"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}
