# ADR 0043: JUnit de outra execução não é evidência

- Status: aceito
- Data: 2026-12-18

## Contexto

Os executores `local` e `junit` leem o relatório JUnit de uma pasta. Se o comando local falha antes de gravar o relatório, ou se o JUnit pronto não foi atualizado pela pipeline, o Hefesto lê o arquivo que sobrou de uma execução anterior: os testes aparecem aprovados, mas não rodaram agora. No Jenkins o plugin JUnit já recusa relatório anterior ao build; no GitHub Actions o artefato é da própria execução.

## Decisão

1. **`EXECUTOR=local`:** é de outra execução o arquivo JUnit gravado antes de o comando começar (com folga de 2 s para o relógio).
2. **`EXECUTOR=junit`:** não há disparo para comparar; é de outra execução o arquivo com mais de `EVIDENCIA_IDADE_MAXIMA_H` horas (padrão **24**; `0` desliga).
3. O Hefesto devolve `relatorioVelho` com os nomes dos arquivos e avisa no log (`arquivosVelhos`, função pura).
4. Com `relatorioVelho`, `execucaoComFalha` responde sim: `situacao.json` fica `falhas` (com `relatorioVelho`), a linha do resultado diz "relatório de outra execução", o `resumo.md` avisa no topo, o painel mostra o build em amarelo e o `npm run hefesto` sai com código 1.
5. No `DRY_RUN` a regra não se aplica.

## Consequências

- JUnit pronto que a pipeline atualiza uma vez por dia precisa de `EVIDENCIA_IDADE_MAXIMA_H` maior que o intervalo entre as execuções.
- Comando local que quebra antes de gravar o relatório deixa de passar por aprovado com o relatório da véspera.
