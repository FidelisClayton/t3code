import { useState } from "react";

import { Button } from "~/components/ui/button";
import {
  recordChange,
  sameSet,
  saveSettings,
  setDisabled,
  useServerSettings,
  useSettingsEnvironment,
  useToolsList,
  type Changes,
} from "~/state/settings";
import { Card, CardHead, Changed, ErrorLine, PageHead, Row, Switch, plural, useWrite } from "./ui";

export function Skills() {
  const environmentId = useSettingsEnvironment();
  const settings = useServerSettings(environmentId);
  const tools = useToolsList(environmentId);
  const [saved, setSaved] = useState<ReadonlyArray<string> | null>(null);
  const [draft, setDraft] = useState<ReadonlyArray<string> | null>(null);
  const [changes, setChanges] = useState<Changes>({});
  const [query, setQuery] = useState("");
  const { busy, error, write } = useWrite();

  if (environmentId === null || settings === null || tools === null) {
    return <PageHead title="Skills" lead="Aguardando o servidor." />;
  }
  const baseline = saved ?? settings.disabledSkills;
  const disabled = draft ?? baseline;
  const dirty = !sameSet(disabled, baseline);

  const touched = [...new Set([...baseline, ...disabled])].filter(
    (name) => baseline.includes(name) !== disabled.includes(name),
  );

  const save = async () => {
    const result = await write(() =>
      saveSettings(environmentId, { disabledSkills: [...disabled] }),
    );
    if (!result.ok) return;
    setChanges((all) =>
      touched.reduce(
        (next, name) =>
          disabled.includes(name)
            ? recordChange(next, name, "ativa", "desativada")
            : recordChange(next, name, "desativada", "ativa"),
        all,
      ),
    );
    setSaved(disabled);
    setDraft(null);
  };

  const needle = query.trim().toLowerCase();
  const shown = tools.skills.filter(
    (skill) =>
      needle === "" ||
      skill.name.toLowerCase().includes(needle) ||
      (skill.description ?? "").toLowerCase().includes(needle),
  );
  const groups = new Map<string, typeof shown>();
  for (const skill of shown) {
    for (const provider of skill.providers.length > 0 ? skill.providers : ["outros"]) {
      groups.set(provider, [...(groups.get(provider) ?? []), skill]);
    }
  }

  return (
    <>
      <PageHead
        title="Skills"
        lead="Skills que os agentes podem carregar. Desativar vale para todo o servidor."
      />
      <input
        type="search"
        aria-label="Buscar skills"
        placeholder="Buscar por nome ou descrição"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        className="h-8 min-w-0 rounded-lg border border-line-strong bg-surface px-2.5 text-[13px] text-fg outline-offset-1 focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:h-11"
      />
      {shown.length === 0 ? <p className="text-fg-2">Nenhuma skill encontrada.</p> : null}
      {[...groups].map(([provider, skills]) => (
        <Card key={provider}>
          <CardHead title={provider} meta={plural(skills.length, "skill", "skills")} />
          <ul>
            {skills.map((skill) => {
              const off = disabled.includes(skill.name);
              const changed = changes[skill.name];
              const toggle = () => setDraft(setDisabled(disabled, skill.name, !off));
              return (
                <Row
                  key={skill.name}
                  title={skill.name}
                  detail={skill.description}
                  wrapDetail
                  onActivate={toggle}
                >
                  {changed ? <Changed before={changed.before} after={changed.after} /> : null}
                  <Switch checked={!off} label={`${skill.name} ativa`} onChange={toggle} />
                </Row>
              );
            })}
          </ul>
        </Card>
      ))}
      {dirty ? (
        <div className="sticky inset-be-0 z-10 flex flex-wrap items-center gap-3 rounded-xl border border-line-strong bg-surface px-3.5 py-2">
          <span className="me-auto text-[13px] text-fg">
            {plural(touched.length, "alteração", "alterações")}
          </span>
          {error ? <ErrorLine>{error}</ErrorLine> : null}
          <Button variant="ghost" onClick={() => setDraft(null)}>
            Descartar
          </Button>
          <Button variant="primary" disabled={busy} onClick={save}>
            Salvar
          </Button>
        </div>
      ) : null}
    </>
  );
}
