# Guia do Argos: o agente fixo que vigia as pipelines

O Argos fica rodando e, sozinho, consulta de tempos em tempos:

| Fonte | O que ele lê | De onde |
| --- | --- | --- |
| **Jenkins** | Últimos builds de cada job (resultado, duração, se está rodando), o tempo de cada cenário de cada build novo e, quando um build falha sem relatório JUnit, o final do log do console | `/job/<job>/api/json`, `testReport` e `consoleText` |
| **GitHub Actions** | Últimas execuções de cada workflow na branch acompanhada (a padrão do repositório, sem PRs) e, quando uma falha, o job e o passo que falharam | `/repos/<dono>/<repo>`, `/actions/runs` e `/actions/runs/<id>/jobs` |
| **Zephyr Scale** | Resultados lançados nos ciclos, com o tempo de execução de cada caso | `/rest/atm/1.0/testrun/<ciclo>/testresults` |

![Exemplo de saída do Argos no terminal](../img/argos-terminal.png)

Ele **só lê** (só `GET`, ADR 0010). Não dispara build, não grava no Jira e não usa IA: a análise é regra simples, feita na sua máquina.

## O que ele avisa

| Alerta | Quando |
| --- | --- |
| Pipeline começou | Um build novo está rodando. Enquanto algo roda, a próxima rodada vem em `ARGOS_INTERVALO_RODANDO_S` (padrão 15 s), e não em minutos: dá para acompanhar a execução até o fim |
| Pipeline terminou | Um build novo terminou sem falha (`SUCCESS`, ou cancelado como informação), com o tempo que levou |
| Job novo | Com `ARGOS_JENKINS_JOBS` vazio (ou `*`), o Argos vigia **todos** os jobs do Jenkins, inclusive os de pastas, e avisa quando aparece um novo |
| Pipeline falhou | Algum build (ou execução) **desde a última rodada** terminou `FAILURE`, `UNSTABLE`, `failure` ou `timed_out`. Vem com o porquê: o cenário que falhou e a mensagem, a linha de erro do log ou o job e o passo do GitHub. Várias falhas viram um alerta só |
| Pipeline travada | Está rodando há mais de 3× a média (e pelo menos 10 min); avisa uma vez por build |
| Pipeline voltou | Passou de novo depois de uma falha |
| Pipeline lenta | Levou mais que a média × `ARGOS_FATOR_LENTO` (padrão 1,5) e pelo menos 10 s a mais. A média usa só execuções que passaram |
| Cenário lento | Um cenário levou mais que a média dele × o fator e pelo menos 1 s a mais |
| Cenário instável | Nos últimos 6 resultados, alternou entre passar e falhar 2 vezes ou mais (*flaky*) |
| Fonte sem resposta | Não conseguiu ler um job, repositório ou ciclo; avisa quando volta e diz o que fazer uma vez só (ex.: renovar o `GITHUB_TOKEN`, subir o mock) |

Cancelado, pulado ou neutro (`ABORTED`, `cancelled`, `skipped`) não é falha: sai só como "terminou" e fica fora do % de sucesso. Um cenário do Zephyr aparece com o título que o Jenkins conhece (`PROJ-T903 Conta bloqueada`).

Cada alerta aparece **uma vez**: o Argos lembra o que já viu (`saida/argos/estado.json`). Na primeira rodada ele registra todo o histórico e só avisa do que está quebrado agora.

## Ver funcionando (demonstração)

```powershell
npm run demo:argos
```

Sobe um Jenkins de mentira (porta 8098) e o painel (porta 4849, abre sozinho no navegador) e encena, em cerca de 1 minuto: o Argos vigia todos os jobs, você cria a pipeline `minha-pipe` e dispara o #1 (job novo + "#1 começou"), o #1 termina (`✓ terminou SUCCESS`) e o #2 falha num cenário (`✗ … "PROJ-T903 Conta bloqueada"` com o motivo). Não usa o seu `.env` nem o seu Jenkins; tudo fica em `saida/demo/`. Ctrl+C encerra. Portas ocupadas: `DEMO_PORTA_MOCK` e `DEMO_PORTA_PAINEL`.

## Configurar

No `.env` (os tokens do Jira e do Jenkins são os mesmos dos outros agentes):

```ini
# o que vigiar (listas separadas por vírgula)
ARGOS_JENKINS_JOBS=                                  # vazio ou * = todos os jobs do Jenkins (os novos entram sozinhos); ou uma lista: karate-api-tests,qa/ruby-e2e
ARGOS_GITHUB_REPOS=David-Nascimento/agentes-qa-hub,David-Nascimento/karate-api-framework
ARGOS_CICLOS=PROJ-C1                                 # vazio = usa o ZEPHYR_CYCLE
ARGOS_INTERVALO_MIN=5
ARGOS_INTERVALO_RODANDO_S=15                         # enquanto um build roda, olha de novo a cada 15 s

# GitHub: branch acompanhada (vazio = a padrão de cada repositório; * = todas). PRs ficam sempre de fora.
ARGOS_GITHUB_BRANCH=
# GitHub: opcional para repositório público, obrigatório para privado
GITHUB_TOKEN=
```

