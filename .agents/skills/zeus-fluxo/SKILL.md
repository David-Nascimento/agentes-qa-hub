---
name: zeus-fluxo
description: Executa o fluxo completo de QA de uma story do Jira - gera os cenários, cria os casos no Zephyr, roda a suíte no Jenkins e grava os resultados no ciclo. Use quando pedirem para "testar a story X de ponta a ponta" ou "rodar o fluxo dos agentes".
---

# Zeus: fluxo completo

```
Story (Jira) → Atena (avalia critérios + cenários) → Hermes (casos no Zephyr) → Hefesto (Jenkins) → Hermes (resultados no ciclo)
```

## Antes de rodar

1. Confirme a chave da story.
2. Pergunte onde vai rodar, porque isso decide o `.env`:
   - **Mock** (`npm run mock` aberto em outro terminal): seguro, nada real é tocado.
   - **Jenkins real + Jira mock:** testa a execução de verdade sem escrever no Jira.
   - **Jira real:** rode primeiro com `DRY_RUN=true` e só desligue depois que o usuário aprovar o que viu.
3. Confirme que `npm test` passa.
4. A **Têmis** confere o `.env` antes de começar e revisa os cenários antes de gravar no Zephyr. Com Jira real, ela barra critérios fracos e cenários fora do formato e espera a aprovação de uma pessoa (veja a skill `temis-supervisora`).

## Com Jira real, prefira a skill `story-revisada`

Ela gera, revisa o `.feature` com o QA e só então executa com `--feature`, sem criar casos a partir de cenários não revisados.

## Rodar

```
npm run zeus -- <CHAVE>
```

Com parâmetros do job: `npm run zeus -- <CHAVE> --param AMBIENTE=des`.

Várias stories: `npm run zeus -- <CHAVE1> <CHAVE2> ...`. Quantas rodam ao mesmo tempo vem de `ZEUS_PARALELO` no `.env` (padrão 1). No fim sai uma linha por story; apresente essa tabela ao usuário e trate cada ✗ como uma story à parte. `--feature` vale para uma story só.

Com um `.feature` revisado: `npm run zeus -- <CHAVE> --feature saida/<CHAVE>/<CHAVE>.feature`. Cenário com tag `@PROJ-T…` reaproveita o caso; os outros viram casos novos.

## Depois de rodar

0. Se o fluxo parou antes do Zephyr, leia `saida/<CHAVE>/revisao-temis.md`: ou há bloqueios para corrigir, ou falta a aprovação do usuário (`npm run temis -- aprovar <CHAVE>`, rodado por ele). Se parou com erro, a terceira linha (→) diz o que fazer.
1. Leia `saida/<CHAVE>/resumo.md` e apresente a tabela ao usuário, com a nota de qualidade dos critérios.
2. Para cada falha, use a explicação do motivo (como na skill `hefesto-jenkins`).
3. Para cada cenário **sem resultado**: o nome no Jenkins não casou com o caso. O cenário no Karate precisa ter a chave do caso no nome (`PROJ-T12 ...`) ou o mesmo nome gerado pela Atena.
4. Se a Atena usou IA, lembre o usuário de revisar os cenários `@negativo` e `@borda`.

## Não faça

- Não rode com `DRY_RUN=false` contra o Jira real sem confirmação explícita do usuário.
- Não aprove pela Têmis nem afrouxe `TEMIS_RIGOR`/`TEMIS_APROVACAO` para destravar o fluxo.
- Não edite o `.env` para trocar de ambiente sem avisar.
- Não cole tokens, chaves de IA ou o conteúdo do `.env` na conversa.
