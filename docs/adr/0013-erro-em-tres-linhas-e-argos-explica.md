# 0013 · Erro em três linhas e o Argos explica a falha

- **Status:** Aceito
- **Data:** 2026-12-09

## Contexto

Testando os erros de ponta a ponta, apareceram problemas: a orientação da Têmis saía antes do erro, a dica do erro contradizia a da Têmis (mock × VPN), a orientação era genérica, e falta de configuração (ciclo vazio) só aparecia na etapa 5, depois de criar casos e rodar o build. No Argos: só a execução mais nova de cada pipeline era olhada (uma falha no meio se perdia), PRs com falha em branch de feature disparavam alerta, cancelado contava como falha e o alerta não dizia o porquê.

## Decisão

- Erro em três linhas: onde (etapa, agente, ação), o que aconteceu (`resumirErro`) e o que fazer (`orientar`, em `core/erros.js`). A orientação conhece o sistema, a etapa e o `.env`, e é a mesma no Zeus, nos comandos avulsos, no Argos e no painel.
- Quem lança um erro do próprio código diz a categoria e o que fazer (`erroCom`).
- A Têmis confere o `.env` antes da etapa 1 e para com a lista de tudo o que falta, sem ler, criar ou disparar nada.
- O Argos analisa todas as execuções desde a última rodada, explica cada falha (cenário e mensagem do JUnit; senão, a linha de erro dos últimos 64 KB do log do console, mascarada; no GitHub, o job e o passo), acompanha a branch padrão sem PRs, trata cancelado como neutro, calcula a média só com execuções que passaram e avisa build travado.

## Consequências

- O Argos faz mais leituras só quando há falha nova (testReport, log ou jobs do GitHub): continua só leitura.
- O log do console pode ter dados sensíveis que não estão no `.env`: o Argos guarda só uma linha (até 200 caracteres), mascarada, e só no `saida/` local.
