import { useCleanChat } from "~/lib/chatView";
import { Card, PageHead, Row, Switch } from "./ui";

export function Conversa() {
  const [clean, setClean] = useCleanChat();
  return (
    <>
      <PageHead title="Conversa" lead="Como as conversas aparecem neste navegador." />
      <Card>
        <ul>
          <Row
            title="Conversa limpa"
            detail="Esconde ferramentas e raciocínio. Mostra só as mensagens, os pedidos e os cartões."
            wrapDetail
            onActivate={() => setClean(!clean)}
          >
            <Switch checked={clean} label="Conversa limpa" onChange={setClean} />
          </Row>
        </ul>
      </Card>
    </>
  );
}
