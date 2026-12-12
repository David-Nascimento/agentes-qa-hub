# Guia da Mnemósine: memória dos testes e triagem das falhas

A Mnemósine é a memória do time. Ela guarda o histórico de cada cenário e de cada erro e, a cada execução do Zeus, diz o que olhar primeiro. Decisões técnicas: [ADR 0015](../adr/0015-triagem-das-falhas.md) e [ADR 0017](../adr/0017-mnemosine-memoria-de-erros.md).

![A Mnemósine avisa o Zeus da falha nova e aponta o possível bug](../img/triagem.png)

## Triagem

| Tipo | Quando | O que fazer |
| --- | --- | --- |
| 🆕 **nova** | Passava na execução anterior (ou é a primeira) | Olhar primeiro: algo quebrou agora |
| 🔁 **recorrente** | Já falhava antes e não tem bug aberto | Abrir um bug |
| 📌 **conhecida** | Tem bug aberto: ligado ao caso no Zephyr **ou ao mesmo erro numa falha anterior** | Acompanhar o bug |
| 🎲 **instável** | Alternou 3 vezes ou mais entre passar e falhar nas últimas 6 execuções | Tratar como teste flaky |
| ✅ voltou | Passou depois de falhar | Confirmar a correção (e fechar o bug) |

A ordem de decisão é: bug aberto → instável → recorrente → nova. Com camadas (API, web e app, veja a [Íris](iris.md)), cada camada é triada com o próprio histórico e o cenário fica com a mais urgente: `PROJ-T3 nova no web`.

## Memória de erros: o mesmo erro, em outro dia ou em outro caso

Cada mensagem de erro vira uma **assinatura**: números, ids, URLs e `arquivo:linha` são trocados por marcadores. Assim, `status code was: 500 … /users/123` e `status code was: 503 … /users/9` são o mesmo erro.

```
saida/historico/erros.json
  "4be7c9a1d2e3": { "exemplo": "Esperava a conta bloqueada, mas o login foi aceito",
                    "vezes": 3, "primeira": "2026-12-08…", "cenarios": ["PROJ-T3", "PROJ-T7"], "bugs": ["PROJ-88"] }
```

A cada falha, a Mnemósine procura na memória o **mesmo erro** (assinatura igual) ou um **parecido** (60% das palavras em comum, pelo radical: "bloqueada" e "bloqueia" contam igual):

- se o erro já tem bug e o bug continua aberto no Jira, a falha vira **conhecida**: `mesmo erro do bug PROJ-88 (Em andamento), visto em PROJ-T3 desde 08/12`;
- sem bug, ela avisa: `· mesmo erro já visto 3 vez(es) desde 08/12 (PROJ-T3, PROJ-T7)`.

Ela aprende sozinha: quando uma falha é conhecida pelo bug ligado no Zephyr, o bug fica guardado junto com o erro e passa a valer para o mesmo erro em qualquer caso, mesmo onde o bug não está ligado.

## Busca inteligente no Jira

Quando a falha não tem bug (nem ligado, nem na memória), a Mnemósine procura bugs **abertos** no Jira com as palavras mais específicas do erro e pontua cada um pelo quanto do erro aparece no resumo e na descrição:

```
project = PROJ AND issuetype = Bug AND statusCategory != Done AND text ~ "bloqueada aceito conta login"
```

O mais parecido aparece como **possível bug**: `nova · possível bug PROJ-88 ("Conta não bloqueia após 3 senhas erradas")`. Possível não é certeza: o tipo não muda até você ligar o bug. São no máximo 3 buscas por execução (`MNEMOSINE_MAX_BUSCAS`); `MNEMOSINE_BUSCA_JIRA=false` desliga. Tudo só leitura.

## Bug para falha nova (opcional)

Com `MNEMOSINE_BUGS`, a Mnemósine cuida do bug das falhas **novas** ou **recorrentes** que não têm bug ligado nem bug provável parecido ([ADR 0030](../adr/0030-bug-de-falha-nova.md)):

