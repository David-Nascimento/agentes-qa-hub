# Guia do painel: o coworking dos agentes

Um coworking em 2.5D que mostra, em tempo real, os agentes trabalhando, conversando e passando o trabalho de um para o outro. Cada agente tem um traço próprio: o Zeus de barba branca, a Atena de elmo com crista, o Hermes com o capacete alado, o Hefesto de barba e óculos de forja, o Argos com a faixa cheia de olhos, a Têmis vendada, a Íris com o arco-íris e a Mnemósine de coque e óculos. É noite no escritório: piso de madeira, luz quente das luminárias e uma sala para cada agente, com etiqueta de ocupação. Decisões: [ADR 0020](../adr/0020-coworking-2-5d.md) e [ADR 0021](../adr/0021-noite-no-escritorio.md).

```powershell
npm run painel        # http://localhost:4848
```

Deixe o painel aberto e rode os agentes em outro terminal (`npm run zeus -- PROJ-101`, `npm run atena -- avaliar PROJ-104`…). Cada evento vira uma cena.

**Demonstração** (dados de exemplo, sem rodar nada): `http://localhost:4848/?demo=1`. Com mais agentes, para ver os andares: `?demo=1&agentes=14`.

![Coworking dos agentes em ação](../img/coworking.gif)

## O ambiente

![Coworking completo, com atividade, monitoramento e histórico](../img/painel-completo.png)

| Onde | O que é |
| --- | --- |
| **Salas** | Uma por agente, com divisória baixa de vidro e porta na frente. A etiqueta flutuante diz o nome da sala e quantos estão dentro: **ORQUESTRADOR** (Zeus), **CENÁRIOS** (Atena), **INTEGRAÇÕES** (Hermes), **OFICINA** (Hefesto), **VIGIA** (Argos), **SUPERVISÃO** (Têmis), **CAMADAS** (Íris), **MEMÓRIA** (Mnemósine). "0/1" quando o dono saiu, "2/1" numa visita; o ponto fica verde quando ele trabalha, vermelho no erro e âmbar quando está só presente |
| **Luz** | Poças quentes das luminárias e das salas; o monitor de quem trabalha ilumina a mesa |
| **Mesas** | Uma por agente, com o nome na frente e o objeto dele (livros da Atena, bigorna do Hefesto, fichário da Mnemósine…). O notebook brilha na cor do agente enquanto ele trabalha |
| **Quadro do fluxo** (parede) | Story atual, as 5 etapas e o resumo (critérios, cenários, build) |
| **Quiosque do Jira** | Onde o Hermes busca a story |
| **Arquivo do Zephyr** | Onde os casos são guardados; a gaveta acende a cada caso criado |
| **Rack do Jenkins** | Os LEDs piscam e a forja acende, com faíscas, durante o build; a luz de baixo fica verde ou vermelha no fim |
| **Sala de incidente** | Sala de vidro ao lado do Jenkins, com placa "livre" ou "em uso", tela com o erro e giroflex |
| **Elevador** | Leva agentes e papéis entre os andares |
| **Telão do Argos** (parede, ao lado da janela) | Uma luz por pipeline: verde passou, vermelha falhou, amarela rodando |
| **Monitoramento · Argos** (abaixo) | Pipelines do Jenkins e do GitHub e cenários mais lentos, da última consulta do Argos ([guia](argos.md)) |
| **Café, sofá, bebedouro e plantas** | Onde a vida acontece quando nada está rodando (abaixo) |
| **Janelas** | O céu segue a hora do dia: azul, fim de tarde ou noite com estrelas |
| **Placar, Atividade e Histórico** | Abaixo do coworking |

## Cada evento vira uma cena

| Evento | Cena |
| --- | --- |
| `fluxo_inicio` | Todos levantam a cabeça; o Zeus vai ao quadro e anuncia a story |
| `etapa` | O Zeus fala a ordem e joga um bilhete para o agente da vez, que responde e vai para a estação (Jira, Zephyr ou Jenkins) |
| `story` | O Hermes pega o envelope no Jira e leva à Atena |
| `avaliacao` | A Atena fala a nota; com critério vago, vai até o Zeus avisar |
| `cenarios` | Os cartões dos cenários voam da Atena para o Hermes |
| log `Caso … criado` | O cartão entra no arquivo do Zephyr |
| `casos` | O Hermes leva a caixa de casos ao Hefesto |
| `build` | O Hefesto fala o resultado e leva o relatório ao Hermes |
| log `… → Pass/Fail` | O Hermes fala cada resultado (verde ou vermelho) |
| `fluxo_fim` | O Hermes entrega o relatório ao Zeus, que anuncia o resultado; sem falhas, todos comemoram |
| `erro` | O agente fala o motivo e vai com o Zeus para a sala de incidente (mesa de reunião) |
| `revisao` (Têmis) | A Têmis vai ao Hermes e libera a gravação, ou vai ao Zeus e barra antes do Zephyr |
| `aguardando_aprovacao` / `aprovacao` (Têmis) | A Têmis vai ao quadro pedir `npm run temis -- aprovar`; depois anuncia quem aprovou |
| `prazo` / `lenta` (Têmis) | A Têmis vai até o agente atrasado cobrar o prazo |
| `tentativa` (Têmis) | A Têmis avisa a nova tentativa: "Jira HTTP 503: tento de novo (2/3)" |
| `escalada` (Têmis) | A Têmis entra na sala de incidente e diz o que fazer; o cartão do incidente ganha a orientação |
| `monitor` (Argos) | O Argos resume a consulta: "3/3 pipelines ok" |
| `alerta` (Argos) | O Argos fala o alerta e vai até quem precisa saber: build do Jenkins → Hefesto, cenário → Atena, GitHub e fontes → Zeus |

