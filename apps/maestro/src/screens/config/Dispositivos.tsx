import { useState } from "react";

import { Button } from "~/components/ui/button";
import {
  revokeOtherSessions,
  sessionLastSeen,
  sessionTitle,
  useClientSessions,
  useSettingsEnvironment,
} from "~/state/settings";
import { Card, CardHead, Chip, Confirm, ErrorLine, PageHead, Row, useWrite } from "./ui";

export function Dispositivos() {
  const environmentId = useSettingsEnvironment();
  const sessions = useClientSessions(environmentId);
  const [asking, setAsking] = useState(false);
  const [revoked, setRevoked] = useState<number | null>(null);
  const { busy, error, write } = useWrite();
  const others = sessions?.filter((session) => !session.current).length ?? 0;

  const revoke = async () => {
    if (environmentId === null) return;
    const result = await write(() => revokeOtherSessions(environmentId));
    setAsking(false);
    if (result.ok) setRevoked(result.value);
  };

  return (
    <>
      <PageHead
        title="Dispositivos"
        lead="Sessões com acesso a este servidor. Este aparelho não pode ser encerrado daqui."
      />
      {sessions === null ? (
        <p className="text-fg-3">Aguardando o servidor.</p>
      ) : (
        <Card>
          <CardHead title="Sessões" meta={`${sessions.length}`} />
          <ul>
            {[...sessions]
              .sort((a, b) => Number(b.current) - Number(a.current))
              .map((session) => (
                <Row
                  key={session.sessionId}
                  title={sessionTitle(session.client)}
                  detail={[session.client.ipAddress, `visto ${sessionLastSeen(session)}`]
                    .filter(Boolean)
                    .join(" · ")}
                >
                  {session.connected ? <Chip tone="ok">conectado</Chip> : null}
                  {session.current ? <Chip tone="info">este aparelho</Chip> : null}
                </Row>
              ))}
          </ul>
        </Card>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" disabled={others === 0 || busy} onClick={() => setAsking(true)}>
          Encerrar as outras sessões
        </Button>
        {revoked !== null ? (
          <span className="text-xs text-fg-2" role="status">
            {revoked === 1 ? "1 sessão encerrada." : `${revoked} sessões encerradas.`}
          </span>
        ) : null}
        {error ? <ErrorLine>{error}</ErrorLine> : null}
      </div>
      <Confirm
        open={asking}
        title="Encerrar as outras sessões?"
        description={`${others} ${others === 1 ? "aparelho perde" : "aparelhos perdem"} o acesso e precisa(m) parear de novo. Este aparelho continua conectado.`}
        action="Encerrar"
        busy={busy}
        onConfirm={revoke}
        onClose={() => setAsking(false)}
      />
    </>
  );
}
