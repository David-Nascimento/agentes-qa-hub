# Guia da Têmis: supervisora dos agentes

A Têmis não faz o trabalho dos outros agentes: ela cuida das regras do jogo. Em todo `npm run zeus`, ela:

1. **cronometra cada etapa** e avisa quando uma passa do prazo ou fica muito mais lenta que o normal;
2. **decide quando é seguro tentar de novo** um pedido que falhou e, quando não dá, **escala** o erro dizendo o que fazer;
3. **revisa os cenários antes de o Hermes gravar no Zephyr** e, com Jira real, **espera a aprovação de uma pessoa**.

Decisão técnica: [ADR 0012](../adr/0012-temis-supervisora.md).

![A Têmis revisa os cenários e libera o Hermes para gravar](../img/temis-revisao.png)

## Portão de revisão (antes de gravar)

Depois que a Atena entrega os cenários e antes da etapa 3, a Têmis grava `saida/<STORY>/revisao-temis.md`:

| Regra | Bloqueia quando | Observação |
| --- | --- | --- |
| Sem cenários | Nenhum cenário para cadastrar | Sempre |
| Sem "Então" | O cenário não verifica nada | Sempre |
| Duplicados | Dois cenários com o mesmo nome ou os mesmos passos | Sempre |
| Casos demais | Mais casos novos que `TEMIS_MAX_CASOS` (25) de uma vez | Sempre |
| Critérios fracos | Nota abaixo de `TEMIS_NOTA_MINIMA` (40) | Com `TEMIS_RIGOR=bloquear`; com `avisar`, vira aviso |
| Fora do formato | Cenário genérico, de critério sem Dado/Quando/Então | Com `TEMIS_RIGOR=bloquear`; com `avisar`, vira aviso |

O `.feature` revisado pelo QA (`--feature`) vence as duas regras de qualidade da story: a pessoa já revisou.

![PROJ-104 barrada pela Têmis antes do Zephyr](../img/temis-barrada.png)

## Aprovação humana

Com `TEMIS_APROVACAO=humana` (padrão com Jira fora da máquina local), o fluxo para depois da revisão:

```
[Têmis] Aguardando aprovação: npm run temis -- aprovar PROJ-101 (detalhes em saida/PROJ-101/revisao-temis.md)

Têmis: confira saida/PROJ-101/revisao-temis.md e aprove com: npm run temis -- aprovar PROJ-101
```

1. Confira os cenários em `saida/<STORY>/<STORY>.feature` e a revisão em `revisao-temis.md`.
2. Aprove: `npm run temis -- aprovar <STORY>`.
3. Rode o Zeus de novo. A Têmis confere a aprovação e libera:

```
[Têmis] Aprovado por david em 2026-12-08 23:39: liberado para gravar
[Zeus] Pronto: 3 ok, 1 falha, 0 sem resultado → saida/PROJ-101
```

Na esteira do Jenkins, a aprovação é o check `APROVAR_CENARIOS` ao disparar o build ou o botão "Aprovar e gravar", e o nome de quem clicou vai para o `aprovacao-temis.json` (`TEMIS_APROVADO_POR`; [guia da esteira](esteira-jenkins.md)).

A aprovação guarda a impressão digital dos cenários novos: mudou um passo, precisa aprovar de novo. Story com bloqueio não pode ser aprovada. Com `DRY_RUN=true` não há aprovação, porque nada é gravado.

![No painel: aguardando aprovação e depois aprovada por david](../img/temis-aprovacao.png)

## Prazos

| Etapa | Prazo padrão |
| --- | --- |
| 1 · ler a story | 60 s |
| 2 · critérios e cenários | 120 s |
| 3 · casos no Zephyr | 180 s |
| 4 · build no Jenkins | 20 min |
| 5 · gravar resultados | 300 s |

- Passou do prazo: aviso no terminal e no painel (a Têmis chama o agente pelo nome, da mesa dela). O fluxo continua: build longo não é erro.
- No fim de cada etapa, a Têmis compara com a mediana das últimas 10 execuções (`saida/temis/tempos.jsonl`). Acima de `TEMIS_FATOR_LENTO` (3x), avisa que ficou lenta.
- Ajuste no `.env`: `TEMIS_PRAZOS=4=1800;5=600`.
- Com várias stories no mesmo comando (`npm run zeus -- A B`), duas podem usar o mesmo job do Jenkins: a segunda espera na fila. Enquanto outra story ocupa o job, a Têmis renova o prazo da etapa 4 (até 5 vezes) e avisa no log, em vez de acusar atraso. Stories em terminais separados não se enxergam: lá a espera pode virar aviso de prazo.

