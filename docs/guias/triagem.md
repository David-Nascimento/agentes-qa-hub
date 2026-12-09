# Guia da triagem das falhas

Toda falha sai do Zeus com um **tipo**, para você saber o que olhar primeiro. Decisão técnica: [ADR 0015](../adr/0015-triagem-das-falhas.md).

| Tipo | Quando | O que fazer |
| --- | --- | --- |
| 🆕 **nova** | Passava na execução anterior (ou é a primeira) | Olhar primeiro: algo quebrou agora |
| 🔁 **recorrente** | Já falhava antes e não tem bug aberto | Abrir um bug |
| 📌 **conhecida** | Tem bug aberto ligado ao caso no Zephyr | Acompanhar o bug |
| 🎲 **instável** | Alternou 3 vezes ou mais entre passar e falhar nas últimas 6 execuções | Tratar como teste flaky |
| ✅ voltou | Passou depois de falhar | Confirmar a correção (e fechar o bug) |

A ordem de decisão é: bug aberto → instável → recorrente → nova.

![O Hefesto avisa o Zeus da falha nova; o placar e a atividade mostram a triagem](../img/triagem.png)

## Onde aparece

- **Terminal:** `Triagem: PROJ-T3 nova · PROJ-T4 conhecida (PROJ-88)` e `Pronto: 3 ok, 2 falha (1 nova, 1 conhecida)`.
- **`saida/<STORY>/resumo.md`:** cada falha com o tipo e uma tabela "Triagem das falhas", com as novas primeiro.
- **Comentário do resultado no Zephyr:** `karate-api-tests #12 — [falha nova] Esperava a conta bloqueada…`.
- **Painel:** o Hefesto vai até o Zeus e avisa ("Falha nova: PROJ-T3!"); o placar mostra `1 · 1 nova` e o histórico guarda a contagem.
- **Argos:** o alerta de build com falha diz o tipo, pelo histórico que ele mesmo guarda: `#6 terminou FAILURE · 1 cenário(s) falharam (1 nova): "PROJ-T902 Senha inválida"`.

## De onde vem o histórico

- `saida/historico/cenarios.json`: cada execução do Zeus (status, execução e data), até 20 por cenário. O cenário é encontrado pela chave **ou pelo nome**, porque sem o `.feature` revisado cada execução cria casos novos.
- `saida/argos/estado.json`: os builds que o Argos viu (inclusive os noturnos que ninguém rodou pelo Zeus). Uma execução vista pelos dois conta uma vez só. O que o Argos lê do Zephyr fica de fora: quase sempre é o próprio resultado que o Zeus gravou.
- `DRY_RUN` não grava histórico.

## Bug conhecido

A triagem lê, só para os casos que falharam, as issues ligadas ao caso no Zephyr (`issueLinks`) e o status de cada uma no Jira. Bug com status na categoria **Concluído** não conta. Para uma falha virar "conhecida", ligue o bug ao caso de teste no Zephyr (aba de issues do caso).

Se o Zephyr não responder, a triagem segue sem essa informação e o fluxo não para.

## No mock

```powershell
$env:MOCK_BUGS="bloque=PROJ-88"; npm run mock    # liga o bug PROJ-88 (aberto) ao caso "…bloqueada…"
npm run zeus -- PROJ-101                         # 1ª: nova · 2ª: recorrente · com MOCK_BUGS: conhecida
```

O mock também tem o PROJ-89, um bug concluído, para conferir que ele não conta.
