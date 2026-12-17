import "./i18n";
import { StrictMode, Suspense, use } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App";
import { resolveAuth } from "./connection/auth";
import { Pairing } from "./screens/Pairing";
import { AppAtomRegistryProvider } from "./state/registry";
import "./styles.css";

// Once per page load: resolving consumes the pairing token in the URL.
const auth = resolveAuth();

function Gate() {
  const state = use(auth);
  return state.status === "authenticated" ? <App /> : <Pairing error={state.error} />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AppAtomRegistryProvider>
      <Suspense fallback={null}>
        <Gate />
      </Suspense>
    </AppAtomRegistryProvider>
  </StrictMode>,
);
