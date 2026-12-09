import { StrictMode, Suspense, use } from "react";
import { createRoot } from "react-dom/client";

import { resolveAuth } from "./connection/auth";
import { Pairing } from "./screens/Pairing";
import { AppAtomRegistryProvider } from "./state/registry";
import { useSidebar } from "./state/shell";
import "./styles.css";

// Once per page load: resolving consumes the pairing token in the URL.
const auth = resolveAuth();

// Placeholder until U4: proves the shell snapshot arrived.
function Connected() {
  const { ready, projects } = useSidebar();
  return (
    <main className="grid h-full place-items-center text-fg-2">
      {!ready ? (
        "Conectando…"
      ) : (
        <ul data-testid="projects">
          {projects.map(({ project }) => (
            <li key={project.id}>{project.title}</li>
          ))}
        </ul>
      )}
    </main>
  );
}

function Gate() {
  const state = use(auth);
  return state.status === "authenticated" ? <Connected /> : <Pairing error={state.error} />;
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
