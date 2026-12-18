# ADR 0042: Teste aprovado em tempo zero não é evidência

- Status: aceito
- Data: 2026-12-18

## Contexto

Um teste de API pode passar sem a chamada chegar ao serviço: mock esquecido ligado, ambiente apontando para lugar nenhum com asserção fraca, step que retorna antes de chamar. No relatório ele aparece como aprovado, com um tempo de poucos milissegundos. As regras de evidência (ADR 0040 e 0041) olham se o cenário voltou e com qual status, não quanto tempo levou.

## Decisão

1. Um teste aprovado em menos de `EVIDENCIA_TEMPO_MINIMO_MS` (padrão **5 ms**) é suspeito (`testesSuspeitos`). O cenário aprovado cuja evidência é um teste suspeito (cenário simples, exemplo de Esquema do Cenário ou camada) entra em `cenariosSuspeitos`.
2. Com um build real e pelo menos um cenário suspeito, `execucaoComFalha` responde sim: `situacao.json` fica `falhas` (com `cenariosSuspeitos`), a linha do resultado diz "N aprovado(s) em tempo zero", o `resumo.md` lista os cenários e o painel mostra o build em amarelo.
3. O resultado gravado no Zephyr continua o do executor (Pass), com o comentário `[suspeito: aprovado em menos de N ms]`: o QA vê a dúvida no próprio caso.
4. Relatório em que **todos** os testes vêm com 0 s não mede tempo (reporter sem o atributo `time`): a regra não se aplica a ele, e o log diz isso.
5. `EVIDENCIA_TEMPO_MINIMO_MS=0` desliga. Teste reprovado ou pulado não entra (já não aprova). No `DRY_RUN` não há build real e a regra não se aplica.

## Consequências

- Suíte com testes legitimamente instantâneos (unitários puros) precisa de um limite menor ou `0`; para API, web e app, 5 ms é muito abaixo de qualquer chamada real.
- O ciclo continua sendo ligado à story quando o build termina SUCCESS (ADR 0040): o vínculo registra a execução, não a aprovação.
