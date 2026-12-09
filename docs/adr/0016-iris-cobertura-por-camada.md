# 0016 · Íris: a mesma story em API, web e app, com cobertura por camada

- **Status:** Aceito
- **Data:** 2026-12-09

## Contexto

O fluxo só tinha sido exercitado com testes de API (Karate). Uma story costuma ser testada em várias camadas, cada uma num repositório e numa ferramenta (Karate no Jenkins, Playwright no GitHub Actions, Appium num emulador), e o Zephyr tem um resultado por caso.

## Decisão

- **Cada funcionalidade é um agente.** A cobertura por camada é da **Íris** (`src/agentes/iris.js`); o Hefesto continua só executando.
- `CAMADAS=api,web,app` e, por camada, `EXECUTOR_<CAMADA>` e as mesmas variáveis do executor único com o nome da camada no meio. Sem `CAMADAS`, nada muda.
- O Hefesto roda as camadas uma depois da outra; uma camada que falha ao rodar não derruba as outras (fica no relatório com o que fazer). Se nenhuma rodar, o fluxo para com o erro da primeira.
- A Íris casa cada camada com os cenários e combina: **falha se qualquer camada falhar**, passa se nenhuma falhou e alguma passou. O erro guarda a camada (`[web] …`).
- Cobertura: ok e falha por camada, testes sem cenário, cenários sem resultado em nenhuma camada e a cobertura **esperada** pelas tags `@api`, `@web`, `@app` (`@mobile`) do `.feature` revisado.
- A triagem (Mnemósine) é feita por camada, com o histórico de cada uma.
- Testado com JUnit de Appium (WebdriverIO, TestNG/Surefire, pytest) e Selenium (JUnit 5).

## Consequências

- O Zephyr continua com um resultado por caso; o detalhe por camada vai no comentário e no `resumo.md`.
- As camadas rodam em sequência (logs legíveis, prazos simples). Rodar em paralelo fica para quando o tempo total pesar.
