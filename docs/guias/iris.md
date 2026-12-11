# Guia da Íris: cobertura por camada (API, web e app)

A mesma story testada nas camadas em que ela roda: API no Jenkins (Karate), web no GitHub Actions (Playwright, Cypress, Selenium), app no emulador (Appium). O **Hefesto** executa cada camada no seu executor; a **Íris** junta tudo por cenário e mede a cobertura. Antes de executar, a Íris escolhe as camadas de cada story pelos sinais dela. Decisões técnicas: [ADR 0016](../adr/0016-iris-cobertura-por-camada.md) e [ADR 0018](../adr/0018-iris-escolhe-as-camadas.md).

![A Íris no quadro: o que cada camada cobriu e o que faltou](../img/cobertura.png)

## Configuração

```ini
EXECUTOR_API=jenkins
EXECUTOR_API_JENKINS_JOB=karate-api-tests

EXECUTOR_WEB=github
EXECUTOR_WEB_GITHUB_REPO=David-Nascimento/playwright-ts-framework
EXECUTOR_WEB_GITHUB_WORKFLOW=e2e.yml

EXECUTOR_APP=local
EXECUTOR_APP_LOCAL_COMANDO=npx wdio run wdio.android.conf.ts
EXECUTOR_APP_LOCAL_PASTA=E:\Projetos\qa\app-mobile
EXECUTOR_APP_JUNIT=results\*.xml
```

Cada camada aceita as mesmas variáveis do executor único, com o nome da camada no meio: `EXECUTOR_<CAMADA>`, `EXECUTOR_<CAMADA>_JENKINS_JOB`, `_GITHUB_REPO`, `_GITHUB_WORKFLOW`, `_GITHUB_REF`, `_GITHUB_ARTEFATO`, `_LOCAL_COMANDO`, `_LOCAL_PASTA` e `_JUNIT`. Declarar o executor já cria a camada (na ordem api, web, app e depois as outras); `CAMADAS=api,web,app` é opcional e só fixa outra ordem. Sem nenhuma camada declarada, tudo funciona com um executor só. Os nomes são livres (`api`, `web`, `android`, `ios`).

## Em quais camadas a story roda (o plano)

Antes da etapa 4, a Íris lê os sinais da story e decide:

| Sinal | Exemplo | Escolhe |
| --- | --- | --- |
| `--camadas` no comando | `npm run zeus -- PROJ-102 --camadas web,app` | só essas (manda sobre os outros) |
| Componente da story | `Portal Web`, `App Mobile` | `web`, `app` |
| Label da story | `api`, `mobile`, `backend` | `api`, `app`, `api` |
| Campo próprio (`IRIS_CAMPO`) | `Web, App` | `web`, `app` |
| Tags do `.feature` | `@web`, `@app`, `@mobile` | `web`, `app`, `app` |

Sem configuração, vale o **nome da camada** como palavra inteira, sem acento e sem maiúscula, com sinônimos: `app` = `mobile`, `web` = `frontend`, `api` = `backend` (`webhook` não é `web`). Quando o nome no Jira é outro, dê regras à camada:

```ini
EXECUTOR_APP_QUANDO=componente:Aplicativo,label:android,tag:@app
```

Com regras, só elas valem para aquela camada. Sem nenhum sinal, `IRIS_SEM_SINAL=todas` (padrão) roda todas; com `nenhuma`, o fluxo para antes de executar e diz o que marcar na story. `IRIS_PARALELO=true` dispara as camadas escolhidas juntas.

Para ver o plano sem executar nada:

```bash
npm run iris -- plano PROJ-102
```

```
[Hermes] Story PROJ-102: Exportar extrato em PDF
[Íris] Plano: api (label api) · web (componente Portal Web) · fora: app
┌─────────┬────────┬───────┬──────────────────────────────────────────┐
│ (index) │ camada │ roda  │ porque                                   │
├─────────┼────────┼───────┼──────────────────────────────────────────┤
│ 0       │ 'api'  │ 'sim' │ 'label api'                              │
│ 1       │ 'web'  │ 'sim' │ 'componente Portal Web'                  │
│ 2       │ 'app'  │ 'não' │ 'nenhum sinal da story para esta camada' │
└─────────┴────────┴───────┴──────────────────────────────────────────┘
```

