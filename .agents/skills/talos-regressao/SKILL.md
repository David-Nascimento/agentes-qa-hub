---
name: talos-regressao
description: Usa o Talos para dizer o que mudou entre duas execuções da suíte (regressões, testes pulados ou que sumiram, corrigidos, novos e mais lentos), no Jenkins ou entre dois JUnit. Use quando o usuário perguntar "o que quebrou desde ontem?", "o que mudou do build 120 para o 125?" ou quiser marcar a release como linha de base.
---

# Talos: o que mudou entre execuções

Guia: `docs/guias/talos.md`. Só lê o Jenkins (ou os arquivos); escreve só em `saida/talos/`.

## Comparar

- `npm run talos -- comparar`: o último build do `JENKINS_JOB` contra a linha de base (ou o build anterior).
- `npm run talos -- comparar <JOB> <DE> <PARA>`: dois builds escolhidos.
- `npm run talos -- comparar <BASE.xml> <ATUAL.xml>`: dois JUnit de qualquer executor (Playwright, Cypress, pytest, k6); aceita pasta.
- Sai com código 1 quando há regressão. O relatório fica em `saida/talos/<job>-<de>-<para>.md`.

## Linha de base

- `npm run talos -- base <JOB> <BUILD>`: marca o build (ex.: o da última release). As comparações seguintes usam ele.
- `npm run talos`: as linhas de base marcadas.

## Ler o resultado

- **Regressões** primeiro: passavam na base e falham agora. Para saber se já há bug, a Mnemósine (`npm run mnemosine -- buscar "<erro>"`).
- **Pulados** e **Sumiram**: cobertura perdida. Pergunte se foi de propósito antes de chamar de problema.
- **Mais lentos**: acima de `TALOS_FATOR_LENTO` (2x) e de `TALOS_MINIMO_S` (1 s).

## Cuidados

- No fluxo do Zeus o Talos roda sozinho depois do build do Jenkins (`TALOS_NO_FLUXO=false` desliga) e nunca para o fluxo.
- Aviso no Teams só com `regressao` em `AVISOS_EVENTOS`.
