---
name: hermes-jira
description: Lê stories do Jira e grava resultados de teste no Zephyr Scale (Server/Data Center). Use para consultar uma story, validar o acesso ao Jira ou registrar manualmente o resultado de um caso de teste num ciclo.
---

# Hermes: Jira e Zephyr Scale

## Passos

1. **Ler uma story** (só leitura, seguro):
   ```
   npm run hermes -- story <CHAVE>
   ```
2. **Descobrir o campo dos critérios de aceite** (quando eles não ficam na descrição):
   ```
   npm run hermes -- campos <CHAVE>
   ```
   O campo provável aparece primeiro. O id (ex.: `customfield_10500`) vai em `JIRA_CAMPO_CRITERIOS` no `.env`.
3. **Gravar o resultado de um caso** num ciclo (escreve no Zephyr):
   ```
   npm run hermes -- resultado <CASO> <pass|fail|blocked> [CICLO]
   ```
   Sem `CICLO`, usa o `ZEPHYR_CYCLE` do `.env`.

## Antes de escrever no Jira real

- Confirme com o usuário que `DRY_RUN=false` é intencional. No primeiro uso contra um Jira real, rode com `DRY_RUN=true`.
- Prefira um projeto e um ciclo de testes, nunca o ciclo de uma release em andamento.

## Erros comuns

| Erro | Causa provável | O que fazer |
| --- | --- | --- |
| HTTP 401 | Token inválido ou `JIRA_AUTH` errado | PAT do Data Center usa `JIRA_AUTH=bearer`; usuário + token usa `basic` |
| HTTP 404 na story | Chave errada ou sem permissão no projeto | Confirme a chave e o acesso do usuário |
| HTTP 404 em `/rest/atm/1.0` | Caminho da API do Zephyr diferente na sua versão | Ajuste `ZEPHYR_API_PATH` no `.env` |
| `defina ZEPHYR_CYCLE` | Ciclo não configurado | Preencha `ZEPHYR_CYCLE` ou passe o ciclo no comando |

## Não faça

- Não mostre nem registre o valor de `JIRA_TOKEN`.
- Não crie casos em lote por aqui: o fluxo completo é a skill `zeus-fluxo`.
