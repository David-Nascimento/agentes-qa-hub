# Guia do painel: o coworking dos agentes

Um coworking em pixel art isométrico que mostra, em tempo real, os agentes trabalhando, conversando e passando o trabalho de um para o outro. Cada agente é um personagem chibi com traço próprio: o Zeus de barba branca, a Atena de elmo com crista, o Hermes com o capacete alado, o Hefesto de barba e óculos de forja, o Argos com a faixa cheia de olhos, a Têmis vendada, a Íris com o arco-íris, a Mnemósine de coque e óculos, o Jano com a faixa dourada, a Héstia, guardiã do escritório, com a presilha de chama, o Eco com a coroa de folhas e o megafone na mesa o Cairós com o topete do momento certo e um mini quadro na mesa e o Talos, o gigante de bronze, com o aro rebitado e, de costas, a veia única do mito. É noite no escritório: piso de madeira, luz quente das luminárias e uma sala para cada agente, com tapete na cor dele, planta, estante e etiqueta de ocupação. Decisões: [ADR 0020](../adr/0020-coworking-2-5d.md), [ADR 0021](../adr/0021-noite-no-escritorio.md) e [ADR 0035](../adr/0035-painel-em-pixel-art.md) (pixel art e quadro da esteira).

```powershell
npm run painel        # http://localhost:4848
```

Deixe o painel aberto e rode os agentes em outro terminal (`npm run zeus -- PROJ-101`, `npm run atena -- avaliar PROJ-104`…). Cada evento vira uma cena. Com o escritório (`npm run escritorio`), o painel já sobe junto e a caixa **Fila do escritório · Héstia** mostra os pedidos ([guia do escritório](escritorio.md)).

**Demonstração** (dados de exemplo, sem rodar nada): `http://localhost:4848/?demo=1`. Com mais agentes, para ver os andares: `?demo=1&agentes=14`.

![Coworking dos agentes em ação](../img/coworking.gif)

## O ambiente

![Coworking completo, com atividade, monitoramento e histórico](../img/painel-completo.png)

| Onde | O que é |
| --- | --- |
| **Salas** | Uma por agente, com divisória baixa de vidro, porta na frente, tapete na cor do agente, uma planta num canto e uma estante baixa no outro. A etiqueta flutuante diz o nome da sala e quantos estão dentro: **ORQUESTRADOR** (Zeus), **CENÁRIOS** (Atena), **INTEGRAÇÕES** (Hermes), **OFICINA** (Hefesto), **VIGIA** (Argos), **SUPERVISÃO** (Têmis), **CAMADAS** (Íris), **MEMÓRIA** (Mnemósine). "0/1" quando o dono saiu, "2/1" numa visita; o ponto fica verde quando ele trabalha, vermelho no erro e âmbar quando está só presente |
| **Luz** | Poças quentes das luminárias e das salas, em pontilhado de pixel art; o notebook de quem trabalha ilumina a mesa na cor do agente |
| **Mesas** | Uma por agente, com o nome na frente e o objeto dele (livros da Atena, bigorna do Hefesto, fichário da Mnemósine…). O notebook brilha na cor do agente enquanto ele trabalha |
| **Quadro da esteira** (canto de cima à direita) | A story em foco, as 5 etapas com o tempo de cada uma, o status, o gargalo e o resultado; as outras stories em andamento, uma linha cada. Texto reto e legível, por cima do escritório |
| **Quadro de luzes** (parede do fundo) | Uma luz por etapa da story em foco: verde feita, amarela agora, laranja parada, vermelha com erro |
| **Quiosque do Jira** | Onde o Hermes busca a story |
| **Arquivo do Zephyr** | Onde os casos são guardados; a gaveta acende a cada caso criado |
| **Rack do Jenkins** | Os LEDs piscam e a forja acende, com faíscas, durante o build; a luz de baixo fica verde ou vermelha no fim |
| **Sala de incidente** | Sala de vidro ao lado do Jenkins, com placa "livre" ou "em uso", tela com o erro e giroflex |
| **Elevador** | Leva o Hermes e os papéis entre os andares |
| **Telão do Argos** (parede, ao lado da janela) | Uma luz por pipeline: verde passou, vermelha falhou, amarela rodando |
| **Monitoramento · Argos** (abaixo) | Pipelines do Jenkins e do GitHub e cenários mais lentos, da última consulta do Argos ([guia](argos.md)) |
| **Café, bebedouro, quadro e plantas** | Pausa do café dos colegas e passeios do Hermes quando não há entregas (abaixo) |
| **Janelas** | O céu segue a hora do dia: azul, fim de tarde ou noite com estrelas |
| **Placar, Atividade e Histórico** | Abaixo do coworking |

