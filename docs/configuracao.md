# Configuração

Toda configuração vem do arquivo `.env` na raiz (copie de `.env.example`). O `.env` nunca vai para o Git.

## Jira e Zephyr Scale

| Variável | Obrigatória | Padrão | Descrição |
| --- | --- | --- | --- |
| `JIRA_URL` | sim | `http://localhost:8089` | URL do Jira. Fora de `localhost`, precisa ser `https://` |
| `JIRA_AUTH` | não | `bearer` | `bearer` (PAT do Data Center) ou `basic` (usuário + token) |
| `JIRA_USER` | com `basic` | — | Usuário do Jira |
| `JIRA_TOKEN` | sim | — | PAT ou token de API |
| `JIRA_PROJECT` | sim | `PROJ` | Chave do projeto onde os casos são criados |
| `JIRA_CAMPO_CRITERIOS` | não | vazio | Id do campo próprio com os critérios de aceite (ex.: `customfield_10500`). Vazio = seção "Critérios de aceite" da descrição. Descubra com `npm run hermes -- campos <STORY>` |
| `ZEPHYR_CYCLE` | para gravar | — | Ciclo (testrun) que recebe os resultados |
| `ZEPHYR_API_PATH` | não | `/rest/atm/1.0` | Caminho da API ATM do Zephyr Scale Server/DC |

## Jenkins

| Variável | Obrigatória | Padrão | Descrição |
| --- | --- | --- | --- |
| `JENKINS_URL` | sim | `http://localhost:8089` | URL do Jenkins |
| `JENKINS_USER` | sim | — | Usuário |
| `JENKINS_TOKEN` | sim | — | API token (recomendado) ou senha. Com senha, o crumb CSRF é obtido sozinho |
| `JENKINS_JOB` | sim | — | Nome do job; em pasta, `pasta/job`. Descubra com `npm run hefesto -- jobs` |
| `JENKINS_PARAMS` | não | — | Parâmetros padrão do job, separados por `;`. Ex.: `AMBIENTE=des;TAGS=@smoke` |
| `BUILD_TIMEOUT_S` | não | `900` | Tempo máximo esperando fila e build |
| `POLL_MS` | não | `2000` | Intervalo entre consultas ao Jenkins |

## Atena

| Variável | Obrigatória | Padrão | Descrição |
| --- | --- | --- | --- |
| `ATENA_BLOQUEAR_VAGOS` | não | `false` | `true` faz o Zeus parar antes de criar casos se houver critério vago |
| `IA_PROVIDER` | não | vazio | `gemini` ou `anthropic`. Vazio = cenários por regras, nada sai da máquina |
| `IA_API_KEY` | com IA | — | Chave do provedor |
| `IA_MODELO` | não | `gemini-3.6-flash` / `claude-sonnet-5-5` | Modelo |
| `IA_MAX_CENARIOS` | não | `12` | Limite de cenários pedidos à IA |
| `IA_URL` | não | URL oficial | Para apontar ao mock: `http://localhost:8089` |

## Geral

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `DRY_RUN` | `false` | `true` lê e simula: não cria casos, não dispara build, não grava resultado |

## Argos (monitoramento)

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `ARGOS_JENKINS_JOBS` | `JENKINS_JOB` | Jobs do Jenkins a vigiar, separados por vírgula (pasta/job) |
| `ARGOS_GITHUB_REPOS` | — | Repositórios do GitHub (`dono/repo`), separados por vírgula |
| `ARGOS_CICLOS` | `ZEPHYR_CYCLE` | Ciclos do Zephyr cujos resultados entram no histórico de tempos |
| `ARGOS_INTERVALO_MIN` | `5` | Minutos entre as consultas (mínimo 1) |
| `ARGOS_BUILDS` | `10` | Quantos builds recentes entram na média (3 a 50) |
| `ARGOS_FATOR_LENTO` | `1.5` | Lento = acima da média × este fator |
| `ARGOS_PASTA` | `saida/argos` | Onde ficam `estado.json` e `resumo.md` |
| `GITHUB_TOKEN` | — | Token fine-grained com *Actions: Read-only* (obrigatório para repositório privado) |
| `GITHUB_API` | `https://api.github.com` | Outra URL (GitHub Enterprise ou o mock) |

## Painel

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `EVENTOS` | ligado | `off` (no terminal) para os agentes não gravarem eventos |
| `EVENTOS_ARQUIVO` | `saida/eventos.jsonl` | Arquivo de eventos lido pelo painel |
| `PAINEL_PORTA` | `4848` | Porta do painel (sempre em `127.0.0.1`) |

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
