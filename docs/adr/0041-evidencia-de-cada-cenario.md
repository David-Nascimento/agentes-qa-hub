# ADR 0041: Cada cenário esperado precisa de evidência

- Status: aceito
- Data: 2026-12-15

## Contexto

A regra fail-closed (ADR 0040) barra a execução vazia, o build que não termina SUCCESS e o build com 0 aprovados e testes pulados. Faltava a execução parcial: a story gerou 3 cenários, o relatório trouxe 2 aprovados e o terceiro nem apareceu (nome diferente, tag que não pegou, teste removido). O build vinha SUCCESS, nada falhava e o Zeus aprovava.

## Decisão

1. **Cenário esperado sem evidência segura a aprovação.** Conta como sem evidência o cenário que não casou com nenhum teste do relatório (em nenhuma camada) e o Esquema do Cenário com exemplo que não apareceu (`semEvidencia`).
2. Com um build real e pelo menos um cenário sem evidência, `execucaoComFalha` responde sim: `situacao.json` fica `falhas` (com `cenariosSemResultado`), a linha do resultado diz quantos cenários não rodaram e o `npm run zeus` sai com código 1.
3. O `resumo.md` mostra o aviso no topo; o `relatorio.json` e o `fluxo_fim` levam `cenariosSemResultado`; no painel, a etapa de execução e o histórico ficam amarelos.
4. Teste pulado pelo executor não entra nessa conta: ele já deixa o build UNSTABLE.
5. No `DRY_RUN` (sem build real) a regra não se aplica.

## Consequências

- O verde passa a exigir um resultado para cada cenário que saiu da story. Cenário que não roda de propósito precisa sair do `.feature` revisado.
- Nome diferente entre o `.feature` e o teste passa a reprovar a execução; a seção "Testes do relatório que não casaram com nenhum cenário" do resumo mostra a diferença.