## Cada evento vira uma cena

| Evento | Cena |
| --- | --- |
| `fluxo_inicio` | Quem estava na sala de incidente volta para a mesa (a sala continua em uso até a resolução); todos levantam a cabeça e o Zeus anuncia a story |
| `etapa` | O Zeus fala a ordem e o agente da vez responde da mesa. Na etapa do Jira ou do Zephyr, o Hermes vai até a estação |
| `story` | O Hermes pega o envelope no Jira, leva até a mesa da Atena e entrega na mão |
| `avaliacao` | A Atena fala a nota; com critério vago, avisa o Zeus, que responde da mesa dele |
| `cenarios` | O Hermes vai à mesa da Atena buscar os cartões dos cenários |
| log `Caso … criado` | O cartão voa da mão do Hermes para o arquivo do Zephyr |
| `casos` | O Hermes leva a caixa de casos ao Hefesto |
| `plano` (Íris) | A Íris diz as camadas; o Hermes leva o plano ao Hefesto |
| `build` | O Hefesto fala o resultado; o Hermes busca o relatório na mesa dele |
| log `… → Pass/Fail` | O Hermes fala cada resultado (verde ou vermelho) |
| `triagem` (Mnemósine) | A Mnemósine fala o que é novo e o que já se sabe; o Hermes leva a triagem ao Zeus |
| `fluxo_fim` | O Hermes entrega o relatório ao Zeus, que anuncia o resultado; sem falhas, todos comemoram sentados, de braços para cima |
| `erro` | O agente fala o motivo e entrega o relato ao Hermes; o agente, o Zeus, a Mnemósine e o Hermes se reúnem na sala de incidente, onde o relato vai para a mesa de reunião. Com outra story rodando, só o relato vai: o time segue nas mesas |
| incidente resolvido | O Zeus anuncia "Incidente da PROJ-105 resolvido ✓" e a Têmis diz como (outra story passou da etapa, o Argos viu o job voltar ou alguém rodou `temis -- resolver`); quem estava na sala comemora e volta para a mesa |
| `revisao` (Têmis) | A Têmis libera a gravação ("pode gravar") ou barra antes do Zephyr, da mesa dela |
| `aguardando_aprovacao` / `aprovacao` (Têmis) | A Têmis pede `npm run temis -- aprovar`; depois anuncia quem aprovou |
| `prazo` / `lenta` (Têmis) | A Têmis chama o agente atrasado pelo nome; ele responde da mesa |
| `tentativa` (Têmis) | A Têmis avisa a nova tentativa: "Jira HTTP 503: tento de novo (2/3)" |
| `escalada` (Têmis) | A Têmis entra na sala de incidente e diz o que fazer; o cartão do incidente ganha a orientação |
| `pedido` (Héstia) | A Héstia recebe o pedido na RECEPÇÃO; quando ele começa, o Hermes leva o envelope ao Zeus |
| `comparacao` (Talos) | O Talos anuncia "#5 → #6: 1 regressão(ões)!" e fica preocupado; sem mudança, "Nada quebrou desde a base" |
| `quadro` (Cairós) | O Cairós anuncia "PROJ-101 em \"Em teste\"!" e o pedido segue para a Héstia |
| `incidente_aberto` / `incidente_resolvido` (Têmis) | A sala de incidente acende e apaga pela decisão da Têmis (o painel não decide) |
| `bug` (Mnemósine) | A Mnemósine avisa o bug aberto e o Hermes leva ao Jira |
| `aviso` (Eco) | O Eco diz por onde avisou ("Avisei no teams"); com falha, fala em vermelho |
| `monitor` (Argos) | O Argos resume a consulta: "3/3 pipelines ok" |
| `alerta` (Argos) | O Argos fala o alerta; o Hermes leva o aviso a quem precisa saber: build do Jenkins → Hefesto, cenário → Atena, GitHub e fontes → Zeus |

Sem o Hermes (um conjunto de agentes sem ele), os papéis voam de mesa em mesa como antes.

