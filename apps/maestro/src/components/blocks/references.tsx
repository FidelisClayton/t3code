import { Tooltip } from "@base-ui/react/tooltip";
import type { MarkdownReferenceDefinition } from "@t3tools/contracts/forkOrchestrationV2";
import { extractMarkdownReferenceDefinitions } from "@t3tools/shared/markdownReferences";
import { createContext, use, type ReactNode } from "react";

type References = ReadonlyMap<string, MarkdownReferenceDefinition>;

export const NO_REFERENCES: References = new Map();
export const ReferenceContext = createContext<References>(NO_REFERENCES);

const REFERENCE_FENCE = /(?:`{3,}|~{3,})[ \t]*reference\b/;

/** The titles a message's `reference` fences define; ordinary prose skips the extra parse. */
export function collectReferences(text: string): References {
  if (!REFERENCE_FENCE.test(text)) return NO_REFERENCES;
  return new Map(extractMarkdownReferenceDefinitions(text).map((d) => [d.id, d]));
}

/** Text that stands for a reference: title and summary on hover, plain text when undefined. */
export function ReferenceLabel({ id, children }: { id: string; children: ReactNode }) {
  const definition = use(ReferenceContext).get(id);
  if (!definition) return <>{children}</>;
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        render={<span tabIndex={0} />}
        className="cursor-help underline decoration-fg-3 decoration-dotted underline-offset-2 outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
      >
        {children}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={6}>
          <Tooltip.Popup className="z-50 max-w-xs rounded-md bg-popover px-2 py-1 text-xs shadow-[var(--shadow-pop)] ring-1 ring-line-strong">
            <span className="block font-medium">{definition.title}</span>
            {definition.summary ? (
              <span className="block text-fg-2">{definition.summary}</span>
            ) : null}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
