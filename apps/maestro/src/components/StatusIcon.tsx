import { Check } from "lucide-react";

import type { ThreadStatus } from "~/state/shell";

export const STATUS_LABEL: Record<ThreadStatus, string> = {
  waiting: "Aguardando você",
  working: "Trabalhando",
  error: "Com erro",
  done: "Concluída",
  idle: "Ociosa",
};

export function StatusIcon({ status, size = 10 }: { status: ThreadStatus; size?: number }) {
  const label = STATUS_LABEL[status];
  if (status === "done") {
    return (
      <Check
        role="img"
        aria-label={label}
        width={size + 2}
        height={size + 2}
        strokeWidth={2.75}
        className="-mx-px shrink-0 text-fg-2"
      />
    );
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 10 10"
      role="img"
      aria-label={label}
      className="shrink-0"
    >
      {status === "working" && (
        <circle cx="5" cy="5" r="4.2" fill="var(--working)" className="motion-safe:animate-pulse" />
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