Cada um pisca no seu ritmo, digita batendo as mãos no teclado e, depois de um build longo (2 min ou mais), estica os braços. Enquanto alguma story espera aprovação, a Têmis fica com a mão levantada. À noite, as janelas mostram a cidade com as janelas acesas; as mesas têm caneca (com fumaça enquanto o agente trabalha) e algumas, uma plantinha.

No dia a dia, a **lista lateral** à esquerda mostra todos os agentes com papel, andar e situação na hora; clicar num nome abre o cartão dele e leva ao andar onde ele senta (no modo TV a lista some). A **lista da direita** mostra os **subagentes**, agrupados pelo titular ([ADR 0039](../adr/0039-subagentes.md)): eles não se misturam com os agentes. Os titulares com subagentes (Atena e Hermes) ficam no **andar das equipes**, o último, com mesa maior e, na frente, a fileira de mesas menores dos subagentes num tapete na cor do titular. O subagente que trabalha acende a mesa dele e fala no balão (o Autólico avisa o caso criado, o Eudoro o resultado gravado). Também dá para **clicar num agente** no escritório (o cartão abre no canto de cima à esquerda) para ver o que ele faz, o que fez nas últimas 4 horas, a última falha e o comando útil (o painel só mostra o comando; quem roda é você). Com várias stories, use **Ver só a story** no placar.

Para ler de longe: o balão de fala traz o ícone do assunto e o tempo da etapa; o Hermes deixa um rastro tracejado do caminho que vai fazer; a sala de quem trabalha fica acesa na cor dele e a de quem está ocioso, na penumbra; e a linha do tempo embaixo do escritório mostra as 5 etapas da story em foco, com o tempo de cada uma, a etapa atual e o gargalo.

As expressões seguem o que acontece: atento no dia a dia, feliz (olhos sorrindo, boca aberta) quando a etapa termina bem e preocupado (sobrancelhas erguidas) no erro. O nome da sala de incidente fica numa placa em cima da mesa de reunião: verde quando livre, vermelha quando em uso. Os caminhos nunca atravessam mesas, divisórias ou móveis; um teste cobre escritórios de 4 a 24 agentes.

Os eventos chegam mais rápido que as cenas (o mock termina em segundos). Por isso as cenas ficam numa fila, que acelera quando acumula: o placar e o histórico mostram sempre o estado da cena em andamento.

## Mais agentes: andares

- Cada sala comporta **10 agentes**. Do 11º em diante, o agente vai para o **1º andar · Laboratório**; do 21º, para o **2º andar · Terraço** (limite de 30). O Cairós, o Eco e o Talos, 11º a 13º, já ficam no Laboratório.
- Jira, Zephyr, Jenkins e o quadro ficam no térreo: quem está em cima desce de elevador quando é chamado e volta para a mesa no fim. Bilhetes e relatórios entre andares também vão pelo elevador.
- **Seguir a ação** (ligado por padrão) mostra o andar onde a cena está acontecendo. Clicar num andar fixa a visão nele; um ponto amarelo no botão indica atividade em outro andar.
- Um agente novo aparece sozinho: basta que os eventos tragam o nome dele (até 20 letras).

![Laboratório no 1º andar](../img/painel-andares.png)

## Cronômetro e gargalo

Cada etapa do quadro da esteira mostra quanto durou (a etapa aberta conta ao vivo). Quando há duas ou mais etapas fechadas, a mais demorada ganha moldura laranja e o resumo diz quanto ela pesou no total, por exemplo **gargalo: build 31%**. O placar tem um chip **Gargalo** e cada linha do histórico guarda o gargalo daquela story.

![Quadro com o tempo de cada etapa e o gargalo no build](../img/painel-gargalo.png)

## Um mensageiro, todos nas mesas

Cada agente fica na sua mesa e trabalha dali (ADR 0023). **No fluxo, só o Hermes, o mensageiro, anda**: busca a demanda na mesa de quem a terminou e leva até a mesa de quem faz a próxima etapa, seguindo o fluxo (Jira → Atena → Zephyr → Hefesto → Hermes → Zeus).

Os outros só saem da mesa em dois casos:

