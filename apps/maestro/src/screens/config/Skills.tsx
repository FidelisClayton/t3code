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
import { Card, CardHead, Changed, Chip, ErrorLine, PageHead, Row, Switch, useWrite } from "./ui";

export function Skills() {
  const environmentId = useSettingsEnvironment();
  const settings = useServerSettings(environmentId);
  const tools = useToolsList(environmentId);
  const [saved, setSaved] = useState<ReadonlyArray<string> | null>(null);
  const [draft, setDraft] = useState<ReadonlyArray<string> | null>(null);
  const [changes, setChanges] = useState<Changes>({});
  const { busy, error, write } = useWrite();

  if (environmentId === null || settings === null || tools === null) {
    return <PageHead title="Skills" lead="Aguardando o servidor." />;
  }
  const baseline = saved ?? settings.disabledSkills;
  const disabled = draft ?? baseline;
  const dirty = !sameSet(disabled, baseline);

  const save = async () => {
    const result = await write(() =>
      saveSettings(environmentId, { disabledSkills: [...disabled] }),
    );
    if (!result.ok) return;
    const touched = [...new Set([...baseline, ...disabled])].filter(
      (name) => baseline.includes(name) !== disabled.includes(name),
    );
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

  return (
    <>
      <PageHead
        title="Skills"
        lead="Skills que os agentes podem carregar. Desativar vale para todo o servidor."
      />
      <Card>
        <CardHead title="Skills" meta={`${tools.skills.length}`} />
        <ul>
          {tools.skills.map((skill) => {
            const off = disabled.includes(skill.name);
            const changed = changes[skill.name];
            return (
              <Row key={skill.name} title={skill.name} detail={skill.description}>
                {changed ? <Changed before={changed.before} after={changed.after} /> : null}
                {skill.providers.map((provider) => (
                  <Chip key={provider}>{provider}</Chip>
                ))}
                <Switch
                  checked={!off}
                  label={`${skill.name} ativa`}
                  onChange={(on) => setDraft(setDisabled(disabled, skill.name, !on))}
                />
              </Row>
            );
          })}
        </ul>
      </Card>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" disabled={!dirty || busy} onClick={save}>
          Salvar alterações
        </Button>
        {dirty ? (
          <Button variant="ghost" onClick={() => setDraft(null)}>
            Descartar
          </Button>
        ) : null}
        {error ? <ErrorLine>{error}</ErrorLine> : null}
      </div>
    </>
  );
}
