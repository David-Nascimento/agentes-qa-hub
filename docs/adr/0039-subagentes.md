# ADR 0039: Subagentes, peças leves dentro de um agente titular

- Status: aceito
- Data: 2026-12-14

## Contexto

Atena e Hermes concentram trabalhos diferentes. A Atena avalia os critérios e escreve os cenários; o Hermes lê a story, cria os casos e grava os resultados. Cada agente novo do projeto vem com nome, arquivo, guia, ADR, `npm run`, skill e personagem; para dividir o trabalho de um agente isso é pesado demais, e misturar essas partes com os agentes confundiria a leitura do fluxo e do painel.

## Decisão

1. **Subagente** é uma peça leve dentro de um titular: um arquivo próprio na pasta do titular (`src/agentes/<titular>/<nome>.js`), com uma função `criar<Nome>(cfg, …)`. O registro fica em `src/agentes/subagentes.js`.
2. **Não é agente:** não tem `npm run`, skill, guia nem registro no Jano, e não aprova nada. O titular monta os subagentes, mantém a interface de sempre e responde pelo resultado.
3. **Os primeiros:**
   - Atena: **Métis** (`atena/metis.js`) avalia os critérios; **Nice** (`atena/nice.js`) escreve os cenários.
   - Hermes: **Pã** (`hermes/pa.js`) lê a story; **Autólico** (`hermes/autolico.js`) cria os casos sem duplicar; **Eudoro** (`hermes/eudoro.js`) grava os resultados no ciclo.
   - O Zeus não ganha subagentes: o trabalho dele é coordenar, e dividir a coordenação espalha a decisão.
4. **Log e eventos:** o subagente loga como `[Titular › Nome]`. O evento continua com o titular em `agente` e ganha o campo `subagente`, então feed, cadernos, etapas e testes que leem o titular seguem iguais.
5. **Painel:** os subagentes ficam fora da lista de agentes, numa **lista própria à direita**, agrupados pelo titular. Os titulares com subagentes sobem para o **andar das equipes** (o último), com mesa maior e, na frente, a fileira de mesas menores dos subagentes, num tapete na cor do titular. O subagente que trabalha acende a mesa dele e fala no balão.

## Consequências

- Manutenção mais fácil: cada parte num arquivo curto, com o titular só montando as peças.
- Atena e Hermes ficam num andar próprio; o Hermes desce de elevador para falar com o Zeus e ir ao Jira, e as cenas ficam um pouco mais longas.
- Um novo subagente exige: o arquivo na pasta do titular, a linha no registro, a entrada em `SUBAGENTES` do painel (`src/painel/web/js/estado.js`) e o teste em `test/unit/subagentes.test.js`, que confere os dois lados.
