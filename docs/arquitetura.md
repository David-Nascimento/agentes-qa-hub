# Arquitetura

## Visão geral

![Fluxo dos agentes](img/fluxo.png)

O agentes-qa-hub leva uma story do Jira até o resultado no ciclo do Zephyr Scale, passando pelo Jenkins. Cada etapa é um agente com uma responsabilidade só, e o Zeus orquestra o fluxo.

```mermaid
flowchart LR
    S[Story no Jira] --> H1[Hermes<br/>lê a story]
    H1 --> A[Atena<br/>avalia critérios<br/>gera cenários]
    A --> H2[Hermes<br/>cria casos no Zephyr]
    H2 --> F[Hefesto<br/>roda o job no Jenkins]
    F --> H3[Hermes<br/>grava resultados no ciclo]
    H3 --> R[saida/STORY<br/>.feature · resumo · relatório]
    Z{{Zeus}} -. orquestra .-> H1 & A & H2 & F & H3
    T{{Têmis}} -. revisa antes de gravar .-> H2
```

Fora do fluxo, o **Argos** é um agente fixo e só de leitura: a cada poucos minutos consulta Jenkins, GitHub Actions e Zephyr, compara com a rodada anterior e avisa de falhas, lentidão e cenários instáveis ([guia](guias/argos.md), ADR 0010).

## Camadas

```
src/
├── cli/          Entrada: interpreta os comandos `npm run …`
├── agentes/      Regras do negócio de QA (o que fazer, quando parar, DRY_RUN)
│   ├── atena/      cenarios.js (regras + IA) · criterios.js (qualidade) · feature.js (.feature revisado) · pacote.js (QA Automation Kit)
│   ├── hermes.js   casos e resultados
│   ├── hefesto.js  executores (jenkins, github, local, junit) e leitura dos testes
│   ├── iris.js     plano das camadas por story e cobertura (API, web, app)
│   ├── mnemosine.js memória: triagem, erros já vistos, busca de bug
│   ├── jano.js     porteiro: agentes de fora (registro/*.json), em qualquer linguagem (ADR 0025)
│   ├── zeus.js     orquestração e relatórios
│   ├── temis.js    supervisora: .env antes de começar, prazos, portão antes de gravar, escalada
│   └── argos.js    agente fixo, só leitura: pipelines e tempos dos cenários
├── painel/       Coworking em 2.5D, com andares e sala de incidente (somente leitura, lê saida/eventos.jsonl)
├── integracoes/  Só chamadas HTTP aos sistemas externos
│   ├── jira-zephyr.js
│   ├── jenkins.js  (inclui o final do log do console, para o Argos)
│   ├── github.js   Actions, só leitura (Argos)
│   ├── github-execucao.js  dispara workflow e baixa o JUnit (Hefesto)
│   └── ia.js       12 provedores em 3 formatos (Anthropic, Gemini, OpenAI) + mascaramento (ADR 0022)
└── core/         Infraestrutura comum
    ├── config.js     .env, HTTPS obrigatório, máscara de segredos
    ├── http.js       cliente HTTP, erros sem segredo
    ├── tentativas.js nova tentativa segura (escrita não repete 5xx)
    ├── erros.js      erro em três linhas: onde, o que aconteceu, o que fazer
    ├── junit.js      leitor de JUnit XML (Playwright, Cypress, RSpec, Karate, pytest, k6)
    ├── zip.js        leitor de ZIP (artefatos do GitHub)
    ├── eventos.js    saida/eventos.jsonl para o painel
    └── log.js
```

Dependências entre camadas: `cli → agentes → integracoes → core`. Nenhuma camada importa a de cima.

| Camada | Pode | Não pode |
| --- | --- | --- |
| `agentes/` | Decidir, validar, aplicar `DRY_RUN`, escrever em `saida/` | Montar URL ou cabeçalho HTTP |
| `integracoes/` | Conhecer endpoints, formatos e autenticação de cada sistema | Ler `DRY_RUN`, decidir o fluxo |
| `core/` | Ler o ambiente, fazer HTTP com nova tentativa segura, mascarar segredos, montar o erro em três linhas | Conhecer as regras de QA |

Trocar o Zephyr por outro gerenciador de testes, por exemplo, significa escrever outra `integracoes/<sistema>.js` com as mesmas funções. Os agentes não mudam.

## Fluxo do Zeus

| # | Etapa | Agente | Escreve em sistema externo? |
| --- | --- | --- | --- |
| 1 | Ler a story | Hermes | Não |
| 2 | Avaliar os critérios de aceite | Atena | Não (local) |
| 3 | Gerar cenários (regras ou IA), ou ler o `.feature` revisado (`--feature`) | Atena | Só envia à IA, se ligada, com dados mascarados |
| 4 | Criar os casos de teste (só os que ainda não têm `@PROJ-T…`) | Hermes | Sim (Zephyr), exceto com `DRY_RUN` |
| 5 | Executar a suíte | Hefesto | Sim (dispara build), exceto com `DRY_RUN` |
| 6 | Gravar os resultados | Hermes | Sim (Zephyr), exceto com `DRY_RUN` |
| 7 | Relatórios | Zeus | Não (`saida/`) |

Com `ATENA_BLOQUEAR_VAGOS=true`, o fluxo para entre as etapas 2 e 4 se houver critério vago.

A **Têmis** acompanha o fluxo inteiro: cronometra cada etapa, decide as novas tentativas no `core/http.js` e, entre as etapas 3 e 4, revisa os cenários e (com Jira real) espera a aprovação de uma pessoa antes de o Hermes gravar. Veja o [guia da Têmis](guias/temis.md) e o [ADR 0012](adr/0012-temis-supervisora.md).

## Fluxo revisado (recomendado com Jira real)

![Fluxo revisado](img/fluxo-revisado.png)

```mermaid
flowchart LR
    A[atena avaliar] --> G[atena: rascunho .feature]
    G --> R[QA + IDE revisam o .feature]
    R --> D[zeus --feature com DRY_RUN]
    D --> X[zeus --feature]
    X --> F[.feature com as chaves dos casos]
    F -. próxima execução reaproveita .-> X
```

O `.feature` revisado é a fonte da verdade (ADR 0007): o Zeus não gera nada de novo, cria só os casos que ainda não existem e escreve as chaves no próprio arquivo, preservando comentários e edições.

## Como o resultado volta para o caso certo

O Zeus casa cada teste do relatório JUnit do Jenkins com um caso do Zephyr:

1. pela **chave do caso no nome** do cenário (`PROJ-T12 Login com senha válida`), que é como o `.feature` gerado sai;
2. ou pelo **nome igual**, ignorando acentos, caixa e espaços, para cenários que já existiam.

Teste sem correspondência é ignorado. Caso sem resultado aparece como "sem resultado" no resumo.

## Guias

Passo a passo de cada integração em [`docs/guias/`](guias/).

## Decisões

As decisões técnicas e seus motivos estão em [`docs/adr/`](adr/).
