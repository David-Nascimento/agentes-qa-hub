# Guia dos executores: onde o Hefesto roda os testes

O Hefesto não depende mais do Jenkins. Para rodar várias camadas da mesma story (API, web e app), cada uma num executor, veja a [Íris](iris.md). Ele roda os testes (ou só lê o resultado) num destes **executores** e devolve o resultado de cada cenário no mesmo formato. Para o Zeus, a Têmis, o Hermes e o painel, nada muda. Decisão técnica: [ADR 0014](../adr/0014-executores-e-junit.md).

| `EXECUTOR` | O que faz | Bom para |
| --- | --- | --- |
| `jenkins` (padrão) | Dispara o job, acompanha o build e lê o `testReport` | Karate, Ruby e o que já roda no Jenkins |
| `github` | Dispara um workflow do GitHub Actions, espera terminar e baixa o JUnit do artefato | Playwright, Cypress, k6 em repositórios com Actions |
| `local` | Roda um comando na sua máquina e lê o JUnit gerado | Rodar a suíte local antes de subir |
| `junit` | Só lê um JUnit que já existe, de qualquer pipeline | GitLab, Azure, Bamboo, resultado baixado à mão |

O resultado sempre chega como **JUnit XML**, o formato que quase toda ferramenta sabe gerar. O leitor não tem dependências e foi testado com a saída de Playwright, Cypress, RSpec, Karate, pytest e k6 (`test/fixtures/junit/`).

## Como o resultado volta para o caso certo

O Hefesto casa cada teste com o cenário, nesta ordem:

1. pela **chave do caso** em qualquer lugar do nome: `Login › PROJ-T12 Login com sucesso @PROJ-T12`, `test_PROJ_T12_login` (pytest);
2. pelo **nome igual** ao do cenário;
3. pelo **nome no fim do título** (o Playwright e o Cypress põem o `describe` antes).

O QA Automation Kit já gera os testes com a chave no começo do título, então o caso 1 resolve quase tudo.

## GitHub Actions

```ini
EXECUTOR=github
EXECUTOR_GITHUB_REPO=David-Nascimento/playwright-ts-framework
EXECUTOR_GITHUB_WORKFLOW=e2e.yml          # nome do arquivo em .github/workflows
EXECUTOR_GITHUB_REF=main
EXECUTOR_GITHUB_ARTEFATO=junit-results    # vazio = o que tiver junit, test, result ou report no nome
GITHUB_TOKEN=                             # fine-grained, "Actions: Read and write" no repositório dos testes
```

O workflow precisa aceitar disparo manual e publicar o JUnit como artefato:

```yaml
on:
  workflow_dispatch:
jobs:
  e2e:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm ci && npx playwright install --with-deps
      - run: npx playwright test --reporter=junit
        env:
          PLAYWRIGHT_JUNIT_OUTPUT_NAME: results/junit.xml
      - uses: actions/upload-artifact@v4
        if: always()               # publica o JUnit mesmo quando algum teste falha
        with:
          name: junit-results
          path: results/*.xml
```

No terminal:

```
[Zeus] 4/5 Hefesto executando: GitHub David-Nascimento/playwright-ts-framework · e2e.yml
[Hefesto] e2e.yml #1 disparado: https://github.com/David-Nascimento/playwright-ts-framework/actions/runs/900001
[Hefesto] e2e.yml #1 rodando…
[Hefesto] JUnit: 1 arquivo(s) no artefato "junit-results"
[Zeus] Triagem: PROJ-T3 nova
[Zeus] Pronto: 3 ok, 1 falha (1 nova), 0 sem resultado → saida/PROJ-101
```

O disparo do GitHub não devolve o número da execução: o Hefesto anota as execuções que já existem, dispara e fica com a primeira nova que aparecer. Inputs do workflow: `--param nome=valor` (cada um precisa estar declarado em `workflow_dispatch.inputs`).

## Comando local

```ini
EXECUTOR=local
EXECUTOR_LOCAL_COMANDO=npx playwright test --reporter=junit
EXECUTOR_LOCAL_PASTA=E:\Projetos\qa\playwright-ts-framework
EXECUTOR_JUNIT=results\junit.xml          # relativo à pasta acima
```

O comando recebe só o ambiente mínimo do sistema (`PATH`, pastas do usuário e temporárias, idioma, proxy, certificados, `JAVA_HOME`). Os tokens do projeto (Jira, Jenkins, GitHub, IA, e-mail, webhooks) **nunca** chegam aos testes. Se a suíte precisa de variáveis suas, liste-as por nome ou prefixo:

```ini
EXECUTOR_LOCAL_VARIAVEIS=BASE_URL,CYPRESS_*
```

Por camada: `EXECUTOR_WEB_LOCAL_VARIAVEIS=…` (sem ela, vale a geral). Listar uma credencial do projeto é erro de configuração ([ADR 0036](../adr/0036-ambiente-minimo-e-tetos.md)).

Um código de saída diferente de zero é normal quando algum teste falha: o que vale é o JUnit. Se o comando quebrar **antes** de gerar o JUnit, o erro mostra a última linha da saída.

## Só ler um JUnit

```powershell
npm run zeus -- PROJ-101 --junit E:\resultados\junit.xml     # só nesta execução
npm run hefesto -- junit E:\resultados                       # mostra o que leu, sem gravar nada
```

`EXECUTOR_JUNIT` (ou `--junit`) aceita um arquivo, uma pasta (lê os `.xml` de até 3 níveis, sem `node_modules`) ou um padrão como `results\*.xml`.

## Gerando JUnit em cada ferramenta

| Ferramenta | Como |
| --- | --- |
| Playwright | `--reporter=junit` e `PLAYWRIGHT_JUNIT_OUTPUT_NAME=results/junit.xml` |
| Cypress | `mocha-junit-reporter` com `mochaFile: results/junit-[hash].xml` |
| RSpec (Ruby) | gem `rspec_junit_formatter`: `rspec --format RspecJunitFormatter --out results/rspec.xml` |
| Karate | já gera em `target/karate-reports/*.xml` |
| pytest | `pytest --junitxml=results/pytest.xml` |
| k6 | `handleSummary` com `jUnit` do `k6-summary` (cada threshold vira um caso) |

## Erros comuns

| Erro | O que fazer |
| --- | --- |
| `GitHub: não encontrado (HTTP 404)` na etapa 4 | Confira `EXECUTOR_GITHUB_REPO` e o nome do arquivo em `EXECUTOR_GITHUB_WORKFLOW` |
| `GitHub: pedido inválido (HTTP 422)` | O workflow precisa de `on: workflow_dispatch`, a branch precisa existir e cada `--param` precisa ser um input declarado |
| `não publicou artefato com o JUnit` | Falta o `actions/upload-artifact` (com `if: always()`) |
| `não parece um JUnit XML` | O caminho aponta para outro arquivo, ou o reporter JUnit não está ligado |
| `Cenário não encontrado no relatório do GitHub Actions` | O título do teste não tem a chave nem o nome do cenário |

Antes da etapa 1, a Têmis confere o `.env` do executor escolhido (repositório, workflow e token; comando e caminho do JUnit) e para tudo se faltar algo.

## Relatório de outra execução

O Hefesto confere a data do JUnit ([ADR 0043](../adr/0043-relatorio-velho.md)). No `local`, o arquivo gravado antes de o comando começar é da execução anterior (o comando falhou antes de gravar?). No `junit`, o arquivo com mais de `EVIDENCIA_IDADE_MAXIMA_H` horas (padrão 24). Nos dois casos a execução não é aprovada, e o motivo aparece na linha do resultado e no resumo.
