# 0007 · O .feature revisado é a fonte da verdade

- **Status:** Aceito
- **Data:** 2026-12-08

## Contexto

Na empresa, o fluxo roda sem chave de LLM: quem melhora os cenários é o QA com o agente da IDE (Antigravity). Até a v0.4.0, o Zeus gerava os cenários de novo a cada execução, o que descartava a revisão e criava casos duplicados no Zephyr ao rodar outra vez.

## Decisão

- `npm run zeus -- <STORY> --feature <arquivo>` executa os cenários do arquivo, sem gerar nada.
- Cenário com tag `@PROJ-T…` reaproveita o caso existente; os demais viram casos novos.
- As chaves dos casos novos são escritas **no próprio arquivo**, preservando comentários, passos e ordem do revisor.
- Com `DRY_RUN=true`, o arquivo revisado não é alterado (`<STORY>.dry-run.feature` mostra o resultado).
- Arquivo de outra story é recusado.
- Critérios de aceite em campo próprio do Jira: `JIRA_CAMPO_CRITERIOS`, com prioridade sobre a descrição.

## Consequências

- O trabalho do QA e da IDE nunca se perde, e rodar de novo não duplica casos.
- O `.feature` revisado pode ir para o repositório de testes e ser versionado junto com o código.
- "Esquema do Cenário" (tabela de exemplos) ainda não é suportado: vira aviso. Suportado a partir do [ADR 0029](0029-esquema-do-cenario.md).
