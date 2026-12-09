# 0014 · Executores do Hefesto e JUnit como formato comum

- **Status:** Aceito
- **Data:** 2026-12-09

## Contexto

O Hefesto só sabia rodar testes no Jenkins. Os outros projetos de automação (Playwright, Cypress, Ruby, k6) rodam no GitHub Actions ou na máquina, e o hub não conseguia trazer o resultado deles para o Zephyr.

## Decisão

- `EXECUTOR` escolhe onde rodar: `jenkins` (padrão), `github` (dispara workflow e baixa o artefato), `local` (comando na máquina) ou `junit` (só lê um arquivo). Todos devolvem o mesmo formato para o Zeus.
- O formato comum é o **JUnit XML**, lido por `src/core/junit.js` sem dependências. O ZIP dos artefatos do GitHub é lido por `src/core/zip.js` (deflate e armazenado, com `node:zlib`).
- O disparo no GitHub fica em `src/integracoes/github-execucao.js`, separado de `github.js`, que continua só leitura para o Argos.
- O GitHub não devolve o id da execução disparada: o Hefesto guarda as execuções que já existem antes de disparar e fica com a primeira nova.
- Casamento do resultado com o cenário: chave do caso no nome (inclusive `PROJ_T12` do pytest), nome igual ou nome no fim do título.
- A Têmis confere o `.env` de cada executor antes da etapa 1.

## Consequências

- O workflow precisa de `workflow_dispatch` e de `actions/upload-artifact` com o JUnit; o token precisa de "Actions: Read and write".
- O executor `local` roda o comando do `.env` com o shell da máquina: é configuração do próprio usuário, como um script do `package.json`.
- Disparos simultâneos do mesmo workflow por pessoas diferentes podem trocar a execução; o risco é baixo e fica documentado.
