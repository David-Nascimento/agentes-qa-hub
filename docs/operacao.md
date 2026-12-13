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
| `npm run zeus -- <STORY> <STORY> ...` | Várias stories, até `ZEUS_PARALELO` ao mesmo tempo; resumo de todas no fim | Sim, exceto com `DRY_RUN=true` |
| `npm run zeus -- <STORY> --feature <arquivo>` | Fluxo completo com o `.feature` revisado | Sim, exceto com `DRY_RUN=true` |
| `npm run argos` | Agente fixo: vigia Jenkins, GitHub Actions e Zephyr a cada `ARGOS_INTERVALO_MIN` min | Não (só leitura) |
| `npm run argos -- uma` | Uma rodada do Argos e sai | Não |
| `npm run jano` | Lista os agentes registrados em `registro/` | Não |
| `npm run jano -- plano <STORY>` | Quem do registro entra no fluxo desta story e por quê | Não (lê a story) |
| `npm run jano -- testar <NOME> [STORY]` | Chama um agente registrado sozinho, com `dryRun: true` | Depende do agente |
| `npm run temis -- revisar <STORY>` | Mostra a revisão da Têmis | Não |
| `npm run temis -- aprovar <STORY>` | Aprova os cenários para o Zeus gravar | Não (só grava a aprovação em `saida/`) |
| `npm run temis -- relatorio [DIA]` | Relatório do dia | Não |
| `npm run temis -- incidentes` | Incidentes abertos e como cada um fecha | Não |
| `npm run temis -- resolver [STORY] [nota]` | Encerra o incidente aberto no painel (sem STORY: todos) | Não (só registra em `saida/temis/resolvidos.jsonl`) |
| `npm run temis -- conexoes` | Testa Jira, Zephyr, Jenkins, GitHub e IA (só lista os modelos, sem gastar tokens) e diz a causa de cada falha (só GET) | Não |
| `<qualquer comando> --ambiente empresa` | Usa o `infra/env/.env.empresa` por cima do `infra/env/.env` | — |
| `npm run mnemosine -- erros` | Erros já vistos e seus bugs | Não |
| `npm run mnemosine -- buscar "<erro>"` | O erro na memória e bugs abertos parecidos no Jira | Não |
| `npm run mnemosine -- ligar <CASO> <BUG>` | Liga um bug aos erros de um caso (memória local) | Não (só `saida/`) |
| `npm run iris -- <STORY>` | Plano e cobertura por camada da última execução | Não |
| `npm run demo:argos` | Demonstração do Argos acompanhando uma pipeline nova (mock + painel, ~1 min) | Não |
| `npm run iris -- plano <STORY>` | Em quais camadas a story rodaria e por quê (lê a story) | Não |
| `npm run cairos` · `npm run cairos -- agora` | Colunas de teste reconhecidas no Jira; uma olhada que põe na fila o que caiu nelas | Não (só a fila local) |
| `npm run escritorio -- --quadro` | Escritório olhando o quadro do Jira | Depende dos pedidos |
| `npm run eco` · `npm run eco -- testar [canal]` | Canais de aviso do Eco; aviso de teste | Envia uma mensagem de teste |
| `npm run mnemosine -- abrir-bugs <STORY> [CASO…]` | Abre os bugs propostos pela Mnemósine | Jira (respeita `DRY_RUN`) |
| `npm run escritorio` | Deixa tudo de pé: fila (Héstia), painel e Argos; `Ctrl+C` fecha | Depende dos pedidos |
| `npm run pedir -- <STORY> ... [--tarefas …] [--prioridade alta]` | Põe stories na fila do escritório | Depende das tarefas |
| `npm run pedir -- fila \| ver <ID> \| retomar <ID> \| cancelar <ID>` | Acompanha e corrige a fila | Não |
| `npm run hestia` | O escritório está de pé? Quantos na fila? | Não |
| `npm run zeus -- <STORY> --tarefas cenarios\|casos\|executar\|tudo` | Até onde o fluxo vai | Depende da tarefa |
| `npm run painel` | Coworking dos agentes em `localhost:4848` (somente leitura) | Não |
| `npm test` | Todos os testes (usa o mock, sem rede externa) | Não |
| `npm run check` | Sintaxe, varredura de segredos e direção das camadas | Não |

Código de saída: `0` sucesso; `1` quando há teste reprovado, critério vago no `avaliar`, fluxo bloqueado ou aguardando aprovação da Têmis. Assim a esteira enxerga a falha.

## Escritório de pé por dias

O escritório foi feito para ficar aberto (ADR 0033). O que ele faz sozinho e o que cabe a você:

