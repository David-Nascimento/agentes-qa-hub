# 0002 · Integração por API REST, sem webhooks

- **Status:** Aceito
- **Data:** 2026-12-08

## Contexto

Webhooks exigem um endpoint público recebendo chamadas do Jira e do Jenkins, o que não existe na máquina do QA e pede liberação de rede nas empresas.

## Decisão

Os agentes só fazem chamadas de saída às APIs REST do Jira, do Zephyr Scale (API ATM) e do Jenkins, consultando a fila e o build em intervalos (`POLL_MS`).

## Consequências

- Funciona atrás de firewall e de VPN, sem abrir porta nenhuma.
- O acompanhamento do build tem atraso de até `POLL_MS`.
- Segue o mesmo padrão do QA HUB IA, que também integra Jira e Jenkins via API.
