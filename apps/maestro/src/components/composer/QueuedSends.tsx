export interface QueuedRun {
  readonly id: string;
  readonly position: number | null;
  readonly held: boolean;
  readonly text: string;
}

/** Messages sent while the agent was busy, waiting for their turn. */
export function QueuedSends({ runs }: { runs: ReadonlyArray<QueuedRun> }) {
  if (runs.length === 0) return null;
  return (
    <ul aria-label="Envios na fila" className="m-0 flex list-none flex-col gap-1 p-0">
      {runs.map((run) => (
        <li
          key={run.id}
          className="flex min-w-0 items-center gap-2 rounded-lg px-3 py-1.5 text-xs text-fg-2 ring-1 ring-line"
        >
          <span className="shrink-0 font-medium text-fg tabular-nums">
            Aguardando envio{run.position !== null ? ` · posição ${run.position}` : ""}
          </span>
          {run.held ? (
            <span className="shrink-0 rounded-md bg-amber-wash px-1.5 py-0.5 font-semibold text-amber-ink">
              Em espera
            </span>
          ) : null}
          <span className="min-w-0 flex-1 truncate text-fg-3">{run.text}</span>
        </li>
      ))}
    </ul>
  );
}