## Nova tentativa segura

| Pedido | Repete em | Nunca repete |
| --- | --- | --- |
| Leitura (GET) | 429, 502, 503, 504, falha de rede | 400, 401, 403, 404, 409 |
| Escrita (POST/PUT) | 429 e falha **antes** de conectar (`ECONNREFUSED`, `ENOTFOUND`) | 502/503/504 e timeout: o caso pode já ter sido criado |

A espera dobra a cada tentativa (0,5 s, 1 s, 2 s), respeita o `Retry-After` do servidor e tem teto de 30 s. Cada tentativa aparece no terminal:

```
[Têmis] Jira respondeu HTTP 503 em GET; nova tentativa 2/3 em 0,5 s
```

## Escalada

Quando o fluxo para com erro, a Têmis classifica, diz o que fazer e registra em `saida/temis/incidentes.md`. No painel, ela entra na sala de incidente e o cartão ganha a orientação.

### O incidente fica aberto até a resolução

A sala de incidente do painel fica em uso até o problema ser resolvido (ADR 0024), não só até a próxima story. Quem decide é a Têmis, no back: ela guarda cada incidente no banco e avisa o painel com `incidente_aberto` e `incidente_resolvido` (ADR 0028). Uma escalada pode reclassificar o incidente (um erro sem categoria conta como de ambiente até a escalada dizer que é de dados):

- **Erro de ambiente** (`acesso`, `configuracao`, `instabilidade`; por exemplo, o 401 no Jenkins): fecha quando **qualquer** story passa da etapa que falhou.
- **Erro da story** (`dados`, `fluxo`; por exemplo, o Zephyr recusou um caso): fecha quando **a própria story** passa da etapa ou termina bem.
- **Build que não terminou verde** (UNSTABLE, FAILURE, ABORTED; categoria `testes`, [ADR 0040](../adr/0040-validacao-na-empresa.md)): abre na etapa 4 e fecha só com evidência: um build SUCCESS do mesmo job e da mesma story, ou a story terminar SUCCESS. Seguir para a etapa 5 não fecha.
- **O Argos vê o job voltar a passar** (`pipeline_voltou`): fecha o incidente da etapa 4 daquele job.
- **À mão:** `npm run temis -- resolver PROJ-105 token renovado`. Sem story, fecha todos. Só registra quem encerrou e a nota em `saida/temis/resolvidos.jsonl` e no relatório do dia; não fala com Jira nem Jenkins.

O botão **Fechar** do cartão só esconde o cartão: a sala continua em uso. Enquanto houver incidente aberto, ninguém sai para o café.

| Categoria | Quando | O que fazer |
| --- | --- | --- |
| `acesso` | 401, 403 | Conferir ou renovar o token no `.env`, ou pedir a permissão |
| `configuracao` | 404 | Conferir a chave da story, o job ou a URL |
| `dados` | 400, 409 | Conferir campos obrigatórios ou item já existente |
| `instabilidade` | 429, 5xx, sem conexão (depois das tentativas) | Tentar mais tarde, acionar o time do sistema, conferir VPN e proxy |
| `fluxo` | Outros | Ler a mensagem; `DEBUG=1` para detalhes |

![A Têmis na sala de incidente com a orientação para o 401 no Jenkins](../img/temis-escalada.png)

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run temis -- revisar <STORY>` | Mostra a revisão (bloqueios e avisos) |
| `npm run temis -- aprovar <STORY>` | Aprova os cenários para o Zeus gravar |
| `npm run temis -- relatorio [AAAA-MM-DD]` | Relatório do dia: stories, gargalo, tentativas, prazos e escaladas (salva em `saida/temis/`) |
| `npm run temis -- incidentes` | Incidentes abertos, de onde vieram e como cada um fecha (sem banco: o histórico em `incidentes.md`) |
| `npm run temis -- resolver [STORY] [nota]` | Encerra o incidente aberto no painel (sem STORY: todos) |

## No mock e nos testes

No mock (`localhost`), os padrões são `TEMIS_APROVACAO=auto` e `TEMIS_RIGOR=avisar`: a demonstração segue como antes, e a revisão fica registrada em `revisao-temis.md`. Para ver o comportamento do Jira real no mock:

```powershell
$env:TEMIS_APROVACAO="humana"; $env:TEMIS_RIGOR="bloquear"
npm run zeus -- PROJ-101      # para e pede aprovação
npm run temis -- aprovar PROJ-101
npm run zeus -- PROJ-101      # grava
npm run zeus -- PROJ-104      # barrada: critérios 25/100 e cenários fora do formato
```
