# 0005 · Avaliar os critérios de aceite antes de gerar cenários

- **Status:** Aceito
- **Data:** 2026-12-08

## Contexto

Critério vago gera cenário vago, com ou sem IA. O problema aparece tarde, quando o teste já foi automatizado. A observação veio de um comentário no post de lançamento do projeto.

## Decisão

Antes de gerar cenários, a Atena avalia cada critério localmente (sem IA): termos vagos, ausência de resultado esperado, limite sem número, várias ações e formato. O resultado vira `avaliacao-criterios.md` com nota e sugestões. `ATENA_BLOQUEAR_VAGOS=true` impede criar casos com critério vago.

## Consequências

- A qualidade da story melhora no refinamento, antes de existir teste.
- Regras de palavras podem dar falso positivo: o padrão é **avisar**, e bloquear é opção.
- A lista de termos vagos fica em `src/agentes/atena/criterios.js` e pode crescer com o uso.
