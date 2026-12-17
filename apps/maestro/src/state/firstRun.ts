const DISMISSED_KEY = "maestro.firstRun.dismissed";

export interface FirstRunFacts {
  readonly paired: boolean;
  readonly providers: number;
  readonly projects: number;
  readonly threads: number;
}

export interface FirstRunStep {
  readonly id: "paired" | "provider" | "project" | "task";
  readonly title: string;
  readonly done: boolean;
  /** What to do while open; the result once done. */
  readonly subtitle: string;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function deriveFirstRun(facts: FirstRunFacts): {
  readonly steps: ReadonlyArray<FirstRunStep>;
  readonly complete: boolean;
} {
  const steps: FirstRunStep[] = [
    {
      id: "paired",
      title: "Navegador pareado",
      done: facts.paired,
      subtitle: facts.paired ? "Conectado ao servidor" : "Aguardando a conexão com o servidor",
    },
    {
      id: "provider",
      title: "Provedor disponível",
      done: facts.providers > 0,
      subtitle:
        facts.providers > 0
          ? plural(facts.providers, "provedor disponível", "provedores disponíveis")
          : "Instale e entre no Claude ou no Codex",
    },
    {
      id: "project",
      title: "Projeto adicionado",
      done: facts.projects > 0,
      subtitle:
        facts.projects > 0
          ? plural(facts.projects, "projeto", "projetos")
          : "Adicione um projeto pelo terminal",
    },
    {
      id: "task",
      title: "Primeira tarefa",
      done: facts.threads > 0,
      subtitle:
        facts.threads > 0
          ? plural(facts.threads, "tarefa criada", "tarefas criadas")
          : "Crie uma tarefa e mande a primeira mensagem",
    },
  ];
  return { steps, complete: steps.every((step) => step.done) };
}

/** localStorage can throw (blocked site data, private windows), so every access is guarded. */
export function readDismissed(
  storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage,
) {
  try {
    return storage?.getItem(DISMISSED_KEY) === "true";
  } catch {
    return false;
  }
}

export function writeDismissed() {
  try {
    globalThis.localStorage.setItem(DISMISSED_KEY, "true");
  } catch {
    // Storage is unavailable: the checklist returns on reload.
  }
}