**Token do GitHub:** em *Settings → Developer settings → Fine-grained tokens*, crie um token com acesso só aos repositórios que o Argos vai olhar e a permissão **Actions: Read-only** (e *Metadata: Read-only*, que vem junto). Coloque uma validade. Sem token, o GitHub permite 60 consultas por hora: dá para poucos repositórios a cada 5 minutos.

## Rodar

```powershell
npm run argos              # fica rodando: uma rodada a cada ARGOS_INTERVALO_MIN minutos (Ctrl+C para parar)
npm run argos -- uma       # uma rodada só e sai (para agendador do sistema ou CI)
```

Em cada rodada o Argos grava:

| Arquivo | Conteúdo |
| --- | --- |
| `saida/argos/resumo.md` | Pipelines (último build, resultado, duração, média, % de sucesso), cenários mais lentos e alertas da rodada |
| `saida/argos/estado.json` | Histórico interno (últimos 20 tempos de cada cenário, último build visto de cada pipeline) |
| `saida/eventos.jsonl` | Eventos para o painel |

| Alerta levado ao Hefesto | Caixa de monitoramento |
| --- | --- |
| ![O Argos avisa o Hefesto que o build falhou](../img/argos-alerta.png) | ![Pipelines e cenários mais lentos](../img/argos-monitoramento.png) |

No **coworking** (`npm run painel`), o Argos tem mesa própria, um telão na parede do térreo com a luz de cada pipeline e a caixa **Monitoramento · Argos** abaixo do coworking. Quando um alerta chega, ele fala da mesa e o Hermes, o mensageiro, leva o aviso a quem precisa saber: build do Jenkins → Hefesto, cenário → Atena, GitHub e fontes → Zeus.

## Deixar ligado sem você precisar lembrar (Windows)

Para o Argos começar sozinho quando você entra no Windows, crie uma tarefa agendada (uma vez, no PowerShell):

```powershell
$acao = New-ScheduledTaskAction -Execute "cmd.exe" -Argument '/c cd /d E:\Projetos\qa\agentes && npm run argos >> saida\argos\argos.log 2>&1'
$gatilho = New-ScheduledTaskTrigger -AtLogOn
Register-ScheduledTask -TaskName "agentes-qa-argos" -Action $acao -Trigger $gatilho -Description "Argos: monitor das pipelines (só leitura)"
```

- Parar: `Stop-ScheduledTask agentes-qa-argos`. Remover: `Unregister-ScheduledTask agentes-qa-argos`.
- Na rede da empresa, as variáveis de CA e proxy (`NODE_EXTRA_CA_CERTS`, `NODE_USE_ENV_PROXY`) precisam estar definidas para o seu usuário (variáveis de ambiente do Windows), não só no terminal.
- Alternativa sem processo ligado: agende `npm run argos -- uma` a cada 15 minutos (`New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 15)`).

## No Antigravity

A skill `argos-monitor` responde perguntas como "como estão as pipelines?" ou "quais cenários estão instáveis?" lendo o `resumo.md`, sem disparar nada.

## Problemas comuns

| Sintoma | Causa provável |
| --- | --- |
| `Não consegui ler github:…: HTTP 404` | Repositório privado sem `GITHUB_TOKEN`, ou token sem acesso a ele |
| `HTTP 403 … rate limit` no GitHub | Sem token e muitos repositórios: configure o `GITHUB_TOKEN` ou aumente o intervalo |
| `Não consegui ler zephyr:…: HTTP 404` | Ciclo inexistente ou versão do Zephyr com outra rota: confira `ZEPHYR_API_PATH` |
| `rodada não terminou (…)` e a vigia segue | Erro inesperado numa rodada (arquivo `estado.json` travado pelo antivírus ou pelo OneDrive, disco cheio): o Argos pula a rodada e tenta na próxima. Com `npm run argos -- uma` o erro aparece na hora |
| Job apagado no Jenkins some do resumo | De propósito: com `ARGOS_JENKINS_JOBS` vazio ou `*`, quem sai do Jenkins sai do estado. O estado guarda até 3.000 cenários (os vistos por último) |
| Nenhum cenário do Jenkins no resumo | O job não publica JUnit (`testReport`); nas falhas, o Argos usa a linha de erro do log |
| Falha de PR não aparece | De propósito: o Argos acompanha a branch padrão. Para ver todas, `ARGOS_GITHUB_BRANCH=*` (PRs continuam de fora) |
