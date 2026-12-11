# ADR 0029: Esquema do Cenário no .feature revisado

- Status: aceito
- Data: 2026-12-11
- Substitui, no ADR 0007, a nota de que o "Esquema do Cenário" não era suportado.

## Contexto

Stories reais têm regras que variam só nos dados (perfis, valores-limite, mensagens). O QA escreve isso como `Esquema do Cenário` com `Exemplos`. Até aqui o esquema virava aviso e era ignorado, e o revisor tinha de separar em cenários simples.

## Decisão

- A Atena lê `Esquema do Cenário` (e `Delineação do Cenário`, `Scenario Outline`) com um ou mais blocos de `Exemplos`. Blocos com o mesmo cabeçalho se juntam; bloco com outras colunas ou linha com outro número de colunas vira aviso; `<coluna>` usada nos passos sem coluna na tabela vira aviso; esquema sem linhas é ignorado com aviso.
- **Um caso no Zephyr por esquema**, com o script BDD trazendo os passos e a tabela de Exemplos. A chave entra no esquema, como num cenário.
- **Resultado:** o relatório traz uma linha por exemplo (nome com os valores no lugar de `<coluna>`, ou o mesmo nome com `[2]`, `#2`, `(example 2)`). Todas contam para o mesmo caso: passa só se todas passarem; o comentário no Zephyr diz `exemplos: X ok, Y falha de N` e quantas ficaram sem resultado. Um teste com o nome exato de um cenário simples nunca é puxado por um esquema parecido.

## Consequências

- Linha de exemplo sem resultado não reprova o caso (pode ser um exemplo marcado para não rodar), mas aparece no comentário e no resumo.
- Um caso por esquema mantém o Zephyr enxuto; quem quiser um caso por linha separa em cenários simples, como antes.
