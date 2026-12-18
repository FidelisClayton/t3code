import * as DateTime from "effect/DateTime";
import { ChevronRight } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import {
  revokeOtherSessions,
  sessionLastSeen,
  sessionTitle,
  useClientSessions,
  useSettingsEnvironment,
} from "~/state/settings";
import { Card, CardHead, Chip, Confirm, ErrorLine, PageHead, Row, plural, useWrite } from "./ui";

type Session = NonNullable<ReturnType<typeof useClientSessions>>[number];

const STALE_MS = 7 * 24 * 60 * 60 * 1000;
const seenAt = (session: Session) =>
  DateTime.toEpochMillis(session.lastConnectedAt ?? session.issuedAt);

function SessionRow({ session }: { session: Session }) {
  return (
    <Row
      title={sessionTitle(session.client)}
      detail={[session.client.ipAddress, `visto ${sessionLastSeen(session)}`]
        .filter(Boolean)
        .join(" · ")}
    >
      {session.connected ? <Chip tone="ok">conectado</Chip> : null}
      {session.current ? <Chip tone="info">este aparelho</Chip> : null}
    </Row>
  );
}

export function Dispositivos() {
  const environmentId = useSettingsEnvironment();
  const sessions = useClientSessions(environmentId);
  const [asking, setAsking] = useState(false);
  const [revoked, setRevoked] = useState<number | null>(null);
  const { busy, error, write } = useWrite();
  const [now] = useState(() => DateTime.toEpochMillis(DateTime.nowUnsafe()));
  const sorted = [...(sessions ?? [])].sort(
    (a, b) => Number(b.current) - Number(a.current) || seenAt(b) - seenAt(a),
  );
  const stale = sorted.filter((session) => !session.current && now - seenAt(session) > STALE_MS);
  const active = sorted.filter((session) => !stale.includes(session));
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
          <CardHead
            title="Sessões"
            meta={
              <>
                {plural(sessions.length, "sessão", "sessões")}
                <Button
                  variant="outline"
                  disabled={others === 0 || busy}
                  onClick={() => setAsking(true)}
                >
                  Encerrar as outras sessões
                </Button>
              </>
            }
          />
          <ul>
            {active.map((session) => (
              <SessionRow key={session.sessionId} session={session} />
            ))}
          </ul>
          {stale.length > 0 ? (
            <details className="group border-bs border-line">
              <summary className="flex min-h-11 cursor-default list-none items-center gap-2 px-3.5 text-[13px] text-fg-2 outline-offset-[-2px] focus-visible:outline-2 focus-visible:outline-ring active:bg-hover [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover">
                <ChevronRight className="size-3.5 text-fg-3 motion-safe:transition-transform group-open:rotate-90" />
                Inativos há mais de 7 dias ({stale.length})
              </summary>
              <ul>
                {stale.map((session) => (
                  <SessionRow key={session.sessionId} session={session} />
                ))}
              </ul>
            </details>
          ) : null}
        </Card>
      )}
      {revoked !== null || error ? (
        <div className="flex flex-wrap items-center gap-3">
          {revoked !== null ? (
            <span className="text-xs text-fg-2" role="status">
              {revoked === 1 ? "1 sessão encerrada." : `${revoked} sessões encerradas.`}
            </span>
          ) : null}
          {error ? <ErrorLine>{error}</ErrorLine> : null}
        </div>
      ) : null}
      <Confirm
        open={asking}
        title="Encerrar as outras sessões?"
        description={`${others} ${others === 1 ? "aparelho perde" : "aparelhos perdem"} o acesso e precisa(m) parear de novo. Este aparelho continua conectado. Não dá para desfazer.`}
        action="Encerrar"
        busy={busy}
        onConfirm={revoke}
        onClose={() => setAsking(false)}
      />
    </>
  );
}
