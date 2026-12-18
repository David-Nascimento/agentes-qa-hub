# Configuração

Toda configuração vem do arquivo `infra/env/.env` (ADR 0038). Para começar, copie o mínimo:

```powershell
copy infra\env\.env.example infra\env\.env
```

O `.env.example` tem só o que o fluxo precisa (Jira, Zephyr, Jenkins e `DRY_RUN`, cerca de 12 variáveis). Os ajustes de cada agente estão em `infra/env/.env.completo.example`, em blocos comentados com o padrão de cada um: copie para o seu `.env` só o bloco do agente que for usar. O `.env` nunca vai para o Git. Um `.env` antigo na raiz ainda vale, com aviso para mover.

Para outro ambiente (ex.: a empresa), crie `infra/env/.env.<nome>` só com o que muda e rode com `--ambiente <nome>` ou `AMBIENTE=<nome>`. Os `.env.*` também ficam fora do Git. Veja [Outros ambientes](guias/ambientes.md).

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `AMBIENTE` | vazio | Perfil aplicado por cima do `.env` (`.env.<AMBIENTE>`); o `--ambiente` vence |

## Jira e Zephyr Scale

| Variável | Obrigatória | Padrão | Descrição |
| --- | --- | --- | --- |
| `JIRA_URL` | sim | `http://localhost:8089` | URL do Jira. Fora de `localhost`, precisa ser `https://` |
| `JIRA_AUTH` | não | `bearer` | `bearer` (PAT do Data Center) ou `basic` (usuário + token) |
| `JIRA_USER` | com `basic` | — | Usuário do Jira |
| `JIRA_TOKEN` | sim | — | PAT ou token de API |
| `JIRA_PROJECT` | sim | `PROJ` | Chave do projeto onde os casos são criados |
| `JIRA_CAMPO_CRITERIOS` | não | vazio | Id do campo próprio com os critérios de aceite (ex.: `customfield_10500`). Vazio = seção "Critérios de aceite" da descrição. Descubra com `npm run hermes -- campos <STORY>` |
| `ZEPHYR_CYCLE` | para gravar | — | Ciclo (testrun) que recebe os resultados. `auto`: o job cria o ciclo e imprime `[TEST_CYCLE] [CHAVE]` no console; o Hefesto lê a chave do log ([ADR 0040](adr/0040-validacao-na-empresa.md)) |
| `ZEPHYR_VINCULAR_CICLO` | não | `true` | Com todos os builds SUCCESS, liga o ciclo à story (`PUT` do testrun com `projectKey`, `name` e `issueKey`) |
| `ZEPHYR_CUSTOM_FIELDS` | não | — | Campos próprios obrigatórios do caso, com `;` ou `,`. `true`/`false` viram sim/não. Ex.: `Automatizado=true;Plataforma=Web` |
| `ZEPHYR_API_PATH` | não | `/rest/atm/1.0` | Caminho da API ATM do Zephyr Scale Server/DC |
| `ZEPHYR_URL` | não | o `JIRA_URL` | Zephyr em outro endereço que o Jira (ex.: Jira Cloud de testes + Zephyr do mock). Com ele, as credenciais são `ZEPHYR_AUTH` (padrão `bearer`), `ZEPHYR_USER` e `ZEPHYR_TOKEN`; sem ele, valem as do Jira. HTTPS fora da máquina local |
| `HERMES_CONFERIR` | `true` | Antes de criar cada caso, o Hermes procura no Zephyr um igual da mesma story e reaproveita: a story que volta para "Em teste" não duplica casos. `false` cria sem procurar ([ADR 0033](adr/0033-estabilidade-para-uso-continuo.md)) |

## Jenkins