Os eventos chegam mais rápido que as cenas (o mock termina em segundos). Por isso as cenas ficam numa fila, que acelera quando acumula: o placar e o histórico mostram sempre o estado da cena em andamento.

## Mais agentes: andares

- Cada sala comporta **10 agentes**. Do 11º em diante, o agente vai para o **1º andar · Laboratório**; do 21º, para o **2º andar · Terraço** (limite de 30).
- Jira, Zephyr, Jenkins e o quadro ficam no térreo: quem está em cima desce de elevador quando é chamado e volta para a mesa no fim. Bilhetes e relatórios entre andares também vão pelo elevador.
- **Seguir a ação** (ligado por padrão) mostra o andar onde a cena está acontecendo. Clicar num andar fixa a visão nele; um ponto amarelo no botão indica atividade em outro andar.
- Um agente novo aparece sozinho: basta que os eventos tragam o nome dele (até 20 letras).

![Laboratório no 1º andar](../img/painel-andares.png)

## Cronômetro e gargalo

Cada etapa do quadro mostra quanto durou (a etapa aberta conta ao vivo). Quando há duas ou mais etapas fechadas, a mais demorada ganha moldura laranja e o resumo diz quanto ela pesou no total, por exemplo **gargalo: build 31%**. O placar tem um chip **Gargalo** e cada linha do histórico guarda o gargalo daquela story.

![Quadro com o tempo de cada etapa e o gargalo no build](../img/painel-gargalo.png)

## Vida no escritório

Os agentes não ficam parados esperando evento:

- **Sem execução**, a cada 7 a 16 segundos alguém sai da mesa: toma café (sozinho ou em dupla, com conversa), visita um colega, senta no sofá, vai ao bebedouro ou olha o quadro do Zeus e comenta a última story. Nos outros andares tem pingue-pongue e lanches.
- **Na mesa**, cada um tem seu ritmo: digita quando trabalha e, quando não, toma um gole de café, se alonga ou olha o celular. Quem fica ocioso por 20 s cochila (o Argos nunca dorme).
- **Durante o build**, até dois colegas livres vão até o Jenkins torcer ("Vai passar!", "Tô de olho nos logs") e voltam quando ele termina. Logs e novas tentativas não os mandam de volta; o resultado do build sim.
- **Quando um fluxo termina bem**, todo mundo comemora pulando.
- Andando, os personagens balançam e mexem as pernas; indo para o fundo da sala, aparecem de costas. O caminho é calculado (A*): sai pela porta da sala, anda pelo corredor e entra pela porta da outra, desviando de mesas, estantes, luminárias, móveis e do vidro da sala de incidente, que tem duas portas.

Quando um evento chega, quem estava passeando volta andando para a mesa, sem sumir de onde estava.

## Sala de incidente

Quando uma etapa falha (evento `erro`), o agente que falhou diz o motivo resumido e vai com o Zeus para a sala de incidente; a Mnemósine vai junto ver se o erro já apareceu antes. A sala acende: piso avermelhado, giroflex girando, placa **INCIDENTE · EM USO** e a tela de vidro com agente e erro; no quadro, a etapa fica vermelha e o status vira "ERRO · SALA DE INCIDENTE". Um cartão no canto mostra story, etapa, agente, motivo e horário (o botão **Fechar** só esconde o cartão). Na próxima story, todos voltam para a mesa. O histórico registra a story como "erro na etapa N".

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

Diferente de painéis que aprovam permissões ou mandam mensagens aos agentes, aqui não existe nenhum caminho do navegador para os agentes. Os botões de andar só mudam a visão. Um teste garante que a página não tem `fetch`, formulário nem WebSocket (ADR 0009).
