# Maestro

Cliente web novo para o servidor do T3 Code (o servidor não muda). Roda ao lado de um servidor T3 isolado, com estado em `<worktree>/.t3`.

## Rodar

```sh
cd apps/maestro && vp run dev   # ou: node scripts/dev.ts
```

Sobe o servidor T3 em `127.0.0.1:13813`, o supervisor em `127.0.0.1:13913` e o Maestro em `127.0.0.1:5773`. O Vite faz proxy de `/api`, `/ws`, `/oauth`, `/.well-known` e `/mcp` para o servidor e de `/supervisor` para o supervisor, então o app usa uma origem só. Se uma das portas estiver ocupada, o script falha em vez de trocar de porta.

## Supervisor

Um processo separado (`supervisor/main.ts`) que observa o servidor T3 como cliente só de leitura e escreve os textos que não dá para calcular: a linha "agora" de cada agente rodando, a linha de cada tarefa, o resumo de cada pedido na Caixa e o resumo "Desde que você saiu". Continua rodando com o navegador fechado. Se ele cair, `scripts/dev.ts` reinicia só ele; o servidor T3 e o Vite continuam.

- **Dados:** `<worktree>/.t3/maestro/supervisor.sqlite`.
- **Token:** o supervisor cria uma sessão só de leitura (`orchestration:read`, rótulo `maestro-supervisor`). Contra um servidor de outra versão, aponte `MAESTRO_T3_BIN` para o binário que esse servidor roda, para o token nunca migrar o banco dele.
- **O que vai para a OpenAI:** o supervisor chama o GPT Luna pelo `codex exec` com o seu login do Codex, sem carregar seus hooks, servidores MCP nem instruções globais. `MAESTRO_SUPERVISOR_MODEL` escolhe o modelo (`codex:gpt-6-luna` é o padrão); `claude:claude-haiku-5-5` volta para o Haiku pelo `claude -p`, e aí o texto vai para a Anthropic. Cada chamada leva o título do agente e da tarefa, o status, o passo do plano, o fim da última mensagem do agente (até 1.500 caracteres) e, num pedido, o comando ou a pergunta (até 500 caracteres), com segredos óbvios mascarados. Nenhum outro provedor recebe texto.
- **Limite:** 60 chamadas por hora, no máximo 40 delas para linhas de agente. Ao bater no limite de uso, as chamadas pausam e o Maestro mostra os textos calculados.
- **Nunca responde:** o supervisor não aprova nem responde nada. Ele só resume e marca pedidos urgentes.
- **Fora do ar:** o Maestro mostra as linhas calculadas e "Supervisor fora do ar" na barra de cima. Uma linha do supervisor só aparece enquanto ainda corresponde ao estado do agente.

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
- **Tarefa** (`#/p/<ambiente>/<projeto>/<aba>[/<thread>]`): chips dos agentes e as abas Conversa, Plano (só leitura), Revisão (diff, commit, push e PR) e Orquestração.
- **Orquestração** (aba da tarefa, só quando ela tem um orquestrador): a árvore de sub-agentes do orquestrador, com pan e zoom, e a lista de eventos. Um nó abre a conversa do sub-agente, ou a Caixa quando ele espera. Sub-agentes aparecem aqui, não na barra lateral.
- **Novo orquestrador**: em "Nova conversa", escolha "Orquestrador" e escreva o objetivo. O agente divide o objetivo e delega cada parte com `delegate_task`. O modo `auto` vem pré-selecionado quando o provedor oferece; um sub-agente nunca tem mais permissão que o orquestrador.
- **Bloco de foco** (barra de cima): 25, 50 ou 90 minutos. Pedidos novos e não urgentes ficam em "N guardados" na Caixa até o bloco acabar. Pedidos de um orquestrador, de uma tarefa toda parada ou marcados como urgentes pelo supervisor aparecem na hora. Sem o supervisor, nada fica guardado ("Foco sem triagem").
- **Pedidos iguais**: aprovações idênticas de agentes da mesma tarefa viram um cartão só, que responde a todos.
- **Ao vivo**: o painel da direita, com agentes trabalhando e os detalhes da tarefa aberta.
- **Onde eu estava?**: o cartão para retomar de onde você parou.

Links antigos `#/t/<ambiente>/<thread>` abrem a conversa do agente.

## Atalhos

Nenhum atalho age com o foco num campo de texto ou num diálogo aberto.

| Tecla          | Onde                     | Ação                   |
| -------------- | ------------------------ | ---------------------- |
| Ctrl+Backspace | qualquer tela            | abre "Onde eu estava?" |
| j / k, setas   | Caixa                    | próxima / anterior     |
| 1–n            | Caixa                    | escolhe a opção        |
| Enter          | Caixa, "Onde eu estava?" | confirma / Retomar     |
| Esc            | "Onde eu estava?"        | fecha                  |