- **Pausa do café:** sem fluxo rodando, de vez em quando um colega (às vezes dois, conversando) vai ao café e volta. Se chega um evento, ele volta andando para a mesa. Depois de uma falha, ninguém sai para o café até a próxima story.
- **Sala de incidente:** quando a etapa de alguém falha, ele, o Zeus e a Mnemósine se reúnem na sala de incidente, e o Hermes leva o relato até a mesa de reunião. Numa escalada, a Têmis entra também. Na próxima story, todos voltam para a mesa.

- **Na mesa**, cada um tem seu ritmo: digita quando trabalha e, quando não, toma um gole de café, se alonga ou olha o celular, sem levantar. Quem fica ocioso por 20 s cochila (o Argos nunca dorme). Quando o Hermes passa perto, os colegas viram o olhar para ele.
- **Sem execução**, de vez em quando o Hermes passa no bebedouro, no quadro ou na mesa de um colega para um papo rápido, e volta para a mesa dele. Um evento novo interrompe o passeio: ele segue de onde está para a entrega.
- **Depois das entregas**, ele volta para a mesa andando, de onde estiver, sem sumir.
- **Quando um fluxo termina bem**, todo mundo comemora sentado, de braços para cima.

### Movimento suave

- O caminho é calculado (A*): sai pela porta da sala, anda pelo corredor e entra pela porta da outra, desviando de mesas, estantes, luminárias, móveis e do vidro da sala de incidente. Cada quina vira uma curva curta, sem sair do corredor livre.
- O Hermes acelera na saída, freia na chegada e vira aos poucos. Os passos seguem a distância andada (as pernas não "patinam") e o corpo sobe e desce a cada passo. Indo para o fundo da sala, aparece de costas, com o que carrega escondido na frente dele.
- Os personagens são pixel art (16 × 24 pixels, ADR 0035): olhos com brilho, bochechas e boca que muda com o humor (sorri no sucesso, fica preocupada no erro, com gota de suor); de costas, aparece o cabelo (ou o elmo, o coque, a careca do Cairós). Cada pose tem poucos quadros, trocados no ritmo dela, como nos jogos de pixel art.
- A cena é desenhada num buffer pequeno e ampliada por um número inteiro, sem suavizar; o texto (etiquetas, balões, placas) fica nítido por cima. Os papéis voam com aceleração e freada.

## Sala de incidente

