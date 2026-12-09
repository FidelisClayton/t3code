/** The server is the page origin: Vite proxies /api, /ws and /.well-known to it in dev. */
export function readPrimaryTarget() {
  const http = new URL(window.location.origin);
  const ws = new URL(http);
  ws.protocol = http.protocol === "https:" ? "wss:" : "ws:";
  return { httpBaseUrl: http.toString(), wsBaseUrl: ws.toString() };
}
