# ADR 0026: escritório com fila, retomada por etapa e banco SQLite (Héstia)

- Status: aceito
- Data: 2026-12-11

## Contexto

Cada fluxo começava e terminava com um comando. Não havia fila, nem como retomar uma story que caiu no meio (rodar de novo podia disparar outro build e gravar o resultado duas vezes), e os eventos ficavam num arquivo que só um leitor acompanhava. Este é o degrau 1 da evolução em larga escala: virar um serviço.

## Decisão

- **Banco:** `node:sqlite` (já vem no Node 22.13+), arquivo `saida/agentes.db`, WAL e `busy_timeout` para vários processos. Migrações versionadas com `PRAGMA user_version`; nunca se edita uma migração publicada. Camada nova `src/dados/` (fila, pontos de controle, eventos, trava), sem regra de negócio.
- **Fila:** `pedidos` com estados `aguardando → rodando → feito | erro`, cancelar só antes de começar, retomar depois de erro. Pegar o próximo é um `UPDATE … RETURNING` numa transação `BEGIN IMMEDIATE`: dois processos nunca pegam o mesmo pedido, e a mesma story não roda duas vezes ao mesmo tempo.
- **Pontos de controle:** o Zeus recebe uma interface `retomada` (`ler`, `gravar`) e grava o que cada etapa produziu (cenários, casos, execução, triagem, chaves gravadas). Retomando, pula o que já foi feito. O Zeus não conhece o banco.
- **Tarefas:** `cenarios`, `casos`, `executar`, `gravar`/`tudo` dizem até onde o fluxo vai; nomes de agentes do registro escolhem quem entra.
- **Barramento:** `emitir` manda o evento já limpo para destinos registrados; o CLI registra o banco. O painel lê a tabela `eventos` por id (aberta só para leitura). O `.jsonl` continua.
- **Héstia** (`src/agentes/hestia.js`): o escritório. Trava com sinal de vida (um escritório por banco), recupera os pedidos órfãos ao abrir, respeita `ZEUS_PARALELO`, anota o fim de cada pedido. Comandos `npm run escritorio`, `npm run pedir`, `npm run hestia`.

## Consequências

- "Zero dependências" continua: o SQLite é do próprio Node. O mínimo passa a ser Node 22.13 (antes 22.9); os scripts usam `--disable-warning=ExperimentalWarning`.
- Um só servidor de banco não escala para várias máquinas: o próximo degrau troca o SQLite por Postgres atrás da mesma camada `dados/`, sem mudar agentes.
- A criação dos casos no Zephyr guarda o ponto de controle depois de criar todos: se o processo cair no meio dessa chamada, a retomada pode criar de novo os que já tinham ido. A busca por caso existente pelo nome é o próximo passo para fechar essa janela. Fechado no [ADR 0028](0028-incidentes-no-back-e-retomada-no-zephyr.md).
