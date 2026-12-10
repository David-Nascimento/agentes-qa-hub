# ADR 0021: noite no escritório, com uma sala por agente

- **Status:** Aceito
- **Data:** 2026-12-10
- **Relacionados:** [ADR 0020](0020-coworking-2-5d.md)

## Contexto

O coworking 2.5D claro mostrava bem as cenas, mas parecia uma planta baixa: mesas soltas num piso liso. A referência que agradou foi um escritório noturno, com piso de madeira, luz quente das luminárias e uma sala por função com etiqueta de ocupação ("OFICINA 2/2").

## Decisão

1. **Clima noturno:** fundo escuro, piso de tábuas (emendas desencontradas e tons variados), poças de luz quente das luminárias e do centro de cada sala, monitores que iluminam a mesa de quem trabalha e uma vinheta nas bordas. A página em volta também fica escura.
2. **Uma sala por agente**, com divisória baixa de vidro, porta na frente e etiqueta com nome da sala e ocupação: ORQUESTRADOR (Zeus), CENÁRIOS (Atena), INTEGRAÇÕES (Hermes), OFICINA (Hefesto), VIGIA (Argos), SUPERVISÃO (Têmis), CAMADAS (Íris), MEMÓRIA (Mnemósine); agentes novos usam o próprio nome. A ocupação conta quem está dentro da sala agora (0/1 quando o dono saiu, 2/1 numa visita), e o ponto da etiqueta mostra o estado do dono.
3. **Mais objetos de cena:** estantes com livros, luminárias de chão e áreas com nome (INFRA, LOUNGE). Os personagens continuam vetoriais, com o traço de cada agente.
4. **Tudo que tem parede bloqueia o caminho:** divisórias (menos a porta), estantes e luminárias entram nos obstáculos do A*. A grade ficou com 4 unidades e folga de 2, para caber o assento entre a cadeira e a mesa, e o A* usa um heap.
5. **Desenho em camadas:** paredes, piso, tapetes e poças de luz são desenhados uma vez numa camada guardada (refeita só quando muda o andar, o número de agentes ou o tamanho); a cada quadro entram só o que se mexe.

## Consequências

- O painel parece um escritório de verdade à noite, e dá para ver de longe quem está na sala e quem saiu.
- Os trajetos ficam realistas: sair pela porta, andar pelo corredor e entrar pela porta do outro. Em 992 trajetos entre todos os lugares do térreo, nenhum atravessa parede ou móvel.
- Continua somente leitura e sem dependências.