| Variável | Obrigatória | Padrão | Descrição |
| --- | --- | --- | --- |
| `JENKINS_URL` | sim | `http://localhost:8089` | URL do Jenkins |
| `JENKINS_USER` | sim | — | Usuário |
| `JENKINS_TOKEN` | sim | — | API token (recomendado) ou senha. Com senha, o crumb CSRF é obtido sozinho |
| `JENKINS_JOB` | sim | — | Job fixo (`pasta/job`), modelo com `{componente}` (`Projetos/{componente}/main`) ou `auto` (pasta com o nome do componente da story). Descubra os caminhos com `npm run hefesto -- jobs` ([guia](guias/ambientes.md#2-job-pelo-componente-da-story)) |
| `JENKINS_BRANCH` | não | `main,master,develop` | Branch preferida quando o componente é multibranch |
| `JENKINS_JOBS_COMPONENTES` | não | — | Exceções `componente=caminho/do/job`, separadas por `;` |
| `JENKINS_PARAMS` | não | — | Parâmetros padrão do job, separados por `;`. Ex.: `AMBIENTE=des;TAGS=@smoke` |
| `EVIDENCIA_TEMPO_MINIMO_MS` | não | `5` | Teste aprovado em menos que isso (ms) não conta como evidência: rápido demais para chegar ao serviço. `0` desliga ([ADR 0042](adr/0042-tempo-zero-suspeito.md)) |
| `EVIDENCIA_IDADE_MAXIMA_H` | não | `24` | Com `EXECUTOR=junit`, o JUnit mais velho que isso (horas) é de outra execução e não aprova. `0` desliga. No `EXECUTOR=local`, vale o início do comando ([ADR 0043](adr/0043-relatorio-velho.md)) |
| `JENKINS_PERGUNTAR` | não | — | Parâmetros sim/não que o `npm run zeus` pergunta no terminal antes de disparar. Ex.: `SalvarEvidencias` |
| `PERGUNTAR` | não | `true` | Pergunta no terminal antes de criar casos de verdade. Na esteira (`CI`, `BUILD_NUMBER`) ou sem terminal não pergunta |
| `BUILD_TIMEOUT_S` | não | `900` | Tempo máximo esperando fila e build |
| `POLL_MS` | não | `2000` | Intervalo entre consultas ao Jenkins |

## Atena

| Variável | Obrigatória | Padrão | Descrição |
| --- | --- | --- | --- |
| `ATENA_BLOQUEAR_VAGOS` | não | `false` | `true` faz o Zeus parar antes de criar casos se houver critério vago |
| `IA_PROVIDER` | não | vazio | `anthropic`, `gemini`, `openai`, `azure`, `deepseek`, `mistral`, `groq`, `xai`, `openrouter`, `ollama`, `lmstudio` ou `compativel` ([guia](guias/ia.md)). Vazio = cenários por regras, nada sai da máquina |
| `IA_API_KEY` | com IA na nuvem | — | Chave do provedor (Ollama e LM Studio não usam) |
| `IA_MODELO` | Azure, Groq, xAI, locais e compatível | padrão de cada provedor ([guia](guias/ia.md)) | Modelo (no Azure, o nome da implantação) |
| `IA_MAX_CENARIOS` | não | `12` | Limite de cenários pedidos à IA |
| `IA_URL` | Azure e compatível | URL oficial | Base da API. Mock: `http://localhost:8089` (formato OpenAI: `http://localhost:8089/v1`) |

## Geral

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `DRY_RUN` | `false` | `true` lê e simula: não cria casos, não dispara build, não grava resultado |
| `BANCO_ARQUIVO` | `saida/agentes.db` | Banco do escritório: fila, pontos de controle e eventos ([guia](guias/escritorio.md)). `BANCO=off` desliga |
| `ESCRITORIO_ARGOS` | `true` | `false`: o `npm run escritorio` não liga o Argos junto |
| `ESCRITORIO_DIAS_EVENTOS` | `30` | Por quantos dias os eventos ficam no banco |
| `REGISTRO_PASTA` | `registro` | Pasta dos agentes registrados no Jano (cada `<nome>.json` entra no fluxo; [guia](guias/jano.md)) |
| `ZEUS_PARALELO` | `1` | Em `npm run zeus -- A B C`, quantas stories rodam ao mesmo tempo (até 8). `1` = uma depois da outra ([guia](guias/varias-stories.md)) |

## Executor (onde o Hefesto roda os testes)

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `EXECUTOR` | `jenkins` | `jenkins`, `github`, `local` ou `junit` ([guia](guias/executores.md)) |
| `EXECUTOR_GITHUB_REPO` | — | `dono/repositorio` com o workflow de testes |
| `EXECUTOR_GITHUB_WORKFLOW` | — | Arquivo do workflow (`e2e.yml`); precisa de `on: workflow_dispatch` |
| `EXECUTOR_GITHUB_REF` | `main` | Branch em que o workflow roda |
| `EXECUTOR_GITHUB_ARTEFATO` | o que tiver junit/test/result/report no nome | Artefato com o JUnit |
| `EXECUTOR_LOCAL_COMANDO` | — | Comando que roda os testes (ex.: `npx playwright test --reporter=junit`) |
| `EXECUTOR_LOCAL_PASTA` | `.` | Pasta onde o comando roda |
| `EXECUTOR_JUNIT` | — | Arquivo, pasta ou `pasta/*.xml` com o JUnit (local e junit) |

Com `EXECUTOR=github`, o `GITHUB_TOKEN` precisa de **Actions: Read and write** no repositório dos testes.

## Camadas (Íris)

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `CAMADAS` | as declaradas em `EXECUTOR_<CAMADA>` | Ordem das camadas, ex.: `api,web,app` ([guia](guias/iris.md)). Opcional: declarar o executor já cria a camada |
| `EXECUTOR_<CAMADA>` | `jenkins` | Executor da camada: `jenkins`, `github`, `local` ou `junit` |
| `EXECUTOR_<CAMADA>_JENKINS_JOB` | `JENKINS_JOB` | Job da camada |
| `EXECUTOR_<CAMADA>_GITHUB_REPO`, `_GITHUB_WORKFLOW`, `_GITHUB_REF`, `_GITHUB_ARTEFATO` | — | Workflow da camada |
| `EXECUTOR_<CAMADA>_LOCAL_COMANDO`, `_LOCAL_PASTA`, `_JUNIT` | — | Comando e JUnit da camada |
| `EXECUTOR_<CAMADA>_QUANDO` | o nome da camada em qualquer sinal | Regras para a Íris escolher a camada: `componente:…`, `label:…`, `campo:…`, `tag:@…` |
| `IRIS_CAMPO` | vazio | Id de um campo próprio do Jira que diz a camada |
| `IRIS_SEM_SINAL` | `todas` | Story sem sinal: `todas` roda todas; `nenhuma` para antes de executar |
| `IRIS_PARALELO` | `false` | `true` dispara as camadas escolhidas juntas |

## Mnemósine (memória e triagem)

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `MNEMOSINE_BUSCA_JIRA` | `true` | Procura no Jira bugs abertos parecidos com cada erro sem bug |
| `MNEMOSINE_MAX_BUSCAS` | `3` | Buscas JQL por execução |
| `MNEMOSINE_SEMELHANCA` | `0.6` | A partir de quanto (0,3 a 1) um erro guardado conta como parecido |
| `MNEMOSINE_BUGS` | `off` | `propor` (rascunho) ou `abrir` (cria no Jira) o bug de falha nova ([guia](guias/mnemosine.md#bug-para-falha-nova-opcional)) |
| `MNEMOSINE_BUG_TIPO` | `Bug` | Tipo da issue |
| `MNEMOSINE_BUG_LIGACAO` | `Relates` | Tipo de ligação do bug com a story |
| `MNEMOSINE_MAX_BUGS` | `3` | Bugs por execução |
| `TALOS_NO_FLUXO` | `true` | Talos: o Zeus compara o build da story com a linha de base ([guia](guias/talos.md)); `TALOS_FATOR_LENTO` (2) e `TALOS_MINIMO_S` (1) |
| `QUADRO_VIGIAR` | `false` | Cairós: o escritório olha o quadro do Jira ([guia](guias/cairos.md)) |
| `QUADRO_COLUNAS_PRONTO` · `QUADRO_COLUNAS_EM_TESTE` | — | Nomes do time para as colunas de teste (vencem os sinônimos pt/en) |
| `QUADRO_TAREFAS_PRONTO` · `QUADRO_TAREFAS_EM_TESTE` | `cenarios` · `tudo` | Tarefas de cada coluna |
| `QUADRO_TIPOS` · `QUADRO_JQL` | story · — | Tipos que contam como story; filtro a mais |
| `QUADRO_INTERVALO_S` · `QUADRO_PRIMEIRA` | `60` · `registrar` | De quanto em quanto olha; o que fazer com o que já estava nas colunas |
| `AVISOS_CANAIS` | vazio | Eco: `teams`, `webhook`, `email` ([guia](guias/eco.md)) |
| `AVISOS_EVENTOS` | `escalada,aprovacao,bug,resolvido` | O que vira aviso (também `falha`, `pedido`) |
| `AVISOS_SILENCIO_MIN` | `30` | Minutos sem repetir o mesmo aviso |
| `AVISOS_EM_DRY_RUN` | `false` | Envia avisos mesmo com `DRY_RUN=true` |
| `TEAMS_WEBHOOK_URL` · `AVISOS_WEBHOOK_URL` | vazio | Endereços dos webhooks (segredos) |
| `SMTP_HOST` · `SMTP_PORTA` · `SMTP_USUARIO` · `SMTP_SENHA` · `AVISOS_EMAIL_DE` · `AVISOS_EMAIL_PARA` | — · `587` | E-mail (senha é segredo; TLS obrigatório fora do servidor local) |

## Têmis (supervisora)

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `TEMIS_APROVADO_POR` | usuário do sistema | Nome gravado em `aprovacao-temis.json`. A esteira do Jenkins preenche com quem clicou em aprovar |
| `TEMIS_APROVACAO` | `humana` fora da máquina local, `auto` no mock | `humana`: o Zeus só cria casos no Zephyr depois de `npm run temis -- aprovar <STORY>` |
| `TEMIS_RIGOR` | `bloquear` fora da máquina local, `avisar` no mock | `bloquear`: critérios abaixo da nota mínima e cenários fora do formato impedem a gravação |
| `TEMIS_NOTA_MINIMA` | `40` | Nota mínima dos critérios de aceite (0 a 100) |
| `TEMIS_MAX_CASOS` | `25` | Máximo de casos novos de uma vez |
| `TEMIS_PRAZOS` | `1=60;2=120;3=180;4=1200;5=300` | Prazo de cada etapa, em segundos |
| `TEMIS_FATOR_LENTO` | `3` | Etapa lenta = acima da mediana das últimas 10 × este fator (precisa de 3 execuções) |
| `TEMIS_TENTATIVAS` | `3` | Tentativas em erro passageiro, seguindo a política segura (ADR 0012) |
| `TEMIS_PASTA` | `saida/temis` | Onde ficam `tempos.jsonl`, `incidentes.md` e os relatórios |
| `TEMIS_SILENCIOSA` | `false` | `true` não mostra as novas tentativas no terminal (os eventos continuam) |

## Argos (monitoramento)

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `ARGOS_JENKINS_JOBS` | `*` (todos) quando há `JENKINS_URL` | Jobs do Jenkins a vigiar, separados por vírgula (pasta/job); `*` = todos, descobertos a cada rodada |
| `ARGOS_GITHUB_REPOS` | — | Repositórios do GitHub (`dono/repo`), separados por vírgula |
| `ARGOS_CICLOS` | `ZEPHYR_CYCLE` | Ciclos do Zephyr cujos resultados entram no histórico de tempos |
| `ARGOS_INTERVALO_MIN` | `5` | Minutos entre as consultas (mínimo 1) |
| `ARGOS_INTERVALO_RODANDO_S` | `15` | Segundos até a próxima consulta enquanto algum build está rodando (mínimo 5) |
| `ARGOS_BUILDS` | `10` | Quantos builds recentes entram na média (3 a 50) |
| `ARGOS_FATOR_LENTO` | `1.5` | Lento = acima da média × este fator |
| `ARGOS_GITHUB_BRANCH` | branch padrão do repositório | Branch do GitHub acompanhada; `*` = todas (PRs sempre de fora) |
| `ARGOS_PASTA` | `saida/argos` | Onde ficam `estado.json` e `resumo.md` |
| `GITHUB_TOKEN` | — | Token fine-grained com *Actions: Read-only* (obrigatório para repositório privado) |
| `GITHUB_API` | `https://api.github.com` | Outra URL (GitHub Enterprise ou o mock) |

## Painel

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `EVENTOS` | ligado | `off` (no terminal) para os agentes não gravarem eventos |
| `EVENTOS_ARQUIVO` | `saida/eventos.jsonl` | Arquivo de eventos lido pelo painel sem banco. Gira ao passar de 20 MB (`eventos.1.jsonl`) |
| `PAINEL_PORTA` | `4848` | Porta do painel. Ocupada: o escritório segue sem painel e avisa |
| `PAINEL_HOST` | `127.0.0.1` | Onde o painel escuta. Só `0.0.0.0` dentro de container (a imagem já usa), com a porta publicada em `127.0.0.1`. Outros valores são recusados ([guia do Docker](guias/docker.md)) |

## Rede corporativa (no terminal, não no `.env`)

Lidas quando o Node inicia, por isso vão no terminal ou nas variáveis de ambiente do Windows:

| Variável | Quando usar |
| --- | --- |
| `NODE_EXTRA_CA_CERTS` | Jira ou Jenkins com certificado de uma CA interna (`unable to verify the first certificate`) |
| `NODE_USE_ENV_PROXY=1` + `HTTPS_PROXY` | Proxy corporativo (Node 24) |

## Perfis prontos

**Tudo no mock** (desenvolvimento, demonstração):
```
JIRA_URL=http://localhost:8089
JIRA_TOKEN=token-do-mock
JENKINS_URL=http://localhost:8089
JENKINS_USER=admin
JENKINS_TOKEN=token-do-mock
JENKINS_JOB=karate-api-framework
ZEPHYR_CYCLE=PROJ-C1
```

**Jenkins real + Jira mock** (valida a execução sem escrever no Jira): troque só as variáveis `JENKINS_*`.

**Jira real** (primeira vez): todas as variáveis reais e `DRY_RUN=true`. Desligue o `DRY_RUN` só depois de conferir o que seria criado.
