# Guia da esteira no Jenkins (Jenkinsfile)

O `Jenkinsfile` do projeto (`infra/jenkins/Jenkinsfile`) põe os agentes numa pipeline: uma ou mais stories entram, os cenários passam pela Têmis, os casos vão para o Zephyr, a suíte roda e o resultado volta. Quem aprova os cenários clica no próprio Jenkins. Decisão: [ADR 0034](../adr/0034-esteira-jenkins-e-container.md).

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

1. **New Item > Pipeline**, com **Pipeline script from SCM** apontando para o repositório do projeto e **Script Path** `infra/jenkins/Jenkinsfile` (ADR 0038).
2. O agente precisa de Docker (a esteira roda em `node:22`). Sem Docker, ou com agente Windows, troque o bloco `agent` por `agent { label 'linux' }` num agente com Node 22.9+.
3. Rode uma vez sem parâmetros: o Jenkins aprende a lista de parâmetros e roda só os testes do projeto.

## 3. Parâmetros

| Grupo | Parâmetros |
| --- | --- |
| O que rodar | `STORIES` (uma ou mais, separadas por espaço ou vírgula), `TAREFAS` (`tudo`, `cenarios`, `casos`, `executar`), `FEATURE` (só com uma story), `DRY_RUN` (começa ligado), `TESTES_DO_PROJETO` |
| Jira e Zephyr | `JIRA_URL`, `JIRA_AUTH` (`bearer` ou `basic`), `JIRA_USER`, `JIRA_PROJECT`, `JIRA_CAMPO_CRITERIOS`, `ZEPHYR_CYCLE` |
| Onde os testes rodam | `EXECUTOR` (`jenkins`, `github`, `junit`), `JENKINS_API_URL`, `JENKINS_JOB`, `JENKINS_PARAMS`, `EXECUTOR_GITHUB_REPO`, `EXECUTOR_GITHUB_WORKFLOW`, `EXECUTOR_GITHUB_REF`, `EXECUTOR_JUNIT` |
| IA da Atena | `IA_PROVIDER` (vazio ou um dos 12 provedores do [guia de IA](ia.md)), `IA_MODELO`, `IA_URL` |
| Depois da execução | `MNEMOSINE_BUGS` (`off`, `propor`, `abrir`), `AVISAR_TEAMS`, `APROVAR_CENARIOS`, `APROVADORES`, `HORAS_PARA_APROVAR` |

Confira a política da empresa antes de ligar a IA com dados do Jira. Mesmo ligada, nada sai sem passar por `mascararDados`.

## 4. O que a esteira faz

1. **Ambiente**: versão do Node e conferência dos parâmetros.
2. **Testes do projeto** (opcional): `npm test` e `npm run check`.
3. **Fluxo das stories**:
   - `temis conexoes` primeiro. Token vencido, certificado, proxy ou SSO aparecem aqui, antes de qualquer leitura ou escrita, e o build para com a causa de cada conexão.
   - `zeus <STORIES> --tarefas <TAREFAS>`. Cada story grava `saida/<STORY>/situacao.json`.
   - `scripts/situacao-esteira.mjs` lê as situações e diz como o build termina.
4. **Aprovação da Têmis**: com Jira fora da máquina local, a Têmis pede uma pessoa antes de gravar no Zephyr. Há dois jeitos:
   - **Rodar direto (`APROVAR_CENARIOS` marcado):** você aprova ao clicar em **Build**. A esteira não para: aprova com o seu usuário e segue até o resultado no Zephyr. Veja a seção 5.
   - **Parar no botão (padrão):** a esteira arquiva o `revisao-temis.md` e para em **Aprovar e gravar**. Sem clique no prazo, o build é abortado.

   Nos dois casos, o nome de quem aprovou vai para o `aprovacao-temis.json` (`TEMIS_APROVADO_POR`), e o Zeus roda de novo só para as stories aprovadas. Story com bloqueio da Têmis (cenário repetido, sem passos, critério vago no rigor `bloquear`) nunca é aprovada: fica parada e o build termina amarelo.
