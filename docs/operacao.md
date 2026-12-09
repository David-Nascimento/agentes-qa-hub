# Operação e solução de problemas

## Comandos

| Comando | O que faz | Escreve em sistema externo? |
| --- | --- | --- |
| `npm run mock` | Sobe o mock de Jira, Zephyr, Jenkins e IA em `localhost:8089` | Não |
| `npm run atena -- avaliar <STORY>` | Avalia a qualidade dos critérios de aceite | Não |
| `npm run atena -- <STORY>` | Avalia e gera o `.feature` | Não |
| `npm run hermes -- story <STORY>` | Lê a story | Não |
| `npm run hermes -- campos <STORY>` | Lista os campos da story (acha o campo dos critérios) | Não |
| `npm run hermes -- resultado <CASO> <pass\|fail\|blocked> [CICLO]` | Grava um resultado | Sim |
| `npm run hefesto -- jobs` | Lista os jobs do Jenkins | Não |
| `npm run hefesto -- [JOB] [--param K=V]` | Roda um job e mostra os resultados | Sim (dispara build) |
| `npm run zeus -- <STORY> [--param K=V]` | Fluxo completo, gerando os cenários | Sim, exceto com `DRY_RUN=true` |
| `npm run zeus -- <STORY> --feature <arquivo>` | Fluxo completo com o `.feature` revisado | Sim, exceto com `DRY_RUN=true` |
| `npm run argos` | Agente fixo: vigia Jenkins, GitHub Actions e Zephyr a cada `ARGOS_INTERVALO_MIN` min | Não (só leitura) |
| `npm run argos -- uma` | Uma rodada do Argos e sai | Não |
| `npm run temis -- revisar <STORY>` | Mostra a revisão da Têmis | Não |
| `npm run temis -- aprovar <STORY>` | Aprova os cenários para o Zeus gravar | Não (só grava a aprovação em `saida/`) |
| `npm run temis -- relatorio [DIA]` | Relatório do dia | Não |
| `npm run temis -- incidentes` | Erros escalados | Não |
| `npm run painel` | Coworking dos agentes em `localhost:4848` (somente leitura) | Não |
| `npm test` | Todos os testes (usa o mock, sem rede externa) | Não |
| `npm run check` | Sintaxe + varredura de segredos | Não |

Código de saída: `0` sucesso; `1` quando há teste reprovado, critério vago no `avaliar`, fluxo bloqueado ou aguardando aprovação da Têmis. Assim a esteira enxerga a falha.

## Saídas

Tudo fica em `saida/<STORY>/` (fora do Git):

| Arquivo | Conteúdo |
| --- | --- |
| `avaliacao-criterios.md` | Nota 0–100 e sugestão para cada critério |
| `story.json` | Critérios avaliados, para o QA Automation Kit (`/projetar-testes`) |
| `casos.json` | Cenário → chave e tag do caso no Zephyr, para o kit pôr nos testes automatizados |
| `<STORY>.feature` | Cenários com as chaves dos casos, tags de tipo e avisos de revisão |
| `resumo.md` | Tabela de resultados para colar no Jira ou no PR |
| `relatorio.json` | Mesmo resultado em JSON, para outras ferramentas |
| `saida/eventos.jsonl` | Todos os passos de todos os agentes, para o painel (sem segredos) |
| `revisao-temis.md` / `.json` | Revisão da Têmis: o que bloqueia, avisos e impressão digital dos cenários |
| `aprovacao-temis.json` | Quem aprovou, quando e a impressão digital aprovada |
| `saida/temis/` | `tempos.jsonl` (tempo de cada etapa), `incidentes.md` (erros escalados) e `relatorio-<dia>.md` |
| `<STORY>.dry-run.feature` | Com `--feature` e `DRY_RUN=true`: como o arquivo revisado ficaria, sem tocar nele |

## Como os agentes avisam um erro

Quando algo falha, o terminal mostra **só a etapa que falhou**, em duas linhas: a etapa, o agente e a ação; depois o motivo resumido e o que fazer. Sem pilha de chamadas.