Quando uma etapa falha (evento `erro`), o agente que falhou diz o motivo resumido e entrega o relato ao Hermes. Ele, o Zeus e a Mnemósine vão para a sala de incidente, e o Hermes leva o relato até a mesa de reunião. O Zeus pergunta o que houve e a Mnemósine diz que vai ver se o erro já apareceu antes. A sala acende: piso avermelhado, giroflex girando, placa **INCIDENTE · EM USO** e a tela de vidro com agente e erro; no quadro, a etapa fica vermelha e o status vira "ERRO · SALA DE INCIDENTE". Um cartão no canto de cima à direita, logo abaixo do quadro da esteira, mostra story, etapa, agente, motivo e horário (o botão **Fechar** só esconde o cartão). A sala fica em uso **até a resolução**, não só até a próxima story: um erro de ambiente (token, endereço, sistema fora) fecha quando qualquer story passa da etapa que falhou; um erro de dados, quando a própria story passa. O Argos vendo o job voltar a passar e `npm run temis -- resolver [STORY]` também fecham. O cartão diz há quanto tempo o incidente está aberto e como ele fecha; **Fechar** só esconde o cartão. Com mais de um incidente, o cartão mostra o mais recente e "+N aberto(s)". Na próxima story, quem estava na reunião volta para a mesa, e a sala continua acesa se o problema não foi resolvido ([guia da Têmis](temis.md#o-incidente-fica-aberto-até-a-resolução)). Quem abre e fecha é a Têmis, no back: o painel acende a sala no `incidente_aberto` e apaga no `incidente_resolvido`; ao abrir a página, recebe do banco os incidentes que ainda estão abertos (ADR 0028).

## Várias stories ao mesmo tempo

O painel guarda um fluxo por story: o quadro da esteira mostra a que acabou de andar e, embaixo, as outras em andamento, uma linha cada (com cinco pontos, um por etapa). O que o Hermes leva ganha uma etiqueta com a story. Veja o [guia de várias stories](varias-stories.md). O histórico registra a story como "erro na etapa N".

![Sala de incidente depois do 401 no Jenkins](../img/sala-incidente.png)

## Replay de uma story

Cada linha do histórico tem **▶ Rever**. O replay limpa a visão e reapresenta só os eventos daquela story, do `fluxo_inicio` ao fim (ou ao erro), com as mesmas cenas:

- **Pausar/Continuar**, velocidade **1x, 2x, 4x** e uma **barra** para pular para qualquer ponto;
- enquanto o replay roda, os eventos ao vivo ficam guardados; **Sair do replay** volta ao estado atual e aplica o que chegou nesse meio tempo;
- o replay usa os eventos já recebidos pela página (o histórico de `saida/eventos.jsonl` mais o que chegou ao vivo). Não lê nem grava nada no servidor.

![Replay da PROJ-105 com a barra de controle](../img/painel-replay.png)

## Modo TV

Abra `http://localhost:4848/?tv=1` (ou `?demo=1&tv=1`) no telão do time:

- esconde rodapé e painéis laterais, aumenta o placar e ajusta o escritório à altura da tela;
- uma legenda grande diz o que está acontecendo agora (vermelha durante um incidente);
- sem atividade, troca de andar sozinha a cada 12 s; o botão **Tela cheia** usa o modo de tela cheia do navegador.

![Modo TV durante um incidente](../img/painel-tv.png)

## Estados de cada agente

| Estado | Como aparece |
| --- | --- |
| Trabalhando | Digitando, com o notebook brilhando na cor do agente |
| Parado durante um fluxo | Sentado, acordado |
| Ocioso (sem fluxo há 20 s) | Dormindo, "zZ" |
| Parado, sem fluxo | Gole de café, alongamento ou celular, cada um no seu ritmo |
| Concluído | Ícone ✓ verde |
| Erro ou falha | Ícone "!", camisa piscando, gota de suor e notebook vermelho |

## Como funciona

```
agentes (npm run …) ──grava──▶ banco saida/agentes.db (tabela eventos) ──lê──▶ painel/servidor.js ──SSE──▶ painel/web
                    └─grava──▶ saida/eventos.jsonl (cópia, para o relatório do dia)
```

- Os agentes gravam cada passo no banco do escritório e, também, como uma linha JSON em `saida/eventos.jsonl` (os dois fora do Git). Os textos passam pela mesma máscara dos logs: **nenhum token chega ao banco nem ao arquivo**.
- **Back** (`src/painel/servidor.js`): abre o banco **só para leitura** (sem banco, lê o `.jsonl`), entrega os arquivos de `web/` e envia as novidades ao navegador (Server-Sent Events).
- **Front** (`src/painel/web/`): `index.html`, `estilo.css` e nove scripts por assunto (`base`, `estado`, `interface`, `planta`, `cenas`, `pixel`, `desenho`, `personagens`, `principal`). O `pixel.js` só tem as ferramentas de pixel art (buffer, formas, letras, luz). O front só desenha o que os eventos dizem; quem decide é o back (ADR 0027).
- Desligar os eventos: `$env:EVENTOS="off"` (arquivo) e `$env:BANCO="off"` (banco). Outro banco: `BANCO_ARQUIVO`. Outra porta: `PAINEL_PORTA`. Em container: `PAINEL_HOST=0.0.0.0` com a porta publicada em `127.0.0.1` ([guia do Docker](docker.md)).
- Para começar do zero, apague `saida/agentes.db` e `saida/eventos.jsonl` com o escritório fechado.
- **Escritório reiniciado com o painel aberto:** a página reconecta sozinha e remonta a visão a partir do histórico, sem nada em dobro.
- **Porta ocupada:** o `npm run painel` diz qual porta e como trocar; o `npm run escritorio` segue sem painel.

## Segurança

O painel é **somente leitura** (ADR 0008):

- não chama Jira nem Jenkins e não conhece tokens;
- aceita só `GET` (qualquer outro método recebe 405);
- escuta só em `127.0.0.1` e recusa pedidos que não venham de `localhost` (proteção contra *DNS rebinding*);
- envia cabeçalhos de segurança (Content-Security-Policy sem script embutido, nosniff, no-referrer);
- entrega só arquivos de `web/` com extensão `.html`, `.js` ou `.css` (nada de `..`) e abre o banco só para leitura.

Diferente de painéis que aprovam permissões ou mandam mensagens aos agentes, aqui não existe nenhum caminho do navegador para os agentes. Os botões de andar só mudam a visão. Um teste garante que a página não tem `fetch`, formulário nem WebSocket (ADR 0009).
