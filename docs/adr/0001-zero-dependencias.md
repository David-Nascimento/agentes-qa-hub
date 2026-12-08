# 0001 · Node.js puro, sem dependências

- **Status:** Aceito
- **Data:** 2026-12-08

## Contexto

Os agentes rodam na máquina do QA, no Jenkins e no Antigravity, e lidam com tokens do Jira e do Jenkins. Cada dependência de terceiros é superfície de ataque (cadeia de suprimentos) e um item a mais para atualizar.

## Decisão

Usar só o que vem no Node.js 22.9+: `fetch`, `node:test`, `node:http`, `--env-file`. Nenhum pacote no `package.json`.

## Consequências

- Instalação imediata (`npm install` não baixa nada) e nenhuma vulnerabilidade herdada de pacotes.
- Cliente HTTP, mock e varredura de segredos foram escritos à mão, com testes.
- Se um recurso exigir biblioteca (ex.: parser complexo), abrir um ADR novo justificando.
