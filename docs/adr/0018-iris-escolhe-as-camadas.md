# ADR 0018: a Íris escolhe as camadas de cada story

- **Status:** Aceito
- **Data:** 2026-12-09
- **Relacionados:** [ADR 0014](0014-executores-e-junit.md), [ADR 0016](0016-iris-cobertura-por-camada.md)

## Contexto

Na 0.15.0 as camadas eram fixas no `.env` (`CAMADAS=api,web,app`): toda story rodava em todas. Isso limita:
uma story só de API disparava o Appium à toa, uma story só de app gastava o pipeline de web, e a cada
camada nova era preciso mexer na lista. Quem sabe onde a story roda é a própria story.

## Decisão

1. **As camadas existem no `.env`; quem escolhe é a story.** Basta declarar o executor de cada uma
   (`EXECUTOR_WEB=github`, `EXECUTOR_APP=local`…). `CAMADAS` passa a ser opcional e só fixa a ordem.
2. **Antes da etapa 4, a Íris faz o plano** com os sinais que existirem:
   - pedido no comando: `--camadas web,app` ou `--camadas todas` (manda sobre tudo);
   - componente e labels da story (o Hermes passa a lê-los);
   - um campo próprio do Jira (`IRIS_CAMPO`), em texto, lista ou opções;
   - as tags `@api`/`@web`/`@app` (`@mobile`) dos cenários.
3. **Regra padrão: o nome da camada.** Uma camada `app` é escolhida por qualquer sinal com a palavra `app`
   (ou `mobile`); `web` também por `frontend`; `api` por `backend`. Comparação sem acento e sem maiúscula, por
   palavra inteira (`webhook` não é `web`). Para nomes diferentes, `EXECUTOR_<C>_QUANDO=componente:App Mobile,label:android,tag:@app`
   troca a regra padrão por regras com tipo.
4. **Sem sinal:** `IRIS_SEM_SINAL=todas` (padrão) roda todas, como antes; `nenhuma` para com erro de configuração,
   sem disparar nada.
5. **Transparente:** o plano (o que roda, por quê e o que ficou fora) vai para o log, o `resumo.md`, o
   `relatorio.json`, o painel (a Íris conta ao Hefesto) e o `npm run iris -- plano <STORY>`, que mostra o plano
   sem executar.
6. **Paralelo opcional:** `IRIS_PARALELO=true` dispara as camadas escolhidas juntas; o relatório mantém a ordem do `.env`.

## Consequências

- Nenhuma story fica presa a uma lista fixa, e camadas novas entram só com o executor.
- Sem nenhum sinal, o comportamento é o da 0.15.0 (todas), então nada quebra.
- A Têmis continua conferindo o `.env` de todas as camadas declaradas.
- Uma camada fora do plano não conta como falha; se uma tag pede uma camada que não existe no `.env`, a Íris avisa.
