import { Check, X } from "lucide-react";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import type { deriveFirstRun } from "~/state/firstRun";

export function FirstRun({
  steps,
  onDismiss,
}: {
  steps: ReturnType<typeof deriveFirstRun>["steps"];
  onDismiss: () => void;
}) {
  const done = steps.filter((step) => step.done).length;
  return (
    <section
      aria-labelledby="primeiros-passos"
      className="rounded-xl px-4 py-3 ring-1 ring-line-strong"
    >
      <div className="mb-2 flex items-center gap-3">
        <h2 id="primeiros-passos" className="text-[15px] font-semibold">
          Primeiros passos
        </h2>
        <span className="text-xs text-fg-3 tabular-nums">
          {done} de {steps.length}
        </span>
        <Button
          size="icon"
          className="ms-auto"
          aria-label="Dispensar primeiros passos"
          onClick={onDismiss}
        >
          <X />
        </Button>
      </div>
      <ol className="m-0 grid list-none gap-x-6 gap-y-2 p-0 sm:grid-cols-2">
        {steps.map((step) => (
          <li key={step.id} className="flex items-start gap-2.5">
            <span
              aria-hidden
              className={cn(
                "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full ring-1 ring-line-strong",
                step.done && "bg-working text-on-accent ring-0",
              )}
            >
              {step.done && <Check className="size-3" strokeWidth={3} />}
            </span>
            <span className="min-w-0">
              <span className="block font-medium">
                {step.title}
                <span className="sr-only">{step.done ? ", concluído" : ", pendente"}</span>
              </span>
              <span className="block text-xs text-fg-3">{step.subtitle}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
