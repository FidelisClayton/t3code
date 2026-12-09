import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";

import { Composer } from "~/components/Composer";
import { navigate, type Tab } from "~/router";
import { Conversa } from "~/screens/Conversa";
import { NewThread } from "~/screens/NewThread";
import { sendMessage } from "~/state/commands";
import { useProject } from "~/state/projects";
import { useThread, type ThreadRef } from "~/state/thread";

// Placeholder until U6 (Conversa), U7 (Plano) and U8 (Revisão) build the tabs. It keeps the MVP
// conversation and new-thread screens reachable on the conversa tab.
export function Tarefa(props: {
  environmentId: EnvironmentId;
  projectId: ProjectId;
  tab: Tab;
  threadId: ThreadId | null;
  /** The "Nova conversa" state of this route. */
  newThread: boolean;
  onThreadCreated: (ref: ThreadRef) => void;
  onCancelNewThread: () => void;
}) {
  const { environmentId, projectId, tab, threadId, newThread } = props;
  const view = useProject({ environmentId, projectId });
  if (tab !== "conversa") return <p className="p-6">Em breve: {tab}</p>;
  if (newThread) {
    return (
      <NewThread
        environmentId={environmentId}
        projectId={projectId}
        projectTitle={view?.project.title ?? "…"}
        onCreated={props.onThreadCreated}
        onCancel={props.onCancelNewThread}
      />
    );
  }
  if (threadId) {
    return <ThreadScreen key={threadId} threadRef={{ environmentId, threadId }} />;
  }
  return <p className="p-6">Escolha um agente na barra lateral ou comece uma nova conversa.</p>;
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
