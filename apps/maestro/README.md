# Maestro

Cliente web novo para o servidor do T3 Code (o servidor não muda). Roda ao lado de um servidor T3 isolado, com estado em `<worktree>/.t3`.

## Rodar

```sh
cd apps/maestro && vp run dev   # ou: node scripts/dev.ts
```

Sobe o servidor T3 em `127.0.0.1:13813` e o Maestro em `127.0.0.1:5773`. O Vite faz proxy de `/api`, `/ws`, `/oauth`, `/.well-known` e `/mcp` para o servidor, então o app usa uma origem só. Se uma das portas estiver ocupada, o script falha em vez de trocar de porta.

## Adicionar projeto e parear

Use sempre `--base-dir` apontando para o `.t3` deste worktree. Sem ele o comando escreve no T3 do dia a dia.

```sh
B=~/.t3/worktrees/t3code/maestro/.t3
node apps/server/src/bin.ts project add <path> --base-dir $B
node apps/server/src/bin.ts pair --base-dir $B   # imprime http://127.0.0.1:5773/pair#token=...
```

## Acesso remoto

```sh
launchpad add 5773
```

Abra a URL de pareamento trocando a origem pela URL do launchpad, mantendo `/pair#token=...`.

## Telas

- **Painel** (`#/`): tarefas em andamento, o que cada agente está fazendo, "Você parou aqui" e "Desde que você saiu".
- **Caixa de decisões** (`#/caixa`, ou `#/caixa/<ambiente>/<thread>` para um agente): todas as aprovações e perguntas pendentes, agrupadas por tarefa.
- **Tarefa** (`#/p/<ambiente>/<projeto>/<aba>[/<thread>]`): chips dos agentes e as abas Conversa, Plano (só leitura) e Revisão (diff, commit, push e PR).
- **Ao vivo**: o painel da direita, com agentes trabalhando e os detalhes da tarefa aberta.
- **Onde eu estava?**: o cartão para retomar de onde você parou.

Links antigos `#/t/<ambiente>/<thread>` abrem a conversa do agente.

## Atalhos

Nenhum atalho age com o foco num campo de texto ou num diálogo aberto.

| Tecla | Onde | Ação |
| --- | --- | --- |
| Ctrl+Backspace | qualquer tela | abre "Onde eu estava?" |
| j / k, setas | Caixa | próxima / anterior |
| 1–n | Caixa | escolhe a opção |
| Enter | Caixa, "Onde eu estava?" | confirma / Retomar |
| Esc | "Onde eu estava?" | fecha |
