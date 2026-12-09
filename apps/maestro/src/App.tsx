import { useState } from "react";

import { Sidebar } from "~/components/Sidebar";
import { buildHash, navigate, useRoute } from "~/router";
import { useSidebar, type ProjectWithThreads } from "~/state/shell";

type NewThreadTarget = {
  environmentId: ProjectWithThreads["project"]["environmentId"];
  projectId: ProjectWithThreads["project"]["id"];
};

export function App() {
  const { ready, projects } = useSidebar();
  const route = useRoute();
  const [newThreadFor, setNewThreadFor] = useState<NewThreadTarget | null>(null);
  const selected = route.name === "thread" ? route.ref : null;

  // Selecting a thread (route change) leaves the new-thread state: it belongs to `#/` only.
  const hash = buildHash(route);
  const [lastHash, setLastHash] = useState(hash);
  if (hash !== lastHash) {
    setLastHash(hash);
    if (newThreadFor) setNewThreadFor(null);
  }

  const project = newThreadFor
    ? projects.find(
        (p) =>
          p.project.environmentId === newThreadFor.environmentId &&
          p.project.id === newThreadFor.projectId,
      )?.project
    : undefined;
  const thread =
    selected && projects.flatMap((p) => p.threads).find((t) => t.id === selected.threadId);

  return (
    <div className="flex h-full">
      <Sidebar
        ready={ready}
        projects={projects}
        selected={selected}
        onNewThread={(target) => {
          setNewThreadFor(target);
          if (route.name !== "home") navigate({ name: "home" });
        }}
      />
      <main className="min-w-0 flex-1 bg-surface p-6 text-fg-2">
        {selected ? (
          <>
            {/* U7: <Conversa threadRef onGoHome composer/> */}
            <h1 className="text-base text-fg">{thread ? thread.title : selected.threadId}</h1>
          </>
        ) : newThreadFor ? (
          <>
            {/* U7: <NewThread environmentId projectId projectTitle onCreated onCancel/> */}
            <h1 className="text-base text-fg">Nova conversa em {project?.title ?? "…"}</h1>
          </>
        ) : (
          <p>Escolha uma conversa na barra lateral ou comece uma nova.</p>
        )}
      </main>
    </div>
  );
}
