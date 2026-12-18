// oxlint-disable effecttsgo/global-fetch -- Connection bootstrap runs outside an Effect runtime.
import { getPairingTokenFromUrl, stripPairingTokenFromUrl } from "@t3tools/shared/remote";

export type AuthState =
  | { readonly status: "authenticated" }
  | { readonly status: "unauthenticated"; readonly error?: string };

// The session cookie (t3_session) is the durable credential; the one-time token only mints it.
async function rejectionMessage(response: Response): Promise<string> {
  const body: unknown = await response.json().catch(() => null);
  const reason =
    typeof body === "object" && body !== null && "reason" in body ? String(body.reason) : null;
  return `O servidor recusou o token de pareamento (${reason ?? `HTTP ${response.status}`}).`;
}

/** Call once per page load: it consumes the pairing token in the URL. */
export async function resolveAuth(): Promise<AuthState> {
  const url = new URL(window.location.href);
  const token = getPairingTokenFromUrl(url);
  if (token !== null) {
    // Strip first so a rejected or reloaded token never lingers in the address bar or history.
    const next = stripPairingTokenFromUrl(url);
    if (next.pathname.replace(/\/+$/, "") === "/pair") next.pathname = "/";
    window.history.replaceState(window.history.state, "", next.toString());
  }

  try {
    if (token === null) {
      const session = await fetch("/api/auth/session", { credentials: "include" });
      const state: unknown = await session.json();
      const authenticated =
        typeof state === "object" && state !== null && "authenticated" in state
          ? state.authenticated === true
          : false;
      return authenticated ? { status: "authenticated" } : { status: "unauthenticated" };
    }

    const paired = await fetch("/api/auth/browser-session", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ credential: token }),
    });
    if (!paired.ok) return { status: "unauthenticated", error: await rejectionMessage(paired) };
    return { status: "authenticated" };
  } catch (cause) {
    return {
      status: "unauthenticated",
      error: `Não foi possível falar com o servidor: ${cause instanceof Error ? cause.message : String(cause)}`,
    };
  }
}
