import type { Route } from "~/router";

// Placeholder until U8 builds "Ao vivo". `route` tells it which tarefa, if any, is open.
export function Inspector(_props: { route: Route }) {
  return (
    <aside aria-label="Ao vivo" className="h-full w-[300px] p-4">
      <h2 className="text-xs font-medium text-fg-3">Ao vivo</h2>
    </aside>
  );
}
