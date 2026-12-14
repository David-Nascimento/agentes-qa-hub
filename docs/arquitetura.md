# Arquitetura

## Visão geral

![Fluxo dos agentes](img/fluxo.png)

O agentes-qa-hub leva uma story do Jira até o resultado no ciclo do Zephyr Scale, passando pelo Jenkins. Cada etapa é um agente com uma responsabilidade só, e o Zeus orquestra o fluxo.

```mermaid
flowchart LR
    Q[Quadro do Jira<br/>Pronto para teste · Em teste] --> C[Cairós]
    P[npm run pedir] --> HE
    C --> HE[Héstia<br/>fila do escritório]
    HE --> S
    S[Story no Jira] --> H1[Hermes<br/>lê a story]
    H1 --> A[Atena<br/>avalia critérios<br/>gera cenários]
    A --> H2[Hermes<br/>cria casos no Zephyr]
    H2 --> F[Hefesto<br/>roda o job no Jenkins]
    F --> H3[Hermes<br/>grava resultados no ciclo]
    H3 --> R[saida/STORY<br/>.feature · resumo · relatório]
    Z{{Zeus}} -. orquestra .-> H1 & A & H2 & F & H3
    T{{Têmis}} -. revisa antes de gravar .-> H2
    H3 -. triagem e bug .-> M[Mnemósine]
    T -. escalada, aprovação .-> E[Eco<br/>Teams · webhook · e-mail]
```

A story chega pela fila do escritório: pedida à mão (`npm run pedir`) ou trazida pelo **Cairós** quando cai numa coluna de teste do quadro ([guia](guias/cairos.md)). O **Eco** repete fora do terminal o que precisa da pessoa ([guia](guias/eco.md)).

Fora do fluxo, o **Argos** é um agente fixo e só de leitura: a cada poucos minutos consulta Jenkins, GitHub Actions e Zephyr, compara com a rodada anterior e avisa de falhas, lentidão e cenários instáveis ([guia](guias/argos.md), ADR 0010).

## Camadas

```
src/
├── cli/          Entrada: interpreta os comandos `npm run …` e monta o processo (liga o banco nos eventos)
├── painel/       Painel (somente leitura, ADR 0027)
│   ├── servidor.js  BACK: entrega web/ e repassa os eventos do banco (ou do .jsonl) por SSE; só GET, só localhost
│   └── web/         FRONT: só desenha o que os eventos dizem
│       ├── index.html · estilo.css
│       └── js/  base · estado (regras e dados dos eventos, sem tela) · interface (HTML) · planta (mesas e A*)
│                cenas (o que cada evento vira) · desenho · personagens · principal (laço, SSE, demonstração, replay)
├── agentes/      Regras do negócio de QA (o que fazer, quando parar, DRY_RUN)
│   ├── atena/      cenarios.js (regras + IA) · criterios.js (qualidade) · feature.js (.feature revisado, Esquema do Cenário) · pacote.js (QA Automation Kit) · metis.js e nice.js (subagentes)
│   ├── hermes.js   titular: monta os subagentes de hermes/ (pa.js lê a story · autolico.js cria os casos · eudoro.js grava os resultados)
│   ├── subagentes.js  registro dos subagentes (ADR 0039)
│   ├── hefesto.js  executores (jenkins, github, local, junit) e leitura dos testes
│   ├── iris.js     plano das camadas por story e cobertura (API, web, app)
│   ├── mnemosine.js memória: triagem, erros já vistos, busca de bug, bug de falha nova (ADR 0030)
│   ├── jano.js     porteiro: agentes de fora (registro/*.json), em qualquer linguagem (ADR 0025)
│   ├── eco.js      avisos fora do terminal: Teams, webhook, e-mail (ADR 0031)
│   ├── cairos.js   quadro do Jira: colunas de teste (pt/en) → fila do escritório (ADR 0032)
│   ├── talos.js    o que mudou entre duas execuções: regressões contra a linha de base (ADR 0037)
│   ├── hestia.js   guardiã do escritório: fila de pedidos, retomada e tarefas (ADR 0026)
│   ├── zeus.js     orquestração, pontos de controle por etapa e relatórios
│   ├── temis.js    supervisora: .env antes de começar, prazos, portão antes de gravar, escalada
│   └── argos.js    agente fixo, só leitura: pipelines e tempos dos cenários
├── integracoes/  Só chamadas HTTP aos sistemas externos
│   ├── jira-zephyr.js
│   ├── jenkins.js  (inclui o final do log do console, para o Argos)
│   ├── github.js   Actions, só leitura (Argos)
│   ├── github-execucao.js  dispara workflow e baixa o JUnit (Hefesto)
│   └── ia.js       12 provedores em 3 formatos (Anthropic, Gemini, OpenAI) + mascaramento (ADR 0022)
├── dados/        Banco do escritório: SQLite que já vem no Node (node:sqlite), sem dependência (ADR 0026)
│   ├── banco.js      abre o arquivo, WAL, migrações versionadas (PRAGMA user_version)
│   ├── fila.js       pedidos: aguardando → rodando → feito | erro; retomar, cancelar, órfãos
│   ├── pontos.js     pontos de controle por pedido e etapa (retomada sem duplicar)
│   ├── eventos.js    barramento de eventos (o painel lê daqui)
│   ├── incidentes.js incidentes abertos e resolvidos (a regra é da Têmis)
│   ├── quadro.js     a última coluna de teste em que cada story foi vista (Cairós)
│   ├── trava.js      um escritório por banco, com sinal de vida
│   └── transacao.js  transação curta (BEGIN IMMEDIATE)
└── core/         Infraestrutura comum
    ├── config.js     .env (infra/env), HTTPS obrigatório, máscara de segredos
    ├── http.js       cliente HTTP, erros sem segredo
    ├── tentativas.js nova tentativa segura (escrita não repete 5xx)
    ├── erros.js      erro em três linhas: onde, o que aconteceu, o que fazer
    ├── junit.js      leitor de JUnit XML (Playwright, Cypress, RSpec, Karate, pytest, k6)
    ├── zip.js        leitor de ZIP (artefatos do GitHub)
    ├── eventos.js    emitir: .jsonl (gira em 20 MB) e destinos registrados (o CLI registra o banco); story do contexto
    ├── arquivos.js   gravação segura: atômica, em fila por arquivo e mesclada (memória da Mnemósine; ADR 0033)
    └── log.js
```

