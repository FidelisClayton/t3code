import { useState } from "react";

import { Composer } from "~/components/Composer";
import { Sidebar } from "~/components/Sidebar";
import { buildHash, navigate, useRoute } from "~/router";
import { Conversa } from "~/screens/Conversa";
import { NewThread } from "~/screens/NewThread";
import { sendMessage } from "~/state/commands";
import { useSidebar, type ProjectWithThreads } from "~/state/shell";
import { useThread, type ThreadRef } from "~/state/thread";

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
    if (newThreadFor && route.name === "thread") setNewThreadFor(null);
  }

  const project = newThreadFor
    ? projects.find(
        (p) =>
          p.project.environmentId === newThreadFor.environmentId &&
          p.project.id === newThreadFor.projectId,
      )?.project
    : undefined;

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
      <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface text-fg-2">
        {selected ? (
          <ThreadScreen key={buildHash(route)} threadRef={selected} />
        ) : newThreadFor ? (
          <NewThread
            environmentId={newThreadFor.environmentId}
            projectId={newThreadFor.projectId}
            projectTitle={project?.title ?? "…"}
            onCreated={(ref) => navigate({ name: "thread", ref })}
            onCancel={() => setNewThreadFor(null)}
          />
        ) : (
          <p className="p-6">Escolha uma conversa na barra lateral ou comece uma nova.</p>
        )}
      </main>
    </div>
  );
}

function ThreadScreen({ threadRef }: { threadRef: ThreadRef }) {
  const { pending } = useThread(threadRef);
  const blocked = pending.approvals.length > 0 || pending.userInputs.length > 0;
  return (
    <Conversa
      threadRef={threadRef}
      onGoHome={() => navigate({ name: "home" })}
      composer={
        <Composer
          onSubmit={(text) => sendMessage(threadRef, text)}
          blockedReason={blocked ? "Responda o cartão acima primeiro." : null}
          autoFocus
        />
      }
    />
  );
}