```
✗ Etapa 1/5 · Hermes · ler a story PROJ-999 no Jira
  Jira: não encontrado: confira a chave, o job ou a URL (HTTP 404) · Issue PROJ-999 não existe
```

| Motivo | O que aparece |
| --- | --- |
| Sem conexão | `sem conexão com <endereço> (ECONNREFUSED)`; em `localhost`, lembra de abrir o `npm run mock` |
| HTTP 401 / 403 | login recusado / sem permissão: confira o token e o perfil dele |
| HTTP 404 | não encontrado, com o detalhe do servidor (ex.: "Issue PROJ-999 não existe") |
| HTTP 400 | pedido recusado (campos obrigatórios do Zephyr?) |
| HTTP 5xx | o servidor respondeu com erro: tente de novo |

Logo depois, a Têmis escala o erro: diz a categoria (`acesso`, `configuracao`, `dados`, `instabilidade`, `fluxo`), o que fazer e registra em `saida/temis/incidentes.md`. Antes de chegar aqui, ela já tentou de novo o que era seguro repetir ([guia da Têmis](guias/temis.md)).

Comandos de um agente só (`atena`, `hermes`, `hefesto`, `argos`) mostram o agente e a ação, sem número de etapa. O mesmo resumo vai para o painel, no balão do agente que falhou. Precisa da pilha completa? `$env:DEBUG="1"` antes do comando.

## Problemas comuns

### Jira

| Sintoma | Causa provável | Solução |
| --- | --- | --- |
| HTTP 401 | Token inválido ou tipo de autenticação errado | PAT do Data Center: `JIRA_AUTH=bearer`. Usuário + token: `basic` |
| HTTP 404 na story | Chave errada ou sem permissão | Confira a chave e o acesso ao projeto |
| HTTP 404 em `/rest/atm/1.0` | API do Zephyr em outro caminho | Ajuste `ZEPHYR_API_PATH` |
| "não tem Critérios de aceite" | Story sem a seção, ou critérios num campo próprio | Inclua a seção na story, ou configure `JIRA_CAMPO_CRITERIOS` (`npm run hermes -- campos <STORY>`) |
| Casos duplicados no Zephyr | `zeus` rodado sem `--feature` depois da revisão, ou tags `@PROJ-T…` apagadas | Rode sempre com `--feature` e mantenha as tags |

### Jenkins

| Sintoma | Causa provável | Solução |
| --- | --- | --- |
| HTTP 404 em `/job/...` | Nome do job errado | `npm run hefesto -- jobs` |
| HTTP 403 | Sem permissão, ou senha sem crumb | Use API token |
| Todos os cenários falham com tempo 0 | Erro de ambiente antes da primeira requisição | Leia o "Motivo das falhas"; confira URL base e credenciais do job |
| Falha em arquivo já corrigido | O job clona uma versão antiga do repositório | Publique a versão atual na branch que o job usa |
| "não publicou relatório JUnit" | Job sem o passo `junit` | Adicione `junit '...xml'` no `post { always }` |
| Tempo esgotado | Build parado na fila | Verifique executores e agentes do Jenkins |

### Rede corporativa

| Sintoma | Causa provável | Solução |
| --- | --- | --- |
| `unable to verify the first certificate` | CA interna da empresa | `$env:NODE_EXTRA_CA_CERTS="C:\caminho\ca.pem"` antes de rodar |
| Timeout com a VPN ligada | Proxy corporativo | `$env:NODE_USE_ENV_PROXY="1"` e `$env:HTTPS_PROXY="http://proxy:porta"` |

### Atena com IA

| Sintoma | Causa provável | Solução |
| --- | --- | --- |
| "IA indisponível; usando as regras" | Chave, modelo ou rede | Confira `IA_API_KEY` e `IA_MODELO`. O fluxo segue com as regras |
| "sem cenários válidos" | Resposta fora do formato | Tente outro modelo; o fluxo segue com as regras |
