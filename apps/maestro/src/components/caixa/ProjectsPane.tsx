import { cn } from "~/lib/utils";

export interface ProjectCount {
  readonly id: string;
  readonly title: string;
  readonly count: number;
}

/** Left pane: "Todos" and each project with its number of waiting requests. */
export function ProjectsPane({
  projects,
  total,
  active,
  onPick,
}: {
  projects: ReadonlyArray<ProjectCount>;
  total: number;
  active: string | null;
  onPick: (id: string | null) => void;
}) {
  const row = (id: string | null, title: string, count: number) => (
    <li key={id ?? "all"}>
      <button
        type="button"
        aria-pressed={active === id}
        onClick={() => onPick(id)}
        className={cn(
          "flex w-full cursor-default items-center gap-2 rounded-md px-2.5 py-1.5 text-start text-[13px] outline-offset-[-2px] focus-visible:outline-2 focus-visible:outline-accent active:bg-hover",
          active === id
            ? "bg-accent-wash font-medium"
            : "[@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover",
        )}
      >
        <span className="min-w-0 flex-1 truncate">{title}</span>
        <span className="text-xs text-fg-3 tabular-nums">{count}</span>
      </button>
    </li>
  );
  return (
    <nav
      aria-label="Projetos"
      className="hidden w-[200px] shrink-0 overflow-y-auto border-e border-line p-2 @min-[56rem]:block"
    >
      <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
        {row(null, "Todos", total)}
        {projects.map((p) => row(p.id, p.title, p.count))}
      </ul>
    </nav>
  );
}
