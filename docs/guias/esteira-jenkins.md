# Guia da esteira no Jenkins (Jenkinsfile)

O `Jenkinsfile` do projeto põe os agentes numa pipeline: uma ou mais stories entram, os cenários passam pela Têmis, os casos vão para o Zephyr, a suíte roda e o resultado volta. Quem aprova os cenários clica no próprio Jenkins. Decisão: [ADR 0034](../adr/0034-esteira-jenkins-e-container.md).

> Este guia é sobre a pipeline **dos agentes**. Para ligar os agentes ao Jenkins que **roda a sua suíte** (token, job, JUnit), veja o [guia do Jenkins](jenkins.md).

## 1. Credenciais

Em **Manage Jenkins > Credentials**, crie as que você vai usar. Os IDs abaixo são o padrão do Jenkinsfile; os dois primeiros podem ser trocados pelos parâmetros `JIRA_CRED` e `JENKINS_CRED`.

| ID | Tipo | Quando |
| --- | --- | --- |
| `agentes-jira-token` | Secret text | Sempre: PAT do Jira (bearer) ou API token (basic, com `JIRA_USER`) |
| `agentes-jenkins` | Username with password | Com `EXECUTOR=jenkins`: usuário e API token do Jenkins que roda a suíte |
| `agentes-ia-key` | Secret text | Só com `IA_PROVIDER` de nuvem (ollama, lmstudio e `IA_URL` local não pedem) |
| `agentes-github-token` | Secret text | Só com `EXECUTOR=github` |
| `agentes-teams-webhook` | Secret text | Só com `AVISAR_TEAMS` marcado |

Nenhum segredo vira parâmetro: todos entram por `withCredentials`, só durante a etapa do fluxo, e o Jenkins esconde os valores do log.

## 2. Criar o job

1. **New Item > Pipeline**, com **Pipeline script from SCM** apontando para o repositório do projeto e `Jenkinsfile` como caminho.
2. O agente precisa de Docker (a esteira roda em `node:22`). Sem Docker, ou com agente Windows, troque o bloco `agent` por `agent { label 'linux' }` num agente com Node 22.13+.
3. Rode uma vez sem parâmetros: o Jenkins aprende a lista de parâmetros e roda só os testes do projeto.

## 3. Parâmetros

| Grupo | Parâmetros |
| --- | --- |
| O que rodar | `STORIES` (uma ou mais, separadas por espaço ou vírgula), `TAREFAS` (`tudo`, `cenarios`, `casos`, `executar`), `FEATURE` (só com uma story), `DRY_RUN` (começa ligado), `TESTES_DO_PROJETO` |
| Jira e Zephyr | `JIRA_URL`, `JIRA_AUTH` (`bearer` ou `basic`), `JIRA_USER`, `JIRA_PROJECT`, `JIRA_CAMPO_CRITERIOS`, `ZEPHYR_CYCLE` |
| Onde os testes rodam | `EXECUTOR` (`jenkins`, `github`, `junit`), `JENKINS_API_URL`, `JENKINS_JOB`, `JENKINS_PARAMS`, `EXECUTOR_GITHUB_REPO`, `EXECUTOR_GITHUB_WORKFLOW`, `EXECUTOR_GITHUB_REF`, `EXECUTOR_JUNIT` |
| IA da Atena | `IA_PROVIDER` (vazio ou um dos 12 provedores do [guia de IA](ia.md)), `IA_MODELO`, `IA_URL` |
| Depois da execução | `MNEMOSINE_BUGS` (`off`, `propor`, `abrir`), `AVISAR_TEAMS`, `APROVADORES`, `HORAS_PARA_APROVAR` |

Confira a política da empresa antes de ligar a IA com dados do Jira. Mesmo ligada, nada sai sem passar por `mascararDados`.

## 4. O que a esteira faz

1. **Ambiente**: versão do Node e conferência dos parâmetros.
2. **Testes do projeto** (opcional): `npm test` e `npm run check`.
3. **Fluxo das stories**:
   - `temis conexoes` primeiro. Token vencido, certificado, proxy ou SSO aparecem aqui, antes de qualquer leitura ou escrita, e o build para com a causa de cada conexão.
   - `zeus <STORIES> --tarefas <TAREFAS>`. Cada story grava `saida/<STORY>/situacao.json`.
   - `scripts/situacao-esteira.mjs` lê as situações e diz como o build termina.
4. **Aprovação da Têmis**: com Jira fora da máquina local, a Têmis pede uma pessoa antes de gravar no Zephyr. A esteira arquiva o `revisao-temis.md` e para no botão **Aprovar e gravar**. Quem clica fica registrado no `aprovacao-temis.json` (`TEMIS_APROVADO_POR` = usuário do Jenkins), e o Zeus roda de novo só para as stories aprovadas. Ninguém aprova pela pessoa: sem clique no prazo, o build é abortado.
5. **Artefatos**: toda a `saida/` (relatórios, `.feature`, revisão, situação), menos o banco.

## 5. Como o build termina

| Resultado | Quando |
| --- | --- |
| SUCCESS | Todas as stories ok, ou paradas na tarefa pedida |
| UNSTABLE | A esteira funcionou e algum teste reprovou, ou a Têmis bloqueou cenários por regra |
| FAILURE | A esteira não terminou: conexão, configuração, story inexistente, sistema fora |
| ABORTED | Ninguém aprovou a tempo, ou alguém clicou em Abortar |

A descrição do build traz uma linha por story (`✓ PROJ-101: 4 ok · 0 falha`).

O `situacao.json` também serve para outras ferramentas: `situacao` é `ok`, `parcial`, `falhas`, `aguardando_aprovacao`, `bloqueada` ou `erro`, com `totais`, `etapa` e uma `linha` pronta para mostrar.

## 6. Primeira rodada

1. `STORIES=PROJ-101`, `TAREFAS=cenarios`, `DRY_RUN` ligado: confira o `.feature` nos artefatos.
2. Revise o `.feature`, suba no repositório e rode com `FEATURE=features/PROJ-101.feature` e `TAREFAS=casos`.
3. Desligue o `DRY_RUN` só depois de conferir uma rodada.

**IA e aprovação:** com a IA ligada, a segunda rodada (depois do clique) gera os cenários de novo e eles podem mudar. Nesse caso, a Têmis pede outra aprovação e o build termina UNSTABLE. Com IA, prefira o caminho dos passos 1 e 2: o `.feature` revisado não muda entre as rodadas.

## Problemas comuns

| Sintoma | O que fazer |
| --- | --- |
| `Conexões com problema` | O log mostra a causa e a ação de cada sistema. `localhost` dentro do container é a própria máquina do Jenkins por causa de `--network host` |
| `Could not find credentials entry with ID` | Crie a credencial com o ID da tabela ou troque `JIRA_CRED`/`JENKINS_CRED` |
| O botão de aprovação não aparece para você | Seu usuário não está em `APROVADORES` |
| `FEATURE vale para uma story só` | Rode a story do `.feature` sozinha |
