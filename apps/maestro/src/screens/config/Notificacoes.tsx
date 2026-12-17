import { useState } from "react";

import {
  readNotificationPrefs,
  writeNotificationPrefs,
  type NotificationPrefs,
} from "~/state/settings";
import { Card, PageHead, Row, Switch } from "./ui";

const OPTIONS: ReadonlyArray<{ key: keyof NotificationPrefs; title: string; detail: string }> = [
  {
    key: "decisions",
    title: "Decisões esperando você",
    detail: "Aprovações e perguntas de um agente.",
  },
  { key: "finished", title: "Agente terminou", detail: "Uma conversa chegou ao fim da tarefa." },
  { key: "failed", title: "Agente falhou", detail: "Uma execução parou com erro." },
];

export function Notificacoes() {
  const [prefs, setPrefs] = useState(readNotificationPrefs);
  const set = (key: keyof NotificationPrefs, value: boolean) => {
    const next = { ...prefs, [key]: value };
    writeNotificationPrefs(next);
    setPrefs(next);
  };
  return (
    <>
      <PageHead
        title="Notificações"
        lead="Ficam só neste navegador. Não são enviadas ao servidor nem seguem você para outro aparelho."
      />
      <Card>
        <ul>
          {OPTIONS.map(({ key, title, detail }) => (
            <Row key={key} title={title} detail={detail}>
              <Switch checked={prefs[key]} label={title} onChange={(next) => set(key, next)} />
            </Row>
          ))}
        </ul>
      </Card>
    </>
  );
}
