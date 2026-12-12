# ADR 0035: Painel em pixel art e quadro da esteira fora da parede

- Status: aceito
- Data: 2026-12-12
- Substitui: o desenho vetorial da [ADR 0020](0020-coworking-2-5d.md) e os personagens arredondados com poses interpoladas da [ADR 0023](0023-mensageiro-e-movimento-suave.md). O mensageiro, as rotas e o movimento (curvas, aceleração, passos pela distância) continuam como estão.

## Contexto

- O visual do coworking era vetorial e liso. O Habblaud, um escritório virtual em pixel art com licença MIT (avaliado na [ADR 0008](0008-painel-somente-leitura.md) e descartado como painel por aprovar permissões pelo navegador), mostrou personagens e ambientação que funcionam melhor, inclusive de longe. A ideia era aproximar o visual sem perder o que o painel já tem: a planta isométrica, uma sala por agente, os andares, o placar, a atividade e o histórico.
- O "Quadro do Zeus" era desenhado na parede do fundo, inclinado na perspectiva e com letra de 6 a 8 pixels. No telão, quase não se lia.

## Decisão

1. **A cena é pixel art.** Ela é desenhada pixel a pixel num buffer pequeno, com cerca de 480 pixels de largura, e ampliada por um número inteiro, sem suavizar, para todos os pixels ficarem quadrados e iguais. A planta (640 × 400), as rotas (A*), as cenas e os eventos não mudaram: só o desenho.
2. **Os personagens são chibi de 16 × 24.** Cada agente tem o traço dele, de frente e de costas. As poses têm poucos quadros: digitar, beber café, olhar o celular, alongar, dormir, comemorar, andar, carregar o que leva e levantar a mão (a Têmis, enquanto alguma story espera aprovação). De noite, eles ficam um pouco mais iluminados que o cenário.
3. **Mobília miúda.**
   - Cada sala tem uma planta num canto e uma estante baixa no outro. As duas entram nos obstáculos do A*.
   - O tapete de cada sala é na cor do agente, e cada um tem o seu objeto na mesa.
   - No escritório, ficam as estantes com livros, o mural de post-its, as janelas com a cidade e o rack do Jenkins com luzinhas.
4. **A luz da noite é feita em pixels.**
   - As poças de luz das luminárias usam pontilhado (Bayer 4 × 4) e são calculadas uma vez por andar, junto com a camada guardada (paredes, piso, tapetes, janelas, estantes).
   - A cada quadro, só três luzes são recalculadas: o brilho de quem trabalha, a forja do Jenkins e o giroflex.
5. **O texto continua nítido.** Etiquetas, placas, plaquinhas com o nome, balões e ícones são desenhados por cima da arte, na fonte do painel. As letras em pixel (3 × 5) ficam só no que é pequeno e faz parte da cena, como o andar no elevador e a tela da sala de incidente.
6. **O quadro da esteira sai da parede.**
   - Ele vira um cartão em HTML no canto de cima à direita do escritório, em cima da parede do fundo, que é o maior espaço livre. O cartão do agente abre no canto da esquerda.
   - Mostra as 5 etapas da story em foco, o tempo de cada uma, o status, o gargalo e o resultado. As outras stories em andamento aparecem numa linha cada, e o cartão do incidente fica logo abaixo.
   - O cartão só mostra: os cliques passam para o escritório, e o texto da story entra como `textContent`. A regra de cada etapa (`estadoDaEtapa`) fica no `estado.js`, sem tela.
   - Na parede fica um quadro com 5 luzes, uma por etapa.
7. **`pixel.js` só tem ferramentas:** buffer, cores, formas isométricas, letras e luz. Ele não sabe de agentes nem de eventos. Não entrou nenhuma dependência nova, e nenhum código ou desenho do outro projeto foi copiado.

## Consequências

- O escritório tem mais identidade e se lê melhor de longe. O buffer pequeno e a camada guardada mantêm 60 quadros por segundo nos testes, com 4 a 24 agentes.
- Como a ampliação é sempre inteira, a arte varia um pouco de tamanho conforme a tela (de cerca de 380 a 600 pixels de largura). Em telas estreitas (até 760 px), o quadro da esteira e o incidente vão para baixo do escritório.
- Os testes cobrem:
  - as ferramentas de pixel art (cores, formas, letras e luz), rodando fora do navegador;
  - os bonecos: cada pose de cada agente cabe em 16 × 24 e, sentado, nada aparece abaixo da mesa;
  - a regra das etapas do quadro;
  - a mobília nova nos obstáculos. O teste de rotas segue garantindo que nenhum caminho atravessa móveis.
