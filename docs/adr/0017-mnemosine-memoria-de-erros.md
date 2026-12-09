# 0017 · Mnemósine: memória de erros e busca de bug já aberto

- **Status:** Aceito
- **Data:** 2026-12-09

## Contexto

A triagem (ADR 0015) só reconhecia um bug quando ele estava ligado ao caso no Zephyr. Na prática, o mesmo erro aparece em casos diferentes (e em casos novos, quando não há `.feature` revisado) e muitos bugs são abertos sem ligação com o caso. Achar "esse erro já tem bug?" era trabalho manual.

## Decisão

- **Cada funcionalidade é um agente**: a triagem e a memória são da **Mnemósine** (`src/agentes/mnemosine.js`), não do Hefesto.
- **Assinatura do erro**: a mensagem normalizada (sem acento, números, ids, URLs e `arquivo:linha`) com SHA-1. Parecido = 60% das palavras em comum pelo radical (6 letras), sem as palavras genéricas (expected, error, falhou…).
- **Memória** em `saida/historico/erros.json`: vezes, primeira e última vez, casos e bugs de cada erro. Um bug ligado no Zephyr fica guardado junto com o erro e passa a valer para o mesmo erro em outros casos; `npm run mnemosine -- ligar <CASO> <BUG>` liga à mão, só na memória local.
- Falha cujo erro já tem bug **aberto** (conferido no Jira) vira **conhecida**; sem bug, o motivo diz quantas vezes e desde quando o erro aparece.
- **Busca inteligente**: sem bug, até 3 buscas JQL por execução (bugs abertos do projeto com as palavras mais específicas do erro), pontuadas pelo quanto do erro aparece no resumo e na descrição. O melhor (≥ 2 palavras e ≥ 34% do erro) aparece como **possível bug**, sem mudar o tipo.
- Tudo só leitura no Jira/Zephyr; se a busca falhar, a triagem segue sem ela.

## Consequências

- Uma busca JQL a mais por falha nova (no máximo 3 por execução). `MNEMOSINE_BUSCA_JIRA=false` desliga.
- A semelhança por palavras não entende sinônimos nem outro idioma: é simples, explicável e sem IA. Uma busca semântica com IA pode vir depois, passando por `mascararDados`.