Fora do código, o que é ambiente e infraestrutura fica em `infra/` (ADR 0038):

```
infra/
├── env/       .env.example (o mínimo para rodar) · .env.completo.example (ajustes por agente)
│              e, fora do Git, o seu .env e os perfis .env.<nome> (ADR 0019)
├── docker/    Dockerfile · Dockerfile.dockerignore · docker-compose.yml (ADR 0034)
└── jenkins/   Jenkinsfile da esteira (ADR 0034)
```

O CI continua em `.github/workflows/`, onde o GitHub exige.

Dependências entre camadas: `cli, painel → agentes → integracoes, dados → core`. Nenhuma camada importa a de cima: o `core` não conhece o banco (o CLI registra o banco como destino dos eventos) e o Zeus não conhece o banco (recebe só uma interface `retomada` com `ler` e `gravar`). O `npm run check` confere essa direção em cada importação (`scripts/verificar-camadas.mjs`), no CI e no Jenkinsfile.

| Camada | Pode | Não pode |
| --- | --- | --- |
| `agentes/` | Decidir, validar, aplicar `DRY_RUN`, escrever em `saida/` | Montar URL ou cabeçalho HTTP, escrever SQL |
| `integracoes/` | Conhecer endpoints, formatos e autenticação de cada sistema | Ler `DRY_RUN`, decidir o fluxo |
| `dados/` | Guardar e buscar fila, pontos de controle, eventos e a trava | Decidir o fluxo, chamar sistemas externos |
| `core/` | Ler o ambiente, fazer HTTP com nova tentativa segura, mascarar segredos, montar o erro em três linhas | Conhecer as regras de QA ou o banco |
| `painel/servidor.js` | Ler eventos (banco aberto só para leitura) e entregar `web/` | Gravar qualquer coisa, aceitar outro método que não GET |
| `painel/web/` | Desenhar e mostrar o que os eventos dizem | Falar com Jira, Jenkins ou o banco; usar outra conexão que não `EventSource` |

## Quem decide o quê (back e front)

| Assunto | Quem decide (back) | O que o painel faz (front) |
| --- | --- | --- |
| Fila de pedidos, retomada, limite de stories | Héstia + banco (`dados/fila.js`, `pontos.js`) | Mostra a fila pelos eventos `pedido` |
| Etapas, casos, builds, resultados | Zeus e os agentes; gravado no Jira/Zephyr e em `saida/` | Anima as cenas e o placar |
| Aprovação antes de gravar | Têmis (portão) e a pessoa (`npm run temis -- aprovar`) | Só mostra que está esperando |
| Incidente: abrir, orientar e resolver | Têmis (`decidirIncidentes`, tabela `incidentes`, ADR 0028) | Acende a sala no `incidente_aberto` e apaga no `incidente_resolvido` |
| Cronômetro, gargalo, replay, modo TV | — (é visão) | Calcula a partir dos eventos |

Não há regra de negócio no front: um teste garante que `web/` não tem as regras do incidente (ADR 0028).

## Banco do escritório

Um arquivo SQLite (`saida/agentes.db`, fora do Git) guarda a fila, os pontos de controle, os eventos e os incidentes. Vários processos usam o mesmo arquivo (o escritório, o `npm run pedir`, um `npm run zeus` avulso): WAL, espera de 5 s quando outro grava e transações curtas. Migrações versionadas rodam ao abrir. Detalhes no [guia do escritório](guias/escritorio.md) e no [ADR 0026](adr/0026-escritorio-fila-e-banco.md).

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
