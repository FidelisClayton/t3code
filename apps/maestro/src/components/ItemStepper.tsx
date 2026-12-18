const BUTTON =
  "grid size-6 pointer-coarse:size-11 cursor-default place-items-center rounded-md text-fg-2 outline-offset-1 focus-visible:outline-2 focus-visible:outline-accent active:bg-hover disabled:opacity-40 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover";

/** "7 / 11 ↑↓": steps through a list of items without leaving the detail. */
export function ItemStepper({
  index,
  count,
  onStep,
  label = "itens",
}: {
  index: number;
  count: number;
  onStep: (step: 1 | -1) => void;
  label?: string;
}) {
  return (
    <div role="group" aria-label={`Navegar entre ${label}`} className="flex items-center gap-1">
      <span className="text-xs text-fg-3 tabular-nums" aria-live="polite">
        {index + 1} / {count}
      </span>
      <button
        type="button"
        aria-label="Anterior"
        disabled={count < 2}
        onClick={() => onStep(-1)}
        className={BUTTON}
      >
        ↑
      </button>
      <button
        type="button"
        aria-label="Próximo"
        disabled={count < 2}
        onClick={() => onStep(1)}
        className={BUTTON}
      >
        ↓
      </button>
    </div>
  );
}