| `MNEMOSINE_BUGS` | O que acontece |
| --- | --- |
| `off` (padrão) | Nada: só a triagem |
| `propor` | Rascunho em `saida/<STORY>/bugs-propostos.md`; você abre com `npm run mnemosine -- abrir-bugs <STORY> [CASO…]` |
| `abrir` | O Zeus abre no Jira, só no fluxo inteiro e nunca com `DRY_RUN` |

Antes de abrir, ela procura um bug aberto com o rótulo `erro-<assinatura>` do mesmo erro: se existe, só liga. O bug vai ligado à story (`MNEMOSINE_BUG_LIGACAO`, padrão `Relates`) e entra na memória, então a próxima falha igual já vira "conhecida". No máximo `MNEMOSINE_MAX_BUGS` (padrão 3) por execução; tipo da issue em `MNEMOSINE_BUG_TIPO` (padrão `Bug`). No Jira corporativo, comece com `propor`.

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run mnemosine -- erros` | Erros já vistos: quantas vezes, em que casos, desde quando e com que bug |
| `npm run mnemosine -- buscar "<erro>"` | O mesmo erro (ou parecido) na memória e bugs abertos parecidos no Jira |
| `npm run mnemosine -- ligar PROJ-T3 PROJ-88` | Liga um bug aos erros de um caso. Fica só na memória local: o Jira não muda |
| `npm run mnemosine -- abrir-bugs PROJ-101 [PROJ-T3]` | Abre no Jira os bugs propostos (respeita `DRY_RUN`) |

```
$ npm run mnemosine -- erros
  3x  4be7c9a1d2e3  [PROJ-88] Esperava a conta bloqueada, mas o login foi aceito
       casos: PROJ-T3, PROJ-T7 · desde 2026-12-08
```

## Onde aparece

- **Terminal:** `[Mnemósine] Triagem: PROJ-T3 nova (possível PROJ-88) · PROJ-T4 conhecida (PROJ-88)`.
- **`saida/<STORY>/resumo.md`:** tabela "Triagem das falhas", com as novas primeiro e o porquê de cada uma.
- **Comentário do resultado no Zephyr:** `karate-api-tests #12 — [falha nova] Esperava a conta bloqueada…`.
- **Painel:** a Mnemósine (de óculos, com o fichário de erros) fala da mesa dela e o Hermes leva a triagem ao Zeus: "Falha nova: PROJ-T3!", "Parece o bug PROJ-88", "Esse erro já vi 2x".
- **Argos:** o alerta de build com falha diz o tipo, pelo histórico que ele mesmo guarda.

## De onde vem o histórico

- `saida/historico/cenarios.json`: cada execução do Zeus (status, execução, data e camada), até 20 por cenário, encontrado pela chave **ou pelo nome** (sem o `.feature` revisado, cada execução cria casos novos).
- `saida/argos/estado.json`: os builds que o Argos viu. Uma execução vista pelos dois conta uma vez só; o que o Argos lê do Zephyr fica de fora (espelha o que o Zeus gravou).
- `DRY_RUN` não grava nada.
- **Gravação segura:** a memória (`cenarios.json`, `erros.json`) é gravada num arquivo temporário e trocada de uma vez (uma queda no meio não deixa o arquivo pela metade) e, com várias stories em paralelo, cada uma relê o arquivo e aplica só o que aprendeu: uma não apaga a outra ([ADR 0033](../adr/0033-estabilidade-para-uso-continuo.md)).

## No mock

```powershell
npm run zeus -- PROJ-101          # 1ª: nova (possível PROJ-88) · 2ª: recorrente, mesmo erro já visto
npm run mnemosine -- ligar PROJ-T3 PROJ-88
npm run zeus -- PROJ-101          # conhecida: mesmo erro do bug PROJ-88
$env:MOCK_BUGS="bloque=PROJ-88"   # (antes do npm run mock) liga o PROJ-88 ao caso no "Zephyr"
```

O mock tem o PROJ-88 (bug aberto) e o PROJ-89 (bug concluído, que nunca é sugerido).