5. **Artefatos**: toda a `saida/` (relatórios, `.feature`, revisão, situação), menos o banco.

## 5. Rodar direto com `APROVAR_CENARIOS`

Marque **APROVAR_CENARIOS** em **Build with Parameters** e clique em **Build**: a esteira vai da story ao resultado sem parar.

- **Quem aprova é quem clicou.** O usuário do Jenkins que disparou o build fica no `aprovacao-temis.json` (`maria.silva (APROVAR_CENARIOS no build #42)`) e na descrição do build.
- **Só vale para uma pessoa.** Build disparado por agendamento, webhook ou outro job não aprova: a esteira volta a pedir o clique.
- **`APROVADORES` continua valendo.** Preenchido, só os usuários da lista aprovam no disparo; os outros caem no botão.
- **A Têmis continua revisando.** O check aprova o que passou nas regras; o que tem bloqueio fica parado.
- **Com IA,** a rodada depois da aprovação usa os mesmos cenários que a Têmis revisou (não gera de novo), então a aprovação não se perde.

Quando marcar: com o `.feature` revisado (`FEATURE`), ou quando o time confia nos cenários gerados para aquele tipo de story. Marcando sem ter visto os cenários, você aprova o que a Têmis liberou nas regras; o `revisao-temis.md` fica nos artefatos para conferir depois.

## 6. Como o build termina

| Resultado | Quando |
| --- | --- |
| SUCCESS | Todas as stories ok, ou paradas na tarefa pedida |
| UNSTABLE | A esteira funcionou e algum teste reprovou, ou a Têmis bloqueou cenários por regra |
| FAILURE | A esteira não terminou: conexão, configuração, story inexistente, sistema fora |
| ABORTED | Ninguém aprovou a tempo, ou alguém clicou em Abortar |

A descrição do build traz uma linha por story (`✓ PROJ-101: 4 ok · 0 falha`).

O `situacao.json` também serve para outras ferramentas: `situacao` é `ok`, `parcial`, `falhas`, `aguardando_aprovacao`, `bloqueada` ou `erro`, com `totais`, `etapa` e uma `linha` pronta para mostrar. `falhas` também vale para o build que não terminou SUCCESS e para o cenário esperado que não voltou no relatório (`cenariosSemResultado`, [ADR 0041](../adr/0041-evidencia-de-cada-cenario.md)) para o teste aprovado em tempo zero (`cenariosSuspeitos`, [ADR 0042](../adr/0042-tempo-zero-suspeito.md)) e para o JUnit de outra execução (`relatorioVelho`, [ADR 0043](../adr/0043-relatorio-velho.md)): sem evidência, a story não é aprovada.

## 7. Primeira rodada

1. `STORIES=PROJ-101`, `TAREFAS=cenarios`, `DRY_RUN` ligado: confira o `.feature` nos artefatos.
2. Revise o `.feature`, suba no repositório e rode com `FEATURE=features/PROJ-101.feature` e `TAREFAS=casos`.
3. Desligue o `DRY_RUN` só depois de conferir uma rodada.
4. Com a esteira conferida, o dia a dia vira: `STORIES`, `TAREFAS=tudo`, `APROVAR_CENARIOS` marcado, **Build**.

## Problemas comuns

| Sintoma | O que fazer |
| --- | --- |
| `Conexões com problema` | O log mostra a causa e a ação de cada sistema. `localhost` dentro do container é a própria máquina do Jenkins por causa de `--network host` |
| `Could not find credentials entry with ID` | Crie a credencial com o ID da tabela ou troque `JIRA_CRED`/`JENKINS_CRED` |
| O botão de aprovação não aparece para você | Seu usuário não está em `APROVADORES` |
| `FEATURE vale para uma story só` | Rode a story do `.feature` sozinha |
