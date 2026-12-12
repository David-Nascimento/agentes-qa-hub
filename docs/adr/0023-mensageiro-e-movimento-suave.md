# ADR 0023: um mensageiro, todos nas mesas, e movimento suave

> Personagens arredondados e poses interpoladas substituídos pela [ADR 0035](0035-painel-em-pixel-art.md) (pixel art). O mensageiro, as rotas e o movimento continuam.

- Status: aceito (substitui a "vida no escritório" do ADR 0020 para os outros agentes)
- Data: 2026-12-11

## Contexto

No coworking, todos os agentes levantavam: iam às estações, visitavam colegas, faziam pausa para café e torciam no Jenkins. Com oito personagens andando, a tela ficava confusa e não mostrava o fluxo de trabalho. Os personagens eram formas retas (braços e pernas retangulares) e o movimento era duro: velocidade constante, quinas em ângulo reto, troca de pose num quadro só e teletransporte quando uma cena interrompia outra.

## Decisão

- **Todos trabalham da mesa.** Só o **Hermes**, mensageiro dos deuses, anda: `r.levar(de, para, item)` faz ele ir à mesa de quem entrega, pegar o item na mão e levar até a mesa de quem recebe, seguindo o fluxo (Jira → Atena → Zephyr → Hefesto → Hermes → Zeus). Ordens, avisos e respostas são falas das mesas. Sem o Hermes, o papel voa de mesa em mesa.
- Os outros saem da mesa só em dois casos: a **pausa do café** (sem fluxo rodando e sem incidente aberto, um ou dois por vez) e a **sala de incidente** quando a etapa de alguém falha (quem falhou, o Zeus, a Mnemósine e o Hermes com o relato; a Têmis numa escalada). Na próxima story, todos voltam para a mesa.
- Sem execução, o Hermes também passeia (bebedouro, quadro, papo na mesa de um colega). Depois das entregas ele volta para a mesa (`voltaDoMensageiro`).
- **Movimento suave:** curvas nas quinas do caminho do A* (raio até 8, menor que a folga de 8 do A*, então nenhum trajeto atravessa obstáculo: 0 de 992); aceleração e freada; giro gradual; fase dos passos pela distância andada; um trajeto novo sai do ponto atual (`rotaDoPonto`).
- **Personagens arredondados:** gradientes de luz e sombra, contorno suave, braços e pernas em dois segmentos com `lineCap: round`, poses interpoladas por suavização exponencial (`animar`).

## Consequências

- A tela conta o fluxo: quem anda é sempre a demanda indo para a próxima etapa.
- As cenas ficam um pouco mais longas (o Hermes precisa andar); a fila de cenas já acelera quando acumula.
- Teste estático garante que, nas cenas do fluxo, `r.andar` só move o mensageiro; as exceções são `erro`, `escalada` e a volta para a mesa em `fluxo_inicio`.
