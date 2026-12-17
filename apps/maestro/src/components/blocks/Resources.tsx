import type { MarkdownResourcesDefinition } from "@t3tools/shared/markdownBlocks/markdownResources";

import { Card, Chip, Details } from "./parts";

type Item = MarkdownResourcesDefinition["items"][number];

const COVERAGE = { all: "Tudo", subset: "Parcial", unknown: "Cobertura desconhecida" };
const CHECKS = { passing: "Checks ok", failing: "Checks falhando", pending: "Checks pendentes" };

function ItemRow({ item }: { item: Item }) {
  const bits = [
    ...(item.meta ?? []).map((m) => `${m.label}: ${m.value}`),
    item.diff
      ? [
          item.diff.additions !== undefined && `+${item.diff.additions}`,
          item.diff.deletions !== undefined && `−${item.diff.deletions}`,
          item.diff.files !== undefined && `${item.diff.files} arquivos`,
        ]
          .filter(Boolean)
          .join(" ")
      : null,
    item.checks ? CHECKS[item.checks] : null,
    item.review ? `Revisão: ${item.review}` : null,
    item.comments ? `${(item.comments.human ?? 0) + (item.comments.agent ?? 0)} comentários` : null,
  ].filter(Boolean);
  const isExternal = item.url?.startsWith("http");
  return (
    <li className={item.stale ? "opacity-70" : undefined}>
      <span className="flex flex-wrap items-baseline gap-x-1.5">
        {item.id ? <span className="font-mono text-xs text-fg-3">{item.id}</span> : null}
        {item.url && isExternal ? (
          <a href={item.url} target="_blank" rel="noopener noreferrer" className="font-medium">
            {item.title}
          </a>
        ) : (
          <span className="font-medium">{item.title}</span>
        )}
        {item.state ? <Chip>{item.state}</Chip> : null}
        {item.stale ? <span className="text-xs text-fg-3">Último estado conhecido</span> : null}
      </span>
      {item.summary ? <span className="block text-fg-2">{item.summary}</span> : null}
      {bits.length > 0 ? <span className="block text-xs text-fg-3">{bits.join(" · ")}</span> : null}
      {item.next ? <span className="block text-xs text-fg-2">Próximo: {item.next}</span> : null}
    </li>
  );
}

export function Resources({ resources }: { resources: MarkdownResourcesDefinition }) {
  const flat = resources.items.filter((item) => item.group === undefined);
  const groups = (resources.groups ?? [])
    .map((group) => ({ ...group, items: resources.items.filter((i) => i.group === group.id) }))
    .filter((group) => group.items.length > 0);
  const list = (items: Item[]) => (
    <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
      {items.map((item) => (
        <ItemRow key={`${item.id ?? ""}${item.title}`} item={item} />
      ))}
    </ul>
  );
  return (
    <Card label={resources.title}>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h4 className="m-0 text-[13px] font-semibold">{resources.title}</h4>
        <Chip tone={resources.coverage === "all" ? "ok" : "warn"}>
          {COVERAGE[resources.coverage]}
        </Chip>
        {resources.scope ? <span className="text-xs text-fg-3">{resources.scope}</span> : null}
        {resources.asOf ? <span className="text-xs text-fg-3">em {resources.asOf}</span> : null}
      </div>
      {resources.correction ? <p className="m-0 text-amber-ink">{resources.correction}</p> : null}
      {flat.length > 0 ? list(flat) : null}
      {groups.map((group) => (
        <Details
          key={group.id}
          open={!group.collapsed}
          summary={
            <span className="font-medium">
              {group.label} <span className="text-fg-3">({group.items.length})</span>
            </span>
          }
        >
          {list(group.items)}
        </Details>
      ))}
      {resources.items.length === 0 ? <p className="m-0 text-fg-3">Nenhum item.</p> : null}
      {resources.caveat ? <p className="m-0 text-xs text-fg-3">{resources.caveat}</p> : null}
    </Card>
  );
}
