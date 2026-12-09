# 0012 · Têmis: supervisora com prazos, nova tentativa segura e portão antes de gravar

- **Status:** Aceito
- **Data:** 2026-12-08

## Contexto

O Zeus orquestra o fluxo e o Argos vigia os sistemas, mas ninguém vigiava os próprios agentes: uma etapa podia demorar muito sem aviso, o cliente HTTP repetia qualquer pedido em 502/503/504 (inclusive a criação de caso no Zephyr, o que pode duplicar casos) e os cenários iam para o Zephyr sem uma conferência final.

## Decisão

- Um agente supervisor, a **Têmis** (`src/agentes/temis.js`), criado pelo Zeus em cada fluxo. As regras são funções puras.
- **Prazos:** cada etapa tem prazo (`TEMIS_PRAZOS`). Passou do prazo, a Têmis avisa e o fluxo continua (um build longo não é erro). No fim de cada etapa, compara com a mediana das últimas execuções (`saida/temis/tempos.jsonl`) e avisa quando ficou `TEMIS_FATOR_LENTO` vezes mais lenta.
- **Nova tentativa segura** (`src/core/tentativas.js`, usada pelo `core/http.js`):
  - leitura (GET) repete em 429, 502, 503, 504 e falha de rede;
  - escrita (POST/PUT) só repete quando o servidor com certeza não fez nada: 429 e falha antes de conectar (`ECONNREFUSED`, `ENOTFOUND`, `EAI_AGAIN`);
  - 400, 401, 403, 404 e 409 nunca repetem;
  - espera exponencial (0,5 s, 1 s, 2 s…) respeitando `Retry-After`, com teto de 30 s.
- **Escalada:** quando o fluxo falha, a Têmis classifica o erro (`acesso`, `configuracao`, `dados`, `instabilidade`, `fluxo`), diz o que fazer e registra em `saida/temis/incidentes.md`.
- **Portão antes de gravar:** antes da etapa 3 (casos no Zephyr), a Têmis revisa os cenários. Bloqueia: nenhum cenário, cenário sem "Então", nomes ou passos duplicados e mais casos novos que `TEMIS_MAX_CASOS`. Com `TEMIS_RIGOR=bloquear`, também bloqueia critérios abaixo de `TEMIS_NOTA_MINIMA` e cenário gerado de critério fora do formato. O `.feature` revisado pelo QA vence essas duas regras de qualidade.
- **Aprovação humana:** com `TEMIS_APROVACAO=humana`, o Zeus para depois da revisão e só grava quando uma pessoa roda `npm run temis -- aprovar <STORY>`. A aprovação guarda a impressão digital (SHA-256) dos cenários novos: se um passo mudar, precisa aprovar de novo. `DRY_RUN=true` não pede aprovação, porque não grava nada.
- **Padrões:** fora da máquina local (Jira real), `humana` e `bloquear`; no mock, `auto` e `avisar`, para a demonstração e os testes seguirem como antes.
- **Relatório do dia** (`npm run temis -- relatorio`), lido de `saida/eventos.jsonl`.

## Consequências

- Na primeira execução contra o Jira real, o fluxo para antes do Zephyr: é o comportamento esperado.
- Um 502/503 numa escrita agora falha em vez de repetir. É melhor um erro claro que um caso duplicado no Zephyr; a Têmis escala como `instabilidade`.
- Avisar fora do terminal (Teams, e-mail) fica para depois: exigiria um webhook no `.env` e uma decisão sobre o que pode sair da máquina.
