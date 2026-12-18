// oxlint-disable effecttsgo/global-date, effecttsgo/global-timers -- UI code runs in React handlers and hooks, outside an Effect runtime.
import { useEffect, useState } from "react";

import { Button } from "~/components/ui/button";
import { endFocus, startFocus, useActiveFocus } from "~/state/focus";
import { useHeldKeys } from "~/state/inbox";
import { unavailableReason, useSupervisor } from "~/state/supervisor";
import { navigate } from "~/router";

const MINUTES = [25, 50, 90] as const;

/** R12-R15: start, watch and end a focus block from the toolbar. */
export function FocusControl() {
  const focus = useActiveFocus();
  const supervisor = useSupervisor();
  const heldCount = useHeldKeys().size;
  const [picking, setPicking] = useState(false);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (focus === null) return;
    // A block that starts later must count from the current clock, not from the last tick.
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 15_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [focus]);

  async function run(request: Promise<boolean>) {
    setPicking(false);
    setFailed(!(await request));
  }

  // Without the supervisor there is no endpoint to start a block, so the button is not offered;
  // the "Supervisor fora do ar" badge says why.
  if (focus === null) {
    return (
      <>
        {failed && (
          <span role="alert" className="text-xs text-amber-ink">
            Não foi possível alterar o foco
          </span>
        )}
        {!supervisor.connected ? null : picking ? (
          MINUTES.map((minutes) => (
            <Button key={minutes} variant="outline" onClick={() => void run(startFocus(minutes))}>
              {minutes} min
            </Button>
          ))
        ) : (
          <Button variant="outline" onClick={() => setPicking(true)}>
            Foco
          </Button>
        )}
      </>
    );
  }
  const minutesLeft = Math.max(0, Math.ceil((focus.endsAt - now) / 60_000));
  return (
    <>
      {failed && (
        <span role="alert" className="text-xs text-amber-ink">
          Não foi possível alterar o foco
        </span>
      )}
      <span className="rounded-full bg-accent-wash px-2 py-0.5 text-xs text-accent-ink">
        {unavailableReason(supervisor) === null ? "Foco" : "Foco sem triagem"} · {minutesLeft} min
      </span>
      {heldCount > 0 && (
        <Button variant="ghost" onClick={() => navigate({ name: "caixa", ref: null })}>
          {heldCount} {heldCount === 1 ? "guardado" : "guardados"}
        </Button>
      )}
      <Button variant="outline" onClick={() => void run(endFocus())}>
        Encerrar
      </Button>
    </>
  );
}
