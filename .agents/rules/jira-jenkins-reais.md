---
trigger: model_decision
description: Cuidados ao rodar os agentes contra Jira, Zephyr ou Jenkins reais (fora do mock). Aplique sempre que JIRA_URL ou JENKINS_URL não apontarem para localhost:8089.
---

# Ambientes reais

1. Primeiro uso contra o Jira real: `DRY_RUN=true`. Só desligue com aprovação explícita do usuário.
2. Use um projeto e um ciclo de testes, nunca o ciclo de uma release em andamento.
3. Fora de `localhost`, só HTTPS. O código já recusa `http://`; não contorne.
4. Um build por pedido. Não dispare jobs em loop para "ver se passa".
5. Com `IA_PROVIDER` ligado, o título e os critérios da story vão para o provedor de IA (já mascarados). Confirme com o usuário se a política da empresa permite antes de usar com dados reais. Ollama e LM Studio rodam na máquina local e não enviam nada.
6. Nunca leia o `.env` em voz alta: para conferir uma variável, diga só se ela está preenchida ou vazia.