| Situação | O que acontece |
| --- | --- |
| Fechar | `Ctrl+C`, o fim do serviço (`SIGTERM`: Docker, tarefa agendada, systemd) ou fechar o terminal (`SIGHUP`): espera até 30 s as stories em andamento e solta a trava |
| O escritório caiu (queda de energia, processo morto) | Ao abrir de novo na mesma máquina, assume o banco na hora. Em outra máquina, espere 30 s. Os pedidos que estavam rodando voltam para a fila e retomam do último ponto |
| Caiu com o build rodando no Jenkins | A retomada acompanha o mesmo build até o fim, sem disparar outro |
| Um pedido derrubou o escritório 3 vezes | Ele vira `erro` com a explicação, em vez de voltar para a fila; retome com `npm run pedir -- retomar <ID>` depois de olhar o log |
| A story volta para "Em teste" | Os casos já criados no Zephyr são reaproveitados (`HERMES_CONFERIR=true`): nada duplica |
| Banco ocupado ou disco cheio numa volta | A Héstia avisa uma vez e tenta de novo a cada segundo; nada cai |
| Jira fora do ar | O Cairós tenta de novo a cada volta, mesmo que o Jira esteja fora na hora de abrir |
| Arquivo do Argos travado pelo antivírus ou pelo OneDrive | A rodada é pulada com um aviso; a vigia continua |
| Porta do painel ocupada | O escritório segue sem painel e diz o que fazer (`PAINEL_PORTA` no `.env`) |
| Painel aberto quando o escritório reinicia | A página reconecta sozinha e remonta a visão, sem nada em dobro |

O que não cresce para sempre: `saida/eventos.jsonl` gira ao passar de 20 MB (fica o `eventos.1.jsonl` anterior); o banco guarda os eventos de `ESCRITORIO_DIAS_EVENTOS` dias (limpa ao abrir e uma vez por dia); o Argos guarda até 3.000 cenários e tira os jobs apagados do Jenkins.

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
| `situacao.json` | Como o `zeus` terminou: `ok`, `parcial`, `falhas`, `aguardando_aprovacao`, `bloqueada` ou `erro`, com totais e uma linha pronta. A esteira do Jenkins decide o build por ele ([guia](guias/esteira-jenkins.md)) |
| `saida/eventos.jsonl` | Todos os passos de todos os agentes, para o painel (sem segredos) |
| `revisao-temis.md` / `.json` | Revisão da Têmis: o que bloqueia, avisos e impressão digital dos cenários |
| `aprovacao-temis.json` | Quem aprovou, quando e a impressão digital aprovada |
| `cenarios-em-revisao.json` | Cenários que esperam a aprovação; com IA, aprovados, são usados na rodada seguinte em vez de gerar de novo |
| `saida/historico/cenarios.json` | Histórico de cada cenário (por camada) para a triagem da Mnemósine |
| `saida/historico/erros.json` | Memória de erros da Mnemósine: assinatura, vezes, casos e bugs |
| `saida/temis/` | `tempos.jsonl` (tempo de cada etapa), `incidentes.md` (erros escalados) e `relatorio-<dia>.md` |
| `<STORY>.dry-run.feature` | Com `--feature` e `DRY_RUN=true`: como o arquivo revisado ficaria, sem tocar nele |

## Como os agentes avisam um erro

Quando algo falha, o terminal mostra **só a etapa que falhou**, em três linhas, sem pilha de chamadas:

1. **onde:** a etapa, o agente e a ação;
2. **o que aconteceu:** o motivo resumido, com o detalhe do servidor;
3. **o que fazer:** a orientação da Têmis, que conhece a etapa e o `.env`.

```
✗ Etapa 4/5 · Hefesto · executar o job nao-existe no Jenkins
  Jenkins: não encontrado (HTTP 404)
  → O job "nao-existe" não existe: rode npm run hefesto -- jobs e ajuste o JENKINS_JOB.
```

**Antes de começar**, a Têmis confere o `.env` (job, ciclo, tokens fora da máquina local, chave da IA, arquivo do `--feature`) e para tudo de uma vez, sem ler nem criar nada:

```
✗ Têmis · conferir o .env antes de começar
  Falta configurar: JENKINS_JOB vazio (…); ZEPHYR_CYCLE vazio (…)
  → Ajuste o .env (veja docs/configuracao.md) e rode de novo. Nada foi lido, criado ou executado.
```

| Motivo | Linha 2 (o que aconteceu) | Linha 3 (o que fazer) |
| --- | --- | --- |
| Sem conexão | `sem conexão com <endereço> (ECONNREFUSED)` | `localhost`: suba o mock. Fora: confira a URL do `.env`, a VPN e o proxy |
| HTTP 401 | `login recusado` | Renove o token daquele sistema (`JIRA_TOKEN`, `JENKINS_TOKEN`, `GITHUB_TOKEN`…) |
| HTTP 403 | `sem permissão para esta ação` | A permissão que falta (perfil no Zephyr, Job/Build no Jenkins); no GitHub, limite de consultas |
| HTTP 404 | `não encontrado` + detalhe do servidor | Pela etapa: story (1), projeto/API do Zephyr (3), job (4), ciclo (5) |
| HTTP 400 / 409 | `pedido recusado` / `conflito` | Veja o detalhe: campo obrigatório no projeto? |
| HTTP 5xx | `o servidor respondeu com erro` | Leitura: tentei N vezes, tente mais tarde. Escrita: não foi repetida para não duplicar, confira no sistema |

A mesma regra vale para os comandos de um agente só (`atena`, `hermes`, `hefesto`, `argos`), que mostram o agente e a ação, sem número de etapa. No `zeus`, a Têmis também registra o erro em `saida/temis/incidentes.md` e leva a orientação ao cartão da sala de incidente no painel. Antes de chegar aqui, ela já tentou de novo o que era seguro repetir ([guia da Têmis](guias/temis.md)). Precisa da pilha completa? `$env:DEBUG="1"` antes do comando.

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
