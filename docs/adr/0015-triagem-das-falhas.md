# 0015 · Triagem das falhas: nova, recorrente, conhecida e instável

- **Status:** Aceito
- **Data:** 2026-12-09

## Contexto

O relatório dizia quais testes falharam, mas não separava o que quebrou agora do que já se sabia. Todo dia alguém precisava comparar com execuções anteriores e procurar bugs à mão.

## Decisão

- `src/agentes/mnemosine.js` (agente Mnemósine, ADR 0017; antes `triagem.js`) classifica cada falha (funções puras): **conhecida** (bug aberto ligado ao caso), **instável** (3 ou mais trocas entre passar e falhar nas últimas 6), **recorrente** (já falhava e não tem bug) ou **nova**. Quem passa depois de falhar é marcado como **voltou**.
- Histórico: `saida/historico/cenarios.json` (execuções do Zeus) somado a `saida/argos/estado.json` (builds que o Argos viu), sem contar a mesma execução duas vezes. O que o Argos lê do Zephyr fica de fora, porque espelha o que o Zeus gravou.
- O cenário é encontrado pela chave ou pelo nome, já que sem o `.feature` revisado cada execução cria chaves novas.
- Bug conhecido: `issueLinks` do caso no Zephyr e o status de cada issue no Jira, só para os casos que falharam, só leitura. Se falhar, a triagem segue sem essa informação.
- A triagem aparece no terminal, no `resumo.md`, no comentário do resultado no Zephyr, no painel e nos alertas do Argos.

## Consequências

- Duas leituras extras no Jira/Zephyr por caso que falhou.
- Para uma falha virar "conhecida", o bug precisa estar ligado ao caso no Zephyr. Busca por texto (JQL) ficou de fora: é lenta e dá falso positivo.
