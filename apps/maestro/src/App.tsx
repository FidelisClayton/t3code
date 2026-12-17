import { useEffect, useState } from "react";

import { ConnectionBanner } from "~/components/ConnectionBanner";
import { Inspector } from "~/components/Inspector";
import { ResumeCard } from "~/components/ResumeCard";
import { Shortcuts } from "~/components/Shortcuts";
import { SideSheet } from "~/components/SideSheet";
import { Sidebar } from "~/components/Sidebar";
import { Toolbar } from "~/components/Toolbar";
import { useShortcuts } from "~/lib/keys";
import { useNarrow } from "~/lib/useNarrow";
import { buildHash, navigate, resolveThreadRoute, useRoute, type Route } from "~/router";
import { Caixa } from "~/screens/Caixa";
import { Agendamentos } from "~/screens/Agendamentos";
import { Atividade } from "~/screens/Atividade";
import { Configuracoes } from "~/screens/Configuracoes";
import { Painel } from "~/screens/Painel";
import { Uso } from "~/screens/Uso";
import { Tarefa } from "~/screens/Tarefa";
import { useConnection } from "~/state/connection";
import { useInboxCount } from "~/state/inbox";
import { useProjects } from "~/state/projects";
import { saveLastRoute, trackResume } from "~/state/resume";
import { useSidebar } from "~/state/shell";
import { startBrowserSupervisor } from "~/state/supervisor";

const RESUME_SHORTCUT = [{ key: "Ctrl+Backspace", label: "Onde eu estava?" }];

function titleOf(route: Route, projects: ReturnType<typeof useProjects>["projects"]): string {
  switch (route.name) {
    case "caixa":
      return "Caixa de decisões";
    case "config":
      return "Configurações";
    case "uso":
      return "Uso";
    case "agendamentos":
      return "Agendamentos";
    case "atividade":
      return "Atividade";
    case "project":
      return (
        projects.find(
          (p) =>
            p.project.environmentId === route.environmentId && p.project.id === route.projectId,
        )?.project.title ?? "Tarefa"
      );
    default:
      return "Painel";
  }
}

const INSPECTOR_KEY = "maestro:inspector-open";

function readInspectorOpen(): boolean {
  try {
    return localStorage.getItem(INSPECTOR_KEY) !== "false";
  } catch {
    return true;
  }
}

export function App() {
  const route = useRoute();
  const { ready, projects } = useProjects();
  const sidebar = useSidebar();
  const inboxCount = useInboxCount();
  const connection = useConnection();
  const [inspectorOpen, setInspectorOpen] = useState(readInspectorOpen);
  const [resumeOpen, setResumeOpen] = useState(false);
  const narrow = useNarrow();
  // Narrow screens show the sidebar and the live panel as sheets, both closed until asked for.
  const [menuOpen, setMenuOpen] = useState(false);
  const [liveOpen, setLiveOpen] = useState(false);
  // "Nova conversa" is a state of the Tarefa route, tied to the hash it was opened on.
  const [newThreadAt, setNewThreadAt] = useState<string | null>(null);
  const hash = buildHash(route);
  const [seenHash, setSeenHash] = useState(hash);
  // Leaving the hash it was opened on closes the form, so Back does not bring it back.
  if (newThreadAt !== null && newThreadAt !== hash && seenHash !== hash) setNewThreadAt(null);
  if (seenHash !== hash) {
    setSeenHash(hash);
    setMenuOpen(false);
  }

  useEffect(() => trackResume(), []);
  useEffect(() => startBrowserSupervisor(), []);
  useEffect(() => {
    if (route.name === "project") saveLastRoute(hash);
  }, [route.name, hash]);

  // Old `#/t/` links: wait for the shell snapshot, then replace the hash.
  const redirect = route.name === "thread" ? resolveThreadRoute(route.ref, sidebar) : null;
  useEffect(() => {
    if (redirect) navigate(redirect, { replace: true });
  }, [redirect]);

  useShortcuts((event) => {
    if (event.ctrlKey && event.key === "Backspace") {
      event.preventDefault();
      setResumeOpen(true);
    }
  }, RESUME_SHORTCUT);

  return (
    <div className="flex h-full bg-window">
      <Sidebar
        ready={ready}
        projects={projects}
        route={route}
        inboxCount={inboxCount}
        sheetOpen={menuOpen}
        onSheetOpenChange={setMenuOpen}
        onNewThread={(target) => {
          const next: Route = { name: "project", ...target, tab: "conversa", threadId: null };
          navigate(next);
          setNewThreadAt(buildHash(next));
        }}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <Toolbar
          title={titleOf(route, projects)}
          inspectorOpen={narrow ? liveOpen : inspectorOpen}
          onOpenMenu={() => setMenuOpen(true)}
          onToggleInspector={() => {
            if (narrow) return setLiveOpen(!liveOpen);
            const next = !inspectorOpen;
            setInspectorOpen(next);
            try {
              localStorage.setItem(INSPECTOR_KEY, String(next));
            } catch {
              // Storage is blocked: the toggle still works for this page load.
            }
          }}
          onResume={() => setResumeOpen(true)}
        />
        <ConnectionBanner state={connection} />
        <div className="flex min-h-0 flex-1">
          <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface text-fg-2">
            {route.name === "home" && <Painel />}
            {route.name === "caixa" && <Caixa selected={route.ref} />}
            {route.name === "config" && <Configuracoes page={route.page} />}
            {route.name === "uso" && <Uso />}
            {route.name === "agendamentos" && <Agendamentos />}
            {route.name === "atividade" && <Atividade />}
            {route.name === "thread" && <p className="p-6">Carregando…</p>}
            {route.name === "project" && (
              <Tarefa
                environmentId={route.environmentId}
                projectId={route.projectId}
                tab={route.tab}
                threadId={route.threadId}
                newThread={newThreadAt === hash}
                onNewThread={() => setNewThreadAt(hash)}
                onThreadCreated={(ref) =>
                  navigate({
                    name: "project",
                    environmentId: route.environmentId,
                    projectId: route.projectId,
                    tab: "conversa",
                    threadId: ref.threadId,
                  })
                }
                onCancelNewThread={() => setNewThreadAt(null)}
              />
            )}
          </main>
          {narrow ? (
            <SideSheet open={liveOpen} onOpenChange={setLiveOpen} label="Painel ao vivo" side="end">
              <Inspector route={route} />
            </SideSheet>
          ) : (
            <div
              className="panel shrink-0 border-l border-line bg-window"
              style={{ width: inspectorOpen ? 300 : 0 }}
              inert={!inspectorOpen}
            >
              <Inspector route={route} />
            </div>
          )}
        </div>
      </div>
      <ResumeCard open={resumeOpen} onClose={() => setResumeOpen(false)} />
      <Shortcuts />
    </div>
  );
}
