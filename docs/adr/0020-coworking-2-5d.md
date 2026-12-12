# ADR 0020: coworking em 2.5D, com vida no escritório e sala de incidente

> Desenho vetorial substituído pela [ADR 0035](0035-painel-em-pixel-art.md) (pixel art). A planta, as salas e a sala de incidente continuam.

- **Status:** Aceito; a "vida no escritório" (todos passeando) foi trocada pelo ADR 0023 (só o Hermes anda no fluxo; os outros saem para o café e para a sala de incidente)
- **Data:** 2026-12-10
- **Relacionados:** [ADR 0008](0008-painel-somente-leitura.md), [ADR 0009](0009-coworking-com-andares.md)

## Contexto

O painel em pixel art mostrava as cenas do fluxo, mas os personagens só se mexiam quando chegava um evento. Fora disso a sala ficava parada, e os oito personagens se pareciam: mudava a cor da camisa. A sala de incidente era uma mesa de reunião que piscava.

Três direções visuais foram comparadas (estúdio isométrico, Olimpo moderno e sala de controle). A escolhida foi o estúdio isométrico, com mais movimento.

## Decisão

1. **Só o desenho muda.** A lógica continua na planta de 640 × 400: mesas, estações, rotas, andares, elevador e cenas. O desenho projeta a planta em 2.5D (`P(x, y, z)`) e ordena tudo pela profundidade (`x + y`).
2. **Personagens vetoriais com traço próprio**, para ninguém depender da cor: barba branca (Zeus), elmo com crista (Atena), capacete alado (Hermes), barba e óculos de forja (Hefesto), faixa com olhos (Argos), venda (Têmis), arco-íris (Íris), coque e óculos (Mnemósine). Agentes novos ganham cabelo e cores do nome.
3. **Postura pelo estado**: andando (pernas, balanço, de costas quando vai para o fundo), digitando, cochilando, comemorando, e na mesa um ciclo próprio de café, alongamento e celular.
4. **Vida no escritório**: sem fluxo, um agente livre por vez faz algo (café, visita, sofá, bebedouro, quadro). Durante o build, até dois vão torcer perto do Jenkins; eventos leves (log, nova tentativa) não os interrompem. Na interrupção, quem passeava volta andando, em vez de ser teletransportado.
5. **Sala de incidente** própria, de vidro, com placa livre/em uso, tela com o erro, giroflex e piso avermelhado. A Mnemósine entra junto no incidente.
6. **Caminhos com A\*** numa grade de 6 unidades do piso, com os móveis como obstáculos e o caminho esticado por linha de visão; na mesa, entra e sai pela lateral mais perto do destino.
7. **Continua somente leitura**: nenhuma rota, requisição ou API nova. A página segue só com `EventSource`.

## Consequências

- O painel parece um escritório em uso mesmo sem execução, e cada agente é reconhecido pelo traço.
- O desenho ficou maior que o de pixel art, mas roda num único `canvas`, sem imagens nem dependências.
- As cenas antigas continuam valendo; os testes de leitura do painel não mudaram.
