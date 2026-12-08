# Instruções para agentes de IA (Antigravity, Claude Code, Gemini CLI)

Projeto: laboratório de agentes de QA em Node.js 22.9+, sem dependências (ESM, `node:test`).

## Papéis

- **Atena** (`src/agentes/atena.js`): critérios de aceite → cenários Gherkin pt-BR. Modo regras: funções puras, sem rede. Modo IA (`gerarCenariosComIA`): recebe o cliente de `src/lib/ia.js` injetado, valida a resposta e volta para as regras em qualquer falha.
- **Atena · critérios** (`src/agentes/criterios.js`): avalia a qualidade dos critérios de aceite (termos vagos, sem resultado, limite sem número). Local, sem IA, funções puras.
- **Hermes** (`src/agentes/hermes.js`): Jira + Zephyr Scale Server/DC (API ATM). Lê story, cria casos, grava resultados.
- **Hefesto** (`src/agentes/hefesto.js`): Jenkins. Dispara job, acompanha fila e build, lê o `testReport`.
- **Zeus** (`src/agentes/zeus.js`): orquestra e grava `saida/<STORY>/`.

## Regras

- Nunca escreva tokens em código, skills, rules ou logs: só no `.env` (fora do Git).
- Contra Jira/Jenkins reais, rode primeiro com `DRY_RUN=true`.
- Nada da story vai para a IA sem passar por `mascararDados`. A IA fica desligada por padrão (`IA_PROVIDER` vazio).
- Toda mudança passa em `npm test` (usa o mock em `mock/servidor.js`, sem rede externa).
- Nova rota do Jira/Jenkins usada por um agente → a mesma rota no mock e um teste em `test/fluxo.test.js`.
- Mantenha o `README.md` atualizado a cada ajuste.
