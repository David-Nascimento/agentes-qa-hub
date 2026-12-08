# 0009 · Coworking em cenas, 10 agentes por andar

- **Status:** Aceito
- **Data:** 2026-12-08
- **Complementa:** ADR 0008 (painel somente leitura)

## Contexto

O primeiro painel tinha uma sala fixa por agente (quatro, numa grade 2×2). Um agente novo não aparecia, e os eventos só mudavam o estado de cada sala, sem mostrar a passagem de trabalho de um agente para outro.

## Decisão

- Um coworking aberto, com uma mesa por agente. As mesas se distribuem conforme a quantidade (2, 3 ou 4 colunas).
- **Até 10 agentes por andar.** Do 11º em diante, o agente vai para o andar de cima, com outro ambiente (Laboratório, Terraço; depois os temas se repetem). Limite total de 30.
- As estações das integrações (Jira, Zephyr, Jenkins) e o quadro do fluxo ficam no térreo. Quem está em outro andar desce pelo elevador; papéis entre andares também passam pelo elevador.
- Cada evento vira uma cena curta (andar, falar, entregar). As cenas ficam numa fila; a fila acelera quando os eventos chegam mais rápido que a animação e descarta animação acumulada demais (o estado é sempre aplicado).
- A câmera segue o andar da ação. Os botões de andar só mudam a visão.
- Continua somente leitura: a página só usa `EventSource` (há teste para isso).

## Consequências

- Um agente novo aparece sem mexer no painel: basta emitir eventos com o nome dele.
- O histórico (eventos antigos ao abrir a página) entra sem animação; só os eventos novos viram cena.
- Com a aba escondida, as cenas não são animadas, só o estado é aplicado.
