# agentes-qa-hub

[![CI](https://github.com/David-Nascimento/agentes-qa-hub/actions/workflows/ci.yml/badge.svg)](https://github.com/David-Nascimento/agentes-qa-hub/actions/workflows/ci.yml)
![Versão 1.6.0](https://img.shields.io/badge/vers%C3%A3o-1.6.0-4C9A2A)
![Node.js 22.9+](https://img.shields.io/badge/node-22.9%2B-4C9A2A)
![Dependências: 0](https://img.shields.io/badge/depend%C3%AAncias-0-4C9A2A)
![Licença: proprietária](https://img.shields.io/badge/licen%C3%A7a-propriet%C3%A1ria-lightgrey)

Agentes de IA para QA: da story no Jira ao resultado no ciclo do Zephyr Scale, passando pelo Jenkins.

**Versão 1.0:** a esteira completa roda de ponta a ponta. A story que cai em "Em teste" no Jira entra sozinha na fila, passa pelas cinco etapas e termina com os resultados no Zephyr; quando um caso falha, vira bug no Jira, sem duplicar, e o time é avisado no Teams. Tudo testado no mock (341 testes); a validação no Jira, no Zephyr e no Teams da empresa é o próximo passo.

![Fluxo: o Cairós traz as stories do quadro do Jira e a Héstia cuida da fila; story → Atena → Hermes → Hefesto → resultado no Zephyr; o Zeus orquestra uma ou várias stories, a Têmis supervisiona e revisa antes de gravar, a Íris e a Mnemósine analisam e cuidam dos bugs, o Talos compara a execução com a linha de base, o Jano abre a porta para agentes de fora, o Argos vigia as pipelines e o Eco avisa no Teams ou por e-mail](docs/img/fluxo.png)

![Coworking dos agentes em ação: o Hermes busca a story no Jira e entrega à Atena](docs/img/coworking.gif)

| Agente | O que faz |
| --- | --- |
| **Atena** | Avalia a **qualidade dos critérios de aceite**, gera cenários BDD (Gherkin pt-BR) por regras ou com IA e lê o `.feature` revisado pelo QA. Subagentes: **Métis** (critérios) e **Nice** (cenários). |
| **Hermes** | Jira + Zephyr Scale **Server/DC**: lê a story, cria os casos ligados a ela e grava o resultado de cada caso no ciclo. Subagentes: **Pã** (lê a story), **Autólico** (cria os casos) e **Eudoro** (grava os resultados). |
| **Hefesto** | Executa os testes no Jenkins, no GitHub Actions, na máquina ou só lê um JUnit de qualquer pipeline (Karate, Playwright, Cypress, Selenium, Appium, RSpec, pytest, k6) e explica o motivo de cada falha. [Executores](docs/guias/executores.md). |
| **Zeus** | Orquestra o fluxo, casa cada resultado com o caso certo e gera `.feature`, resumo e relatório. |
| **Argos** | Agente fixo, **só leitura**: vigia sozinho **todos os jobs do Jenkins** (os novos entram sozinhos), as pipelines do GitHub Actions e o tempo dos cenários no Zephyr. Avisa quando um build começa e termina, falha, lentidão e cenário instável; enquanto algo roda, olha a cada 15 s. [Guia](docs/guias/argos.md). |
| **Íris** | Camadas e cobertura: **escolhe em quais camadas cada story roda** (API, web, app) pelos sinais da própria story, e junta o resultado por cenário e mostra o que cada camada cobriu e o que faltou. [Guia](docs/guias/iris.md). |
| **Mnemósine** | Memória dos testes: faz a **triagem** de cada falha (nova, recorrente, conhecida, instável), reconhece o **mesmo erro** já visto e o bug ligado a ele, **busca no Jira** bugs abertos parecidos e, se você ligar, **propõe ou abre o bug** da falha nova sem duplicar. [Guia](docs/guias/mnemosine.md). |
| **Jano** | Porteiro dos agentes de fora: cada `registro/<nome>.json` **põe um agente de qualquer linguagem no fluxo** (comando ou URL), num dos cinco pontos e só nas stories que combinam; o Zeus chama e junta o parecer no relatório. [Guia](docs/guias/jano.md). |
| **Héstia** | Guardiã do escritório: com `npm run escritorio` de pé, **pega os pedidos da fila** (`npm run pedir -- <STORY> --tarefas …`), entrega ao Zeus com o ponto de controle de cada etapa e anota como terminou; se cair, retoma sem duplicar. [Guia](docs/guias/escritorio.md). |
| **Eco** | Avisos fora do terminal: repete no **Teams**, num webhook ou por **e-mail** o que precisa de você (escalada, aprovação, bug aberto, incidente resolvido), com o que fazer. [Guia](docs/guias/eco.md). |
| **Talos** | O que mudou entre duas execuções: compara o build com a **linha de base** (ou o anterior), caso a caso, e aponta **regressões** (passava e falha), testes **pulados** ou que **sumiram**, **corrigidos**, **novos** e **mais lentos**. Também entre dois JUnit de qualquer executor. [Guia](docs/guias/talos.md). |
| **Cairós** | O momento certo: olha o **quadro do Jira** e, quando uma story cai em **"Pronto para teste"** ou **"Em teste"** (também Ready for QA, In Test, Testing ou os nomes do seu time), põe na fila do escritório com as tarefas daquela coluna. [Guia](docs/guias/cairos.md). |

**Subagentes** ([ADR 0039](docs/adr/0039-subagentes.md)) são peças leves dentro de um agente titular: cada um faz uma parte do trabalho num arquivo próprio (`src/agentes/<titular>/<nome>.js`), sem `npm run`, skill ou guia, e quem responde pelo resultado é o titular. No log aparecem como `[Hermes › Pã]`; no painel, ficam numa lista própria à direita e sentam em mesas menores junto do titular, no andar das equipes.
| **Têmis** | Supervisora: cronometra as etapas e cobra prazo, tenta de novo só quando é seguro, escala o erro com o que fazer e **revisa os cenários antes de gravar no Zephyr**, com aprovação humana no Jira real. [Guia](docs/guias/temis.md). |

**Sem dependências** (só Node.js 22.9+), **nenhum segredo no código**, **HTTPS obrigatório** fora do localhost e **`DRY_RUN`** para simular antes de escrever em sistemas reais.

## Início rápido (mock, sem tocar em nada real)

```powershell
git clone https://github.com/David-Nascimento/agentes-qa-hub.git
cd agentes-qa-hub
copy infra\env\.env.example infra\env\.env
npm test                      # 341 testes
npm run mock                  # terminal 1: Jira, Zephyr, Jenkins e IA falsos em localhost:8089
npm run zeus -- PROJ-101      # terminal 2: fluxo completo
```

Ou deixe o escritório de pé e só aponte as stories (a fila, o painel e o Argos sobem juntos):

```powershell
npm run escritorio                                    # terminal 2: Héstia, painel em localhost:4848
npm run pedir -- PROJ-101 PROJ-103 --tarefas cenarios  # terminal 3: só os cenários
npm run pedir -- PROJ-102                              # o fluxo inteiro
npm run pedir -- fila
```

Se o escritório cair no meio, o pedido volta para a fila e retoma de onde parou, sem duplicar nada ([guia do escritório](docs/guias/escritorio.md)). Com `npm run escritorio -- --quadro`, o Cairós põe sozinho na fila as stories que caem em "Pronto para teste" ou "Em teste" no Jira ([guia do Cairós](docs/guias/cairos.md)).

Resultado do `npm run zeus -- PROJ-101`: 4 casos criados, **3 ok e 1 falha** (o mock reprova de propósito a "conta bloqueada", para mostrar o caminho da falha). Veja `saida/PROJ-101/` e `http://localhost:8089/__estado`.

Outras demonstrações do mock:

| Story | Mostra |
| --- | --- |
| `PROJ-103` | Os 4 cenários `@smoke` do Karate; com o Jenkins real, 4/4 aprovados |
| `PROJ-104` | Story mal escrita: `npm run atena -- avaliar PROJ-104` dá nota 25/100 |
| `PROJ-105` | Critérios num campo próprio do Jira (`JIRA_CAMPO_CRITERIOS=customfield_10500`) |

## Com o QA Automation Kit: da story ao teste automatizado

O [QA Automation Kit](docs/guias/qa-automation-kit.md) projeta e escreve os testes no padrão do repositório de automação. Os agentes deixam em `saida/<STORY>/` o `story.json` (critérios avaliados pela Atena) e o `casos.json` (a chave de cada caso no Zephyr); o kit lê os dois, projeta os testes e põe a tag `@PROJ-T12` em cada teste automatizado, para o resultado do Jenkins voltar ao caso certo. No Antigravity, a skill `kit-automacao` conduz o fluxo.

![Agentes e kit trocam arquivos em saida/<STORY>/](docs/img/integracao-kit.png)

## API, web e app, com memória das falhas

O Hefesto roda os testes onde eles já rodam, a Íris junta as camadas e a Mnemósine diz o que olhar primeiro:

```powershell
# Playwright no GitHub Actions: dispara o workflow, espera e lê o JUnit do artefato
$env:EXECUTOR="github"; $env:EXECUTOR_GITHUB_REPO="David-Nascimento/playwright-ts-framework"; $env:EXECUTOR_GITHUB_WORKFLOW="e2e.yml"
npm run zeus -- PROJ-101

# JUnit que já existe, de qualquer pipeline (Cypress, RSpec, pytest, k6…)
npm run zeus -- PROJ-101 --junit E:\resultados\junit.xml
```

Com as camadas declaradas (`EXECUTOR_API`, `EXECUTOR_WEB`, `EXECUTOR_APP`), a **Íris** escolhe por story onde ela roda: componente e labels da story, tags `@api`/`@web`/`@app` do `.feature` ou `--camadas`. Uma story de API não dispara o Appium à toa. Depois, a mesma story roda no Karate (Jenkins), no Playwright (GitHub Actions) e no Appium (emulador), e a Íris mostra a cobertura de cada camada e o que as tags `@api`/`@web`/`@app` pediam e não veio. Cada falha sai com a triagem da **Mnemósine**: 🆕 **nova**, 🔁 **recorrente**, 📌 **conhecida** (bug aberto ligado ao caso ou ao mesmo erro numa falha anterior) ou 🎲 **instável**, mais o **possível bug** que ela achou no Jira.

```
[Íris] Cobertura: 4/4 cenário(s) com resultado · api 3 ok/1 falha · web 3 ok/1 falha · app 1 ok/1 falha/1 sem cenário
[Mnemósine] Triagem: PROJ-T3 nova no api (possível PROJ-88)
[Zeus] Pronto: 3 ok, 1 falha (1 nova), 0 sem resultado → saida/PROJ-101
```

| A Mnemósine lembra do erro e aponta o bug | A Íris mostra a cobertura de cada camada |
| --- | --- |
| ![Triagem](docs/img/triagem.png) | ![Cobertura](docs/img/cobertura.png) |

[Executores](docs/guias/executores.md) · [Íris: camadas](docs/guias/iris.md) · [Mnemósine: memória e triagem](docs/guias/mnemosine.md).

## De dentro do projeto de automação: `agentes-qa`

```bash
cd agentes-qa-hub && npm link          # uma vez: instala o binário agentes-qa
cd ../meu-projeto-de-automacao
agentes-qa zeus PROJ-101               # o mesmo que npm run zeus -- PROJ-101
```

Sem `.env` na pasta, vale o `infra/env/.env` do hub. Os arquivos da story (`saida/<STORY>/`) ficam no projeto onde você rodou; `eventos.jsonl` e `agentes.db` ficam sempre na `saida/` do hub, para o painel acompanhar ([ADR 0040](docs/adr/0040-validacao-na-empresa.md)).

## Outros ambientes: sua máquina e a empresa

O mesmo projeto roda no mock, num Jenkins local e no ambiente da empresa sem reescrever o `.env`: um `infra/env/.env.empresa` com só o que muda, usado com `--ambiente empresa`. No Jenkins organizado por componente (`Projetos/auten/main`, `Projetos/gacc-gcli/main`), `JENKINS_JOB=auto` faz cada story rodar o job do seu componente no Jira. E `npm run temis -- conexoes` testa Jira, Zephyr, Jenkins, GitHub e IA e diz a causa de cada falha: token, permissão, certificado interno, proxy, endereço ou página de login. [Guia de ambientes](docs/guias/ambientes.md).

## Têmis: supervisão e revisão antes de gravar

Antes de o Hermes criar casos no Zephyr, a Têmis revisa os cenários (sem "Então", duplicados, casos demais, critérios fracos) e, com Jira real, espera a aprovação de uma pessoa:

```powershell
npm run zeus -- PROJ-101            # para depois da revisão: "Aguardando aprovação"
npm run temis -- aprovar PROJ-101   # você confere saida/PROJ-101/ e aprova
npm run zeus -- PROJ-101            # agora grava
npm run temis -- relatorio          # como foi o dia
```

Ela também cobra o prazo de cada etapa, repete só os pedidos seguros (nunca uma escrita que pode duplicar caso) e, quando o fluxo para, diz a categoria do erro e o que fazer. [Guia da Têmis](docs/guias/temis.md).

| Revisão ok: o Hermes pode gravar | Erro escalado na sala de incidente |
| --- | --- |
| ![A Têmis libera a gravação](docs/img/temis-revisao.png) | ![A Têmis orienta o que fazer com o 401](docs/img/temis-escalada.png) |

## Talos: o que mudou desde a base

```powershell
npm run talos -- comparar                     # último build do JENKINS_JOB contra a linha de base (ou o anterior)
npm run talos -- comparar base.xml atual.xml  # dois JUnit de qualquer executor
npm run talos -- base karate-api-tests 120    # marca a release como linha de base
```

Regressões, testes pulados ou que sumiram, corrigidos, novos e mais lentos, caso a caso, em `saida/talos/`. No fluxo do Zeus, o resumo da story ganha a seção **Regressões · Talos**. [Guia do Talos](docs/guias/talos.md).

![O Talos, no Laboratório, anuncia a regressão entre o build #11 e o #12](docs/img/talos.png)

## Argos: monitoramento contínuo

```powershell
npm run argos              # fica rodando; uma consulta a cada ARGOS_INTERVALO_MIN minutos
npm run argos -- uma       # uma consulta só
```

Para ver em 1 minuto, sem Jenkins nem `.env`: `npm run demo:argos`. Sem configurar nada, ele vigia todos os jobs do Jenkins do `JENKINS_URL`; para restringir, liste em `ARGOS_JENKINS_JOBS`. Configure também `ARGOS_GITHUB_REPOS` e `ARGOS_CICLOS` e, para repositório privado, um `GITHUB_TOKEN` só de leitura. O resultado fica em `saida/argos/resumo.md` e no coworking. Para ligar junto com o Windows, veja o [guia do Argos](docs/guias/argos.md).

![Exemplo de saída do Argos no terminal](docs/img/argos-terminal.png)

| No coworking, o Hermes leva cada alerta do Argos a quem precisa saber | Caixa de monitoramento |
| --- | --- |
| ![O Argos avisa o Hefesto que o build falhou](docs/img/argos-alerta.png) | ![Pipelines e cenários mais lentos](docs/img/argos-monitoramento.png) |

## Coworking dos agentes

```powershell
npm run painel        # http://localhost:4848 — ou ?demo=1 para a demonstração
```

Um coworking em pixel art isométrico, à noite, com piso de madeira, luz quente e uma sala para cada agente (tapete na cor dele, planta, estante e etiqueta de ocupação, como "OFICINA 1/1"), onde cada evento vira uma cena. O **quadro da esteira**, por cima do escritório, mostra as 5 etapas da story com o tempo de cada uma, o status, o gargalo e o resultado. Os agentes trabalham da mesa deles; só o **Hermes, o mensageiro**, anda: busca a story no quiosque do Jira e entrega na mão da Atena, pega os cenários com ela, cadastra no Zephyr, leva a caixa de casos ao Hefesto, busca o relatório do build e entrega o resumo ao Zeus. Os colegas saem da mesa só para o café, quando nada está rodando, e para a sala de incidente, quando a etapa deles falha: lá se reúnem com o Zeus e a Mnemósine, e o Hermes leva o relato. A sala fica em uso até o problema ser resolvido (outra story passar da etapa, o Argos ver o job voltar ou `npm run temis -- resolver`); quem decide é a Têmis, no back, e o painel só mostra. Várias stories podem rodar juntas (`npm run zeus -- PROJ-101 PROJ-102`, com `ZEUS_PARALELO`): cada uma tem seu fluxo no quadro e o Hermes etiqueta as entregas ([guia](docs/guias/varias-stories.md)). Os personagens são chibi em pixel art, com o traço de cada agente e poses (digitar, café, celular, alongar, comemorar, levantar a mão), e o movimento é suave (curvas e aceleração). Cada sala comporta 10 agentes; do 11º em diante eles vão para o andar de cima (Laboratório, depois Terraço). Os titulares com subagentes (Atena e Hermes) ficam no **andar das equipes**, o último, com mesa maior e as mesas menores dos subagentes na frente; o Hermes desce de elevador para fazer as entregas. A lista da esquerda mostra os agentes e a da direita, os subagentes. Placar, atividade e histórico ficam abaixo. É **somente leitura**: só observa os eventos, não fala com Jira nem Jenkins. [Guia do painel](docs/guias/painel.md).

![Coworking completo: escritório, atividade, monitoramento e histórico](docs/img/painel-completo.png)

Recursos para acompanhar o time:

| Recurso | O que faz |
| --- | --- |
| ⏱️ Cronômetro e gargalo | O quadro mostra quanto durou cada etapa e destaca em laranja a mais lenta ("gargalo: build 31%") |
| 🚨 Sala de incidente | Quando uma etapa falha, o agente e o Zeus vão para a mesa de reunião, a luz vermelha pisca e um cartão mostra a etapa e o motivo |
| ▶ Replay | No histórico, "Rever" reapresenta uma story, com pausa, 1x/2x/4x e barra de posição; os eventos ao vivo esperam e entram ao sair |
| 📺 Modo TV | `?tv=1` para o telão do time: placar grande, legenda do que acontece agora e troca de andar sozinha |

![Sala de incidente: Hefesto, Zeus e Mnemósine se reúnem e o Hermes leva o relato depois do erro 401 no Jenkins](docs/img/sala-incidente.gif)

## Na empresa: gerar → revisar → executar

Fluxo recomendado com Jira e Jenkins reais, sem precisar de chave de LLM. Quem melhora os cenários é o QA com o agente da IDE (no Antigravity, a skill `story-revisada` conduz tudo):

![Avaliar, gerar, revisar, simular, executar e acompanhar](docs/img/fluxo-revisado.png)

```powershell
npm run hermes -- story PROJ-101        # 1. valida o acesso (só lê)
npm run atena -- avaliar PROJ-101       # 2. nota dos critérios + sugestões para o refinamento
npm run atena -- PROJ-101               # 3. rascunho em saida/PROJ-101/PROJ-101.feature
#                                          4. QA + IDE revisam o .feature
npm run zeus -- PROJ-101 --feature saida/PROJ-101/PROJ-101.feature   # 5. DRY_RUN=true, depois de verdade
```

O `.feature` revisado é a fonte da verdade: o Zeus executa o que está nele, cria só os casos que ainda não existem e grava as chaves no próprio arquivo. Rodar de novo não duplica nada.

Guias passo a passo: [Jira e Zephyr](docs/guias/jira-zephyr.md) (PAT, primeira escrita, rede corporativa) · [Jenkins](docs/guias/jenkins.md) (token, job, JUnit) · [Esteira no Jenkins](docs/guias/esteira-jenkins.md) (Jenkinsfile, aprovação, UNSTABLE) · [Docker](docs/guias/docker.md) (compose, painel, volume) · [Atena](docs/guias/atena.md) (critérios, IA, revisão) · [IA](docs/guias/ia.md) (Claude, Gemini, OpenAI, Azure, DeepSeek, Mistral, Groq, xAI, OpenRouter, Ollama, LM Studio).

## No Antigravity

Abra a pasta do projeto como workspace. O Antigravity carrega `AGENTS.md`, as skills e as rules:

| Skill / rule | Para quê | Exemplo de pedido |
| --- | --- | --- |
| `story-revisada` | Gerar → revisar com o QA → executar | "Prepare e rode os testes da PROJ-101" |
| `atena-cenarios` | Avaliar a story e gerar cenários | "A PROJ-101 está pronta para testar?" |
| `hermes-jira` | Ler story, achar campos, gravar resultado | "Em que campo ficam os critérios da PROJ-101?" |
| `hefesto-jenkins` | Rodar job e explicar falhas | "Por que o karate-api-tests falhou?" |
| `argos-monitor` | Situação das pipelines e cenários lentos ou instáveis | "Como estão as pipelines?" |
| `kit-automacao` | Da story ao teste automatizado com o QA Automation Kit | "Automatize a PROJ-101 com o kit" |
| `zeus-fluxo` | Fluxo completo gerando os cenários | "Teste a PROJ-103 de ponta a ponta" |
| rule `cenarios-gherkin` | Padrão dos `.feature` | Ao editar `*.feature` |
| rule `jira-jenkins-reais` | Cuidados fora do mock | Ao usar Jira ou Jenkins reais |

As skills chamam os comandos `npm run …`: o Antigravity raciocina e conversa, e as integrações ficam no código testado. O modelo da IDE também é IA na nuvem: confira a política da empresa antes de usá-lo com dados reais do Jira.

## Na esteira

- **Jenkinsfile** (`infra/jenkins/Jenkinsfile`)**:** uma ou mais stories por build, com tarefas, executor (Jenkins, GitHub Actions ou JUnit), os 12 provedores de IA, `JIRA_AUTH` e avisos no Teams. Testa as conexões antes de tudo e **aprova os cenários da Têmis no próprio Jenkins**: marque `APROVAR_CENARIOS` ao clicar em Build e a esteira roda direto até o fim (quem disparou fica registrado como aprovador). Teste reprovado deixa o build amarelo (UNSTABLE); esteira quebrada, vermelho. Começa com `DRY_RUN` ligado e pega os segredos só das credenciais do Jenkins. [Guia da esteira](docs/guias/esteira-jenkins.md).
- **Docker** (`infra/docker/`)**:** `npm run docker:up` deixa o escritório de pé, com o painel em `http://localhost:4848` (só nesta máquina), a memória num volume e verificação de saúde; `npm run docker:demo` mostra tudo com o mock. Comandos avulsos: `docker run --rm --init --env-file infra/env/.env -v "$(pwd)/saida:/app/saida" agentes-qa-hub zeus PROJ-101`. A imagem roda sem root e nunca leva o `.env`. [Guia do Docker](docs/guias/docker.md) · [validar passo a passo](docs/guias/validar-docker.md).
- **CI:** em todo push e PR, testes em Linux e Windows (Node 22 e 24), varredura de segredos, Gitleaks, build da imagem e a demonstração do compose rodando uma story de ponta a ponta.
- **Processos filhos sem tokens:** o comando de um agente de fora (Jano) e a suíte local (Hefesto) rodam com o ambiente mínimo do sistema; os tokens do Jira, Jenkins, GitHub e IA nunca chegam até eles ([ADR 0036](docs/adr/0036-ambiente-minimo-e-tetos.md)).

## Documentação

```
agentes-qa-hub/
├── src/            cli, painel → agentes → integracoes, dados → core (docs/arquitetura.md)
├── mock/           Jira, Zephyr, Jenkins e IA falsos + dados/stories.json
├── registro/       agentes de fora no fluxo (Jano) · exemplos/
├── test/           unit · integracao · projeto
├── src/painel/     servidor.js (back, somente leitura) · web/ (front: HTML, CSS e scripts por assunto)
├── src/dados/      banco do escritório (SQLite do Node): fila, pontos de controle, eventos
├── docs/           arquitetura · configuração · operação · segurança · guias/ · adr/
├── .agents/        skills e rules do Antigravity
├── infra/          ambiente e infraestrutura (ADR 0038)
│   ├── env/        .env.example (o mínimo) · .env.completo.example (por agente) · o seu .env e os perfis .env.<nome>
│   ├── docker/     Dockerfile · Dockerfile.dockerignore · docker-compose.yml (npm run docker:*)
│   └── jenkins/    Jenkinsfile da esteira
└── .github/        CI e templates (o GitHub exige esta pasta)
```

| Documento | Para quê |
| --- | --- |
| [Arquitetura](docs/arquitetura.md) | Camadas, fluxos e como o resultado volta para o caso certo |
| [Configuração](docs/configuracao.md) | Todas as variáveis do `.env` e perfis prontos |
| [Operação](docs/operacao.md) | Comandos, saídas e solução de problemas |
| [Segurança](docs/seguranca.md) | Segredos, HTTPS, `DRY_RUN` e privacidade com IA |
| [Guias](docs/guias/) | Jira e Zephyr, Jenkins, esteira no Jenkins, Docker, executores, ambientes, várias stories, escritório (Héstia), Jano (agentes de fora), IA, Íris, Mnemósine, Atena, Têmis, painel, Argos, QA Automation Kit |
| [Decisões (ADR)](docs/adr/) | Por que o projeto é como é (41 decisões) |
| [Roadmap](docs/roadmap.md) | Validação no ambiente real, próximas funcionalidades, agentes novos e escala |
| [CHANGELOG](CHANGELOG.md) | O que mudou em cada versão |

## Status

| Integração | Situação |
| --- | --- |
| Atena: critérios, regras, IA e `.feature` revisado | ✅ testado (341 testes no projeto) |
| Painel dos agentes (coworking com andares) | ✅ ao vivo e modo demonstração |
| Argos: Jenkins, GitHub Actions e Zephyr | ✅ no mock · ⏳ validar com o Jenkins, o GitHub e o Zephyr reais |
| Hefesto ↔ Jenkins real | ✅ validado (job `karate-api-tests`, 4/4 aprovados) |
| Hermes ↔ Jira/Zephyr | ✅ no mock · ⏳ validação no Jira corporativo |
| Integração com o QA Automation Kit | ✅ `story.json` e `casos.json` · ⏳ primeiro uso num repositório real |
| Têmis: prazos, nova tentativa segura, portão e aprovação | ✅ no mock · ⏳ primeira aprovação no Jira corporativo |
| Executores: GitHub Actions, comando local e JUnit (Playwright, Cypress, RSpec, Karate, pytest, k6) | ✅ no mock · ⏳ primeiro workflow real |
| Íris: API + web + app na mesma story, cobertura por camada (Appium e Selenium no formato JUnit) | ✅ no mock · ⏳ primeiro app real |
| Mnemósine: triagem, memória de erros e busca de bug no Jira | ✅ no mock · ⏳ Jira corporativo |
| Jano: agentes de fora no fluxo (comando ou URL) | ✅ no mock, com o Ares de exemplo · ⏳ primeiro agente de outra equipe |
| Várias stories ao mesmo tempo e incidente até a resolução | ✅ no mock |
| Cairós: colunas de teste do Jira (pt e en) entram sozinhas na fila | ✅ no mock e pelo escritório · ⏳ primeiro quadro real |
| Esquema do Cenário, bug de falha nova (Mnemósine) e avisos no Teams/e-mail (Eco) | ✅ no mock e com servidores locais · ⏳ primeiro webhook e primeiro bug reais |
| Escritório: fila, retomada por etapa e banco (Héstia, degrau 1) | ✅ no mock e pelo terminal · ⏳ primeira fila com o Jenkins real |
| Pacote do Antigravity | ✅ 14 skills e 2 rules |
| Uso contínuo (escritório de pé por dias) | ✅ sem caso nem build duplicado, laços que não morrem numa falha, limites de crescimento, gravação segura da memória e reabertura logo depois de uma queda ([ADR 0033](docs/adr/0033-estabilidade-para-uso-continuo.md)) |

## Próximos passos

O [roadmap](docs/roadmap.md) tem a lista completa, com a situação de cada item. Em resumo:

1. **Validação no ambiente real:** conexões, uma story real em `DRY_RUN`, o primeiro caso, o primeiro bug (`MNEMOSINE_BUGS=propor`), o aviso no Teams e o quadro do time.
2. **Próximas funcionalidades:** Playwright pelo GitHub Actions, retomada do build no GitHub, contrato `versao: 2` do Jano.
3. **Agentes novos:** Crivo (quality gate), Trace (causa nos logs), Probe (contrato de API), Pulse (k6) e Lume (relatórios).
4. **Degrau 2:** várias equipes, SSO, aprovação na tela, cofre de credenciais e Postgres.

## Contribuição e licença

Veja [CONTRIBUTING.md](CONTRIBUTING.md) e [SECURITY.md](SECURITY.md).

Código publicado **apenas para consulta**, sob [licença proprietária](LICENSE): uso, cópia ou adaptação dependem de autorização do autor.