No fluxo, o plano aparece no log (`[Íris] Plano: api (label api) · web (componente Portal Web) · fora: app`), no `resumo.md` e no painel, onde a Íris diz da mesa dela em que camadas a story roda e o Hermes leva o plano ao Hefesto.

![A Íris conta ao Hefesto em quais camadas a story roda](../img/plano.png)

## Como o resultado é combinado

| Cenário | api | web | app | Resultado no Zephyr |
| --- | --- | --- | --- | --- |
| Login com sucesso | ✅ | ✅ | ✅ | Pass |
| Senha errada mostra mensagem | ✅ | ❌ | — | **Fail**: basta uma camada falhar |
| Recuperar senha | — | — | — | Sem resultado |

- O erro diz a camada: `[web] Expected: "E-mail ou senha inválidos" · Received: "Erro inesperado"`.
- O Zephyr recebe **um resultado por caso**, com o comentário do que cada camada disse: `api: karate-api-tests #12 · web: … e2e.yml #3 · app: JUnit · junit.xml — [falha nova] [web] …`.
- **Uma camada fora não derruba as outras**: se o emulador não subir, a API e a web seguem, e o relatório mostra `⛔ app não rodou: … → o que fazer`.

## Cobertura esperada pelas tags

No `.feature` revisado, diga onde cada cenário precisa ser testado com `@api`, `@web` e `@app` (`@mobile` vale como app), no cenário ou na Funcionalidade inteira:

```gherkin
@PROJ-101 @web
Funcionalidade: Login

  @PROJ-T1 @api @app
  Cenário: Login com sucesso
```

O que a tag pede e não veio aparece como **⚠️ falta** na tabela.

## O que a Íris mede

```
## Cobertura por camada
4 de 4 cenário(s) com resultado em pelo menos uma camada.

| Camada | Execução                     | ok | falha | Testes sem cenário |
| api    | Jenkins karate-api-tests #12 | 3  | 1     | 0                  |
| web    | GitHub … · e2e.yml #3        | 3  | 1     | 0                  |
| app    | JUnit · app.xml (UNSTABLE)   | 1  | 1     | 1 (App Tela de boas-vindas aparece) |

| Caso    | Cenário                                     | api | web | app       |
| PROJ-T1 | Deve acessar a página inicial               | ✅  | ✅  | ✅        |
| PROJ-T3 | A conta deve ficar bloqueada por 15 minutos | ❌  | ❌  | ❌        |
| PROJ-T4 | O botão Entrar fica desabilitado            | ✅  | ✅  | ⚠️ falta  |
```

- **Testes sem cenário:** testes que rodaram mas não são de nenhum cenário da story (outra story, ou título sem a chave).
- `npm run iris -- PROJ-101` mostra a cobertura da última execução.

## App (Appium) e web: gerando o JUnit

| Ferramenta | Como |
| --- | --- |
| Appium + WebdriverIO | `@wdio/junit-reporter` com `outputDir: './results'` |
| Appium + Java (TestNG ou JUnit) | o Maven Surefire já grava em `target/surefire-reports/*.xml` |
| Appium + Python | `pytest --junitxml=results/app.xml` |
| Selenium + Java | Surefire, como acima |
| Playwright, Cypress | veja o [guia dos executores](executores.md) |

Ponha a chave do caso no título do teste: `PROJ-T12 entra com e-mail e senha`. No Java, o nome é o do método: `PROJ_T12_entraComEmailESenha` (ou use `@DisplayName("PROJ-T12 …")`). Em mobile, subir o emulador e instalar o app é lento: ajuste `BUILD_TIMEOUT_S` e o prazo da etapa 4 da Têmis (`TEMIS_PRAZOS=4=2400`).
