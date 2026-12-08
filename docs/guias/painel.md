# Guia do painel: o escritório dos agentes

Um escritório em pixel art que mostra, em tempo real, o que cada agente está fazendo.

```powershell
npm run painel        # http://localhost:4848
```

Deixe o painel aberto e rode os agentes em outro terminal (`npm run zeus -- PROJ-101`, `npm run atena -- avaliar PROJ-104`…). Cada passo aparece na hora.

**Demonstração** (dados de exemplo, sem rodar nada, bom para apresentar): `http://localhost:4848/?demo=1`.

## O que aparece

| Onde | O que mostra |
| --- | --- |
| **Laboratório** (Atena) | Nota dos critérios (com barra), quantidade de cenários |
| **Correio do Jira** (Hermes) | Casos novos e reaproveitados (a prateleira enche de pacotes) |
| **Forja Jenkins** (Hefesto) | Build atual, aprovados e reprovados; a fornalha acende durante o build |
| **Sala de comando** (Zeus) | Story atual e as 5 etapas no telão |
| **Placar** | Story, etapa, critérios, cenários, casos, build, aprovados, reprovados |
| **Atividade** | Cada passo de cada agente, com hora |
| **Histórico de stories** | Stories rodadas, com resultado, nota e build |

Cada personagem tem quatro estados:

| Estado | Como aparece | Luz da sala |
| --- | --- | --- |
| Trabalhando | Digitando, código rolando na tela | Amarela |
| Ocioso | Dormindo, "zZ" | Cinza |
| Concluído | Balão com ✓ | Verde |
| Erro ou falha | Balão com "!", camisa piscando, tela vermelha | Vermelha |

## Como funciona

```
agentes (npm run …) ──grava──▶ saida/eventos.jsonl ──lê──▶ npm run painel ──SSE──▶ navegador
```

- Os agentes gravam cada passo como uma linha JSON em `saida/eventos.jsonl` (fora do Git). Os textos passam pela mesma máscara dos logs: **nenhum token chega ao arquivo**.
- O painel só **lê** esse arquivo e envia as novidades ao navegador (Server-Sent Events).
- Desligar os eventos: `$env:EVENTOS="off"` antes de rodar os agentes. Outro arquivo: `EVENTOS_ARQUIVO`. Outra porta: `PAINEL_PORTA`.
- Para começar do zero, apague `saida/eventos.jsonl`.

## Segurança

O painel é **somente leitura** (ADR 0008):

- não chama Jira nem Jenkins e não conhece tokens;
- aceita só `GET` (qualquer outro método recebe 405);
- escuta só em `127.0.0.1` e recusa pedidos que não venham de `localhost` (proteção contra *DNS rebinding*);
- envia cabeçalhos de segurança (Content-Security-Policy, nosniff, no-referrer).

Diferente de painéis que aprovam permissões ou mandam mensagens aos agentes, aqui não existe nenhum caminho do navegador para os agentes.
