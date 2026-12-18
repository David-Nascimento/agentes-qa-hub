# Changelog

Mudanças relevantes do projeto. O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e as versões seguem o [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [1.8.0] - 2026-12-18

JUnit de outra execução não é evidência. Decisão em [ADR 0043](docs/adr/0043-relatorio-velho.md).

### Adicionado
- **Relatório velho:** no `EXECUTOR=local`, o JUnit gravado antes de o comando começar; no `EXECUTOR=junit`, o com mais de `EVIDENCIA_IDADE_MAXIMA_H` horas (padrão 24). A execução não é aprovada: `situacao.json` com `relatorioVelho`, linha do resultado, aviso no `resumo.md`, painel em amarelo e `npm run hefesto` com código 1.

## [1.7.0] - 2026-12-18

Teste aprovado em tempo zero não é evidência. Decisão em [ADR 0042](docs/adr/0042-tempo-zero-suspeito.md).

### Adicionado
- **Tempo zero suspeito:** cenário aprovado por um teste que passou em menos de `EVIDENCIA_TEMPO_MINIMO_MS` (padrão 5 ms), rápido demais para a chamada ter chegado ao serviço, segura a aprovação mesmo com o build verde. A linha do resultado e o `resumo.md` dizem quais cenários, o `situacao.json` leva `cenariosSuspeitos`, o painel mostra o build em amarelo e o comentário do resultado no Zephyr ganha `[suspeito: …]`. Relatório sem tempo (todos com 0 s) fica de fora, com aviso; `0` desliga.
- Mock: `rapido` (ou `MOCK_RAPIDO`) faz um caso "passar" em 1 ms.

## [1.6.0] - 2026-12-15

Cada cenário esperado precisa de evidência. Decisão em [ADR 0041](docs/adr/0041-evidencia-de-cada-cenario.md).

### Alterado
- **Cenário esperado sem resultado segura a aprovação:** se a story gerou 3 cenários e o relatório trouxe só 2 (ou um Esquema do Cenário veio com exemplo faltando), a execução não é aprovada, mesmo com o build verde. `situacao.json` fica `falhas` com `cenariosSemResultado`, a linha do resultado diz quantos não rodaram, o `resumo.md` avisa no topo e o painel mostra o build em amarelo.

## [1.5.0] - 2026-12-14

Ajustes da validação num Jira, Zephyr Scale Server e Jenkins de empresa. Decisão em [ADR 0040](docs/adr/0040-validacao-na-empresa.md).

### Corrigido
- **Fail-closed:** build UNSTABLE, FAILURE ou ABORTED, ou build real sem nenhum teste aprovado e com teste pulado, não termina como "ok" (antes o Zeus olhava só as falhas). Vale para o `situacao.json`, a linha do resultado e o código de saída.
- **Jenkins:** job com parâmetros que recusa o `/build` (HTTP 400) roda pelo `/buildWithParameters`; `JENKINS_JOB` que é pasta ou sigla acha o job que roda dentro dela (único, pelo componente da story ou pelo nome da pasta, com `main` e `master` primeiro), no Zeus e no Hefesto.
- **Zephyr:** BDD recusado em português (HTTP 400 "Invalid BDD Script") repete com Given/When/Then.
- **Painel:** build UNSTABLE ou 0 ok com teste pulado em amarelo (quadro, linha do tempo e histórico), FAILURE e ABORTED vermelhos; casos e gravação que não aconteceram em cinza.

### Adicionado
- **Incidente em build UNSTABLE, FAILURE ou ABORTED:** a Têmis abre a sala na etapa 4; fecha com build SUCCESS do mesmo job, a story terminar SUCCESS, o Argos ver o job voltar ou `temis resolver`.
- **`ZEPHYR_CYCLE=auto`:** a chave do ciclo vem do console do job (`[TEST_CYCLE] [CHAVE]`).
- **Ciclo ligado à story** quando todos os builds terminam SUCCESS (`ZEPHYR_VINCULAR_CICLO`).
- **`ZEPHYR_CUSTOM_FIELDS`:** campos próprios obrigatórios do caso.
- **Perguntas no terminal** antes de criar casos de verdade e para os parâmetros em `JENKINS_PERGUNTAR` (nunca na esteira; `PERGUNTAR=false` desliga).
- Listas do `.env` aceitam vírgula ou ponto e vírgula.
- **Binário `agentes-qa`** (`npm link` no hub) para rodar de dentro do projeto de automação: sem `.env` na pasta, usa o do hub; eventos e banco sempre na `saida/` do hub, para o painel acompanhar; os arquivos da story ficam no projeto.
- O `fluxo_fim` leva `buildResultado` e `gravados`.

### Alterado
- Node 22.9+: os scripts passam `--experimental-sqlite`.

## [1.4.0] - 2026-12-14

Subagentes: peças leves dentro de um agente titular, para dividir o trabalho de quem faz muita coisa. Decisão em [ADR 0039](docs/adr/0039-subagentes.md).

### Adicionado
- **Subagentes da Atena:** Métis avalia os critérios de aceite (`src/agentes/atena/metis.js`) e Nice escreve os cenários (`src/agentes/atena/nice.js`).
- **Subagentes do Hermes:** Pã lê a story (`src/agentes/hermes/pa.js`), Autólico cria os casos sem duplicar (`hermes/autolico.js`) e Eudoro grava os resultados no ciclo (`hermes/eudoro.js`). O `hermes.js` só monta os três e mantém a mesma interface.
- **Registro** em `src/agentes/subagentes.js` e log `[Titular › Subagente]`; o evento continua do titular, com o campo `subagente`.
- **Painel:** lista própria dos subagentes à direita, agrupada pelo titular; andar das equipes, com mesa maior para Atena e Hermes e as mesas menores dos subagentes na frente; o subagente que trabalha acende a mesa e fala no balão.

### Alterado
- Atena e Hermes saem do térreo e vão para o andar das equipes; o Hermes desce de elevador para as entregas.

## [1.3.1] - 2026-12-13

### Adicionado
- **Painel · lista lateral dos agentes:** à esquerda do escritório, todos os agentes com cor, papel, andar e situação na hora (trabalhando, ocioso, cochilando, terminou bem, com erro). Clicar abre o cartão do agente e leva ao andar dele; clicar de novo fecha. Em tela estreita vira uma grade acima do escritório; no modo TV fica escondida. Continua só leitura: nenhuma rota nova.

## [1.3.0] - 2026-12-13

Configuração de ambiente e infraestrutura numa pasta só, e um `.env` que não confunde. Decisão em [ADR 0038](docs/adr/0038-pasta-infra.md).

### Alterado
- **Pasta `infra/`:** `infra/env/` (exemplos, o seu `.env` e os perfis `.env.<nome>`), `infra/docker/` (`Dockerfile`, `Dockerfile.dockerignore`, `docker-compose.yml`) e `infra/jenkins/Jenkinsfile`. O CI continua em `.github/workflows/`.
- **`.env` enxuto:** o `infra/env/.env.example` tem só o mínimo para o fluxo (Jira, Zephyr, Jenkins e `DRY_RUN`); os ajustes de cada agente estão em `infra/env/.env.completo.example`, em blocos comentados com o padrão. Um teste garante que toda variável lida pelo código está documentada num dos dois.
- **Docker:** atalhos `npm run docker:up`, `docker:demo`, `docker:logs` e `docker:down`; o compose mantém o nome `agentes` (mesmos containers e volumes).
- **Varredura de segredos** também olha os arquivos novos ainda não commitados.

### Migração
- `.env` e perfis: mova para `infra/env/` (`move .env infra\env\`). Até mover, continuam valendo, com aviso no terminal.
- Job Pipeline no Jenkins: Script Path `infra/jenkins/Jenkinsfile`.
- `docker compose` direto: use `npm run docker:*`, `-f infra/docker/docker-compose.yml` ou `$env:COMPOSE_FILE`.

## [1.2.2] - 2026-12-13

Primeira validação num Jira real (Jira Cloud de testes): o que o mock não mostrava.

### Corrigido
- **Atena entende o cenário escrito em várias linhas**, do jeito que o time escreve no Jira: "Cenário 1: título" e os passos Dado/Quando/Então/E/Mas em linhas separadas, com ou sem negrito (`*Dado*`, `**Dado**`), com ou sem marcador, em português ou inglês (Scenario/Given/When/Then). Antes, cada linha virava um critério e uma story bem escrita tirava 6/100; agora cada cenário é um critério, os passos ficam como foram escritos e o título vira o nome do cenário. Sem a seção "Critérios de aceite", os cenários da descrição são usados. O campo próprio (`JIRA_CAMPO_CRITERIOS`) segue a mesma regra. Quem escreve tudo numa linha ("Dado X, quando Y, então Z") não muda nada.
- **A Têmis só cobra o que a tarefa usa:** `--tarefas cenarios` e `casos` não pedem mais o executor (`JENKINS_JOB`, GitHub, comando local), e só `gravar`/`tudo` pede o `ZEPHYR_CYCLE`. Antes, gerar os cenários de uma story parava em "JENKINS_JOB vazio" num ambiente só com o Jira.
- **Busca do Jira no Cloud (Cairós e Mnemósine):** o Jira Cloud removeu o `/rest/api/2/search` (HTTP 410). No `.atlassian.net` a busca vai para `/rest/api/2/search/jql`, paginada por `nextPageToken`; no Server/Data Center continua a rota de sempre, com `startAt`. O mock responde as duas.
- **`ZEPHYR_URL` (novo):** o Zephyr pode ficar em outro endereço que o Jira, com as credenciais dele (`ZEPHYR_AUTH`, `ZEPHYR_USER`, `ZEPHYR_TOKEN`). Serve para o ponta a ponta híbrido: story e bug no Jira Cloud real, casos e resultados no Zephyr do mock. Sem ele, nada muda.
- **`temis conexoes` no Jira Cloud:** o Zephyr não é mais testado em `/rest/atm/1.0` do site (dava 404 e mandava conferir o JIRA_URL); a linha diz que o Zephyr Scale Cloud ainda não é suportado e o que funciona sem ele.

## [1.2.1] - 2026-12-13

Resultados mais rígidos: só conta como aprovado o que rodou e passou.

### Corrigido
- **Hermes:** se a busca de duplicidade no Zephyr falhar, a criação do caso é abortada (antes podia duplicar).
- **Hefesto:** execução sem nenhum teste não é mais sucesso (FAILURE); teste pulado, bloqueado ou com status desconhecido deixa o resultado UNSTABLE; build do Jenkins que diz SUCCESS sem publicar resultados de teste não passa. Teste reprovado continua UNSTABLE mesmo quando o workflow ou o comando sai com erro por causa dele; FAILURE fica para a esteira quebrada (ADR 0034).
- **Zeus · Esquema do Cenário:** só aprova com todos os exemplos executados e aprovados; exemplo que não apareceu no relatório deixa o caso bloqueado, com o aviso de quantos faltaram. O resumo mostra os exemplos sobre o total esperado (ex.: 1/2).
- **Jano:** nome do cenário normalizado e passos mascarados antes de ir para os agentes de fora.
- **Hefesto · Jenkins:** o resultado do build passa pela mesma regra dos outros executores (`resultadoDoJenkins`): FAILURE causado só por teste reprovado vira UNSTABLE, UNSTABLE sem relatório de testes vira FAILURE, e SUCCESS sem teste ou com teste pendente não aprova. ABORTED e NOT_BUILT ficam como vieram.
- **Comentário no Zephyr do Esquema do Cenário:** o total de exemplos é o esperado pela tabela ("1 ok, 0 falha de 2 (1 sem resultado)"), não só os que apareceram no relatório.
- **`npm run check` no Windows:** a verificação das camadas montava o caminho com `URL.pathname` e procurava em `E:\E:\…\src`. Agora usa `fileURLToPath`, e um teste impede o padrão de voltar.

## [1.2.0] - 2026-12-12

Agente novo: **Talos**, o que mudou entre duas execuções. Decisão em [ADR 0037](docs/adr/0037-talos-regressoes.md).

### Adicionado
- **Talos** (`npm run talos`): compara duas execuções caso a caso e aponta **regressões** (passava e falha), **pulados**, testes que **sumiram**, **corrigidos**, **novos** e **mais lentos** (`TALOS_FATOR_LENTO`, `TALOS_MINIMO_S`). Builds do Jenkins (só leitura) ou dois JUnit de qualquer executor. Sai com código 1 quando há regressão. [Guia](docs/guias/talos.md).
- **Linha de base:** `npm run talos -- base JOB BUILD` marca o build (ex.: a última release); sem ela, a comparação é com o build anterior que terminou.
- **No fluxo do Zeus:** depois do build do Jenkins, a seção **Regressões · Talos** no `resumo.md` e o campo `talos` no relatório, com ponto de controle para a retomada. Nunca para o fluxo; `TALOS_NO_FLUXO=false` desliga.
- **Eco:** aviso `regressao` (fora do padrão de `AVISOS_EVENTOS`).
- **Painel:** o Talos no Laboratório, sala REGRESSÕES, gigante de bronze que anuncia a comparação.
- Skill `talos-regressao` para o Antigravity.

### Corrigido
- **Demonstração do painel:** a story extra do andar de cima (PROJ-201) usava o 11º e o 12º agentes, que hoje são o Cairós e o Eco, e o Eco aparecia "acendendo a forja". Agora ela só passa por agentes de fora (Jano), como em `?demo=1&agentes=14`.

### Documentação
- Prints e GIFs do README e dos guias refeitos no painel em pixel art, com o Talos no Laboratório (`talos.png`, novo).

## [1.1.1] - 2026-12-12

Segurança e CI, a partir de uma revisão estática da 1.1.0. Decisões em [ADR 0036](docs/adr/0036-ambiente-minimo-e-tetos.md).

### Segurança
- **Tokens não descem para processos filhos.** O comando de um agente do Jano e o comando local do Hefesto rodam com o ambiente mínimo do sistema, não com o `.env` inteiro. O Jano passa só o `tokenEnv` do agente (agora também para `comando`); o Hefesto, só o que estiver em `EXECUTOR_LOCAL_VARIAVEIS` (nomes ou prefixos com `*`). Credenciais do projeto nunca passam, e declarar uma é erro.
- **Chave de story validada** no `zeus`, no `executarFluxo`, no `temis aprovar` e antes de gravar `situacao.json`: `../algo` não vira caminho fora de `saida/`.
- **Tetos de leitura:** ZIP do artefato (entradas, por arquivo e total, com o zlib parando no teto mesmo se o cabeçalho mentir; só os `.xml` são abertos; artefato grande nem é baixado) e JUnit em disco (quantidade, por arquivo e total). Estourou, erro claro de `dados` sem derrubar o processo.

### Corrigido
- **Demo do compose sem `JENKINS_JOB`:** a story parava na conferência do `.env`. O serviço `demo` ganhou `JENKINS_JOB`, `JIRA_PROJECT` e `POLL_MS`, e o `pedir` da demo vai até o fim.
- **CI:** o job Docker não mascara mais a falha (`|| true`): espera código 1 e `PIOR=falhas`, o que o mock produz.

### Alterado
- **CI endurecido:** `timeout-minutes` em cada job, `concurrency` cancelando a execução velha do mesmo branch e actions pinadas pelo commit.

## [1.1.0] - 2026-12-12

Painel em pixel art e quadro da esteira fora da parede. Decisão em [ADR 0035](docs/adr/0035-painel-em-pixel-art.md).

### Alterado
- **Coworking em pixel art isométrico:** a mesma planta, as mesmas salas, rotas e cenas. A cena é desenhada pixel a pixel num buffer pequeno e ampliada por número inteiro, sem suavizar; etiquetas, balões e placas continuam nítidos, por cima.
- **Personagens chibi (16 × 24)** com o traço de cada agente, de frente e de costas, e poses: digitar, café, celular, alongar, dormir, comemorar, andar carregando a entrega e levantar a mão (a Têmis, enquanto alguma story espera aprovação).
- **Luz da noite** com pontilhado de pixel art: poças das luminárias, brilho do notebook de quem trabalha na cor dele, forja do Jenkins e giroflex do incidente.
- **Cartão do incidente** no canto de cima à direita, logo abaixo do quadro da esteira.

### Adicionado
- **Quadro da esteira** por cima do escritório, no canto de cima à direita: a story em foco com as 5 etapas, o tempo de cada uma, o status, o gargalo e o resultado; as outras stories em andamento, uma linha cada. Na parede, um quadro com 5 luzes, uma por etapa.
- **Mobília miúda:** planta e estante baixa em cada sala (também obstáculos das rotas), tapete na cor do agente, mural de post-its, estantes com livros e plaquinha com o nome na frente de cada mesa.

## [1.0.2] - 2026-12-12

Esteira no Jenkins e escritório em container. Decisões em [ADR 0034](docs/adr/0034-esteira-jenkins-e-container.md).

### Adicionado
- **Jenkinsfile novo:** várias stories por build (`STORIES`), `TAREFAS`, executor (`jenkins`, `github`, `junit`), os 12 provedores de IA com `IA_MODELO` e `IA_URL`, `JIRA_AUTH`/`JIRA_USER`, `MNEMOSINE_BUGS` e aviso no Teams. Testa as conexões antes de qualquer escrita e pede cada credencial só quando o parâmetro usa aquele sistema. [Guia da esteira](docs/guias/esteira-jenkins.md).
- **Aprovação da Têmis no Jenkins:** com o check `APROVAR_CENARIOS`, quem clica em Build aprova e a esteira roda direto até o resultado; sem o check, ela para no botão "Aprovar e gravar". Quem aprovou fica registrado (`TEMIS_APROVADO_POR`) e o Zeus segue só com as stories aprovadas. Agendamento e webhook nunca aprovam; `APROVADORES` limita quem pode; story com bloqueio não é aprovada.
- **Aprovação com IA não se perde:** os cenários que esperam aprovação ficam em `cenarios-em-revisao.json`; aprovados, a rodada seguinte usa esses mesmos em vez de gerar de novo.
- **`saida/<STORY>/situacao.json`:** como cada story terminou (`ok`, `parcial`, `falhas`, `aguardando_aprovacao`, `bloqueada`, `erro`), lido por `scripts/situacao-esteira.mjs`. Teste reprovado deixa o build UNSTABLE; esteira quebrada, FAILURE.
- **`docker-compose.yml`:** escritório de pé (`docker compose up -d`), painel só em `127.0.0.1:4848`, memória em volume, `init`, reinício automático e perfil `demo` com o mock. [Guia do Docker](docs/guias/docker.md).
- **Passo a passo para validar o Docker** na máquina, com o esperado de cada passo ([validar-docker.md](docs/guias/validar-docker.md)).
- **`PAINEL_HOST`:** o painel pode escutar em `0.0.0.0` dentro do container; só valores locais ou `0.0.0.0` são aceitos e a checagem do Host continua.

### Alterado
- **Imagem:** `saida/` como volume, `HEALTHCHECK` no painel, sem o aviso experimental do `node:sqlite`, `registro/` e o script da esteira dentro.
- **CI:** além do build, sobe a demonstração do compose, confere o painel (200, 403, 405) e roda uma story de ponta a ponta contra o mock.
- **`temis conexoes`:** só testa o Jenkins quando ele é o executor.

## [1.0.1] - 2026-12-12

Higienização para uso contínuo: revisão do código e uma bateria de testes de comportamento (story repetida, queda no meio, Jenkins e Jira fora, três stories em paralelo, servidor reiniciado com o painel aberto, porta ocupada). Decisões em [ADR 0033](docs/adr/0033-estabilidade-para-uso-continuo.md).

### Corrigido
- **Caso duplicado no Zephyr:** rodar a mesma story de novo sem o `.feature` revisado, ou a story voltar para "Em teste", criava todos os casos outra vez. Agora o Hermes procura antes de criar e reaproveita (`HERMES_CONFERIR`, padrão `true`); o resumo conta como reaproveitado. Nomes com aspas também são encontrados (antes viravam espaço e a busca falhava).
- **Build disparado duas vezes:** com o escritório caindo no meio do build, a retomada disparava outro. Agora o número do build vai para o ponto de controle assim que sai da fila e a retomada acompanha esse mesmo build.
- **Escritório preso depois de uma queda:** recusava abrir por 30 s mesmo com o processo antigo morto na mesma máquina. Agora assume na hora. Um pedido que derruba o escritório 3 vezes vira `erro` em vez de entrar num laço de quedas.
- **Escritório caindo por uma falha passageira:** um erro do banco numa volta da Héstia derrubava o processo; a porta do painel ocupada também. Agora as duas viram aviso e o escritório segue.
- **Cairós desistindo:** com o Jira fora na hora de abrir, a vigia parava para sempre. Agora tenta a cada volta e relê as colunas a cada hora.
- **Argos parando:** uma rodada com o `estado.json` travado (antivírus, OneDrive) ou disco cheio parava a vigia. Agora pula a rodada e segue.
- **Memória da Mnemósine perdida:** com várias stories em paralelo, uma gravação apagava o aprendizado da outra, e uma queda no meio da gravação zerava a memória. Agora a gravação é atômica, em fila e mesclada.
- **Painel em dobro:** com o escritório reiniciado e a aba aberta, a reconexão somava o histórico de novo (atividade, histórico e cartões em dobro). Agora a visão recomeça.
- **Quadro do Zeus × placar:** no fim da story, o quadro mostrava a contagem do build inteiro do job e o placar, a dos casos da story. Agora os dois mostram os casos da story.

### Adicionado
- O escritório fecha igual com `SIGTERM` (Docker, serviço, tarefa agendada) e `SIGHUP` (terminal fechado), não só com Ctrl+C.
- Limites de crescimento: `eventos.jsonl` gira em 20 MB (`eventos.1.jsonl`, lido também pelo relatório do dia); eventos antigos saem do banco uma vez por dia; o Argos guarda até 3.000 cenários e tira os jobs apagados do Jenkins; o Eco esquece as chaves de silêncio vencidas.
- `npm run check` confere a direção das camadas em cada importação (`scripts/verificar-camadas.mjs`), também no CI e no Jenkinsfile.
- [Roadmap](docs/roadmap.md): validação no ambiente real, próximas funcionalidades, agentes novos, degrau 2, painel e limites conhecidos.
- Guias de operação, escritório, Jira/Zephyr, Mnemósine, Cairós, Argos e painel com o comportamento em uso contínuo. 263 testes (eram 252).

## [1.0.0] - 2026-12-12

Primeira versão estável. Nada muda no código em relação à 0.29.1: a 1.0 marca que a esteira completa roda de ponta a ponta.

### O que a 1.0 entrega
- **A esteira inteira, sem passo manual:** o Cairós vê a story cair em "Em teste" (ou "Pronto para teste", em português e inglês) e põe na fila; a Héstia entrega ao Zeus, com retomada sem duplicar; Hermes, Atena, Têmis e Hefesto fazem as cinco etapas até os resultados no ciclo do Zephyr.
- **Falha tratada até o fim:** a Mnemósine separa falha nova, recorrente, conhecida e instável, abre o bug no Jira ligado à story sem repetir um parecido, e o Eco avisa o time no Teams, num webhook ou por e-mail.
- **12 agentes**, cada um com guia, decisão registrada (32 ADRs) e skill do Antigravity; agentes de fora entram pelo Jano.
- **Painel somente leitura** em 2.5D, com dois andares, cartão de cada agente, filtro por story, linha do tempo, replay e modo TV.
- **Segurança:** revisão da Têmis antes de gravar, com aprovação humana no Jira real; `DRY_RUN`; tokens só no `.env`; varredura de segredos no `npm run check`; zero dependências.
- **252 testes** automatizados.

### Ainda não validado
- Leitura e escrita no Jira, no Zephyr e no Teams da empresa (validado de verdade até aqui: o Jenkins, com o job `karate-api-tests`).

## [0.29.1] - 2026-12-12

### Removido
- Tema dia e modo celular do painel: entraram na 0.29.0 sem terem sido pedidos. O painel volta a ter só a noite e o layout de antes.

## [0.29.0] - 2026-12-12

### Adicionado
- **Painel no dia a dia.** Clicar num agente abre o cartão dele: o que ele faz (uma frase sobre o papel), o que fez nas últimas 4 horas, a última falha (ou o incidente aberto) e o comando útil para copiar; quem roda é você. Com mais de uma story, o filtro "Ver só a story" deixa placar, linha do tempo, atividade, fila e histórico só com ela e apaga os balões das outras.

### Corrigido
- As emendas das tábuas do piso não vazam mais para fora do prédio.

## [0.28.3] - 2026-12-12

### Adicionado
- **Painel: leitura do que está acontecendo.** Balão de fala com o ícone do assunto (story, cenário, caso, build, bug, alerta, revisão, pedido, aviso) e o tempo da etapa correndo ("3/5 · 4,2 s"); rastro tracejado do Hermes com o caminho antes de ele andar; sala acesa na cor de quem trabalha e na penumbra para quem está ocioso; linha do tempo embaixo do escritório com as 5 etapas da story em foco, proporcional ao tempo, a etapa atual, o erro e o gargalo.

## [0.28.2] - 2026-12-12

### Adicionado
- **Painel com mais vida:** cada agente pisca no seu ritmo (às vezes piscada dupla), respira, acena para a tela ao digitar, alterna café e celular em pé na pausa e estica os braços depois de um build de 2 minutos ou mais (o evento `build` passou a levar `duracaoMs`).
- **Luz e profundidade:** sombra suave de quem está sentado, a tela do notebook iluminando o rosto de quem digita e reflexo em parte dos vidros das salas.
- **Cenário:** cidade à noite nas janelas (lua, estrelas, prédios com janelas acesas), quadros nas paredes, caneca na cor de cada agente (fumaça enquanto trabalha) e plantinhas em algumas mesas.

## [0.28.1] - 2026-12-12

### Corrigido
- **Painel: ninguém atravessa mais móveis.** Com 10 agentes no térreo (desde a Héstia), as salas ficaram estreitas, o vão entre a mesa e a divisória fechou e o cálculo de rota desistia, mandando o agente em linha reta por mesas e divisórias (510 de 930 rotas). As mesas se ajustam à largura da sala, o assento é alcançado pelo meio do vão e, sem caminho, a rota tenta encostando nos móveis antes de ir reto. Um teste percorre as rotas de escritórios com 4 a 24 agentes e falha se alguma atravessar mesa, divisória, móvel ou o vidro.

### Alterado
- **Personagens refinados**, no mesmo estilo do painel: rosto oval com queixo, nariz e orelhas, sobrancelhas e boca que mostram a expressão (atento, feliz com olhos sorrindo e boca aberta, preocupado com sobrancelhas erguidas), cabelo com volume e brilho, ombros definidos, gola em V, punho e polegar, e a luz quente da luminária no rosto e no tronco.
- **Placa da sala de incidente** em cima da mesa de reunião, acima de quem está reunido ("SALA DE INCIDENTE · LIVRE" ou "INCIDENTE · EM USO").

## [0.28.0] - 2026-12-11

### Adicionado
- **Cairós, o quadro do Jira na esteira** (ADR 0032): a story que cai em "Pronto para teste" ou "Em teste" entra sozinha na fila do escritório. Reconhece os nomes em português e inglês ("Ready for QA", "Ready for Test", "In Test", "Testing", "QA", "Homologação"…), sem acento e sem caixa, e aceita os nomes do time (`QUADRO_COLUNAS_PRONTO`, `QUADRO_COLUNAS_EM_TESTE`). Pronto → `cenarios`; em teste → `tudo`, com o `.feature` revisado quando existe. `npm run cairos`, `npm run cairos -- agora` e `npm run escritorio -- --quadro` (ou `QUADRO_VIGIAR=true`).
- Banco: migração 3 (tabela `quadro`). Jira: `GET /rest/api/2/project/{projeto}/statuses` (só leitura).
- No painel, a mesa QUADRO do Cairós, no andar de cima.

## [0.27.0] - 2026-12-11

### Adicionado
- **Esquema do Cenário** no `.feature` revisado (ADR 0029): um caso no Zephyr por esquema, com a tabela de Exemplos no script; cada linha do relatório conta para o mesmo caso, que só passa se todas passarem. O comentário no Zephyr e o resumo dizem quantos exemplos passaram.
- **Bug de falha nova** (Mnemósine, ADR 0030): `MNEMOSINE_BUGS=propor` deixa o rascunho em `saida/<STORY>/bugs-propostos.md` (abra com `npm run mnemosine -- abrir-bugs <STORY>`); `abrir` cria no Jira no fluxo inteiro. Sem duplicar (rótulo `erro-<assinatura>`), ligado à story e à memória de erros.
- **Eco, avisos fora do terminal** (ADR 0031): Teams, webhook ou e-mail para escalada, aprovação pendente, bug aberto e incidente resolvido (também falha e pedido parado), com silêncio contra repetição. `npm run eco` e `npm run eco -- testar`. No painel, a mesa AVISOS no andar de cima.

## [0.26.1] - 2026-12-11

Fecha as pontas do degrau 1 (ADR 0028).

### Alterado
- **Incidente decidido no back:** a Têmis abre, reclassifica e resolve os incidentes (`decidirIncidentes`), guarda no banco (tabela `incidentes`, migração 2) e avisa com `incidente_aberto`, `incidente_orientado` e `incidente_resolvido`. O painel só mostra e, ao conectar, recebe do banco os incidentes ainda abertos. Nenhuma regra de negócio no front.
- `npm run temis -- incidentes` mostra os abertos e como cada um fecha (sem banco, o histórico de escaladas, como antes).
- A escalada passa a reclassificar o incidente: um erro sem categoria conta como de ambiente até a Têmis dizer que é de dados.
- Terminar só uma parte do fluxo (`--tarefas`) conta como passar até a etapa que essa parte cobre.

### Corrigido
- **Retomada sem caso repetido no Zephyr:** cada caso criado vai na hora para o ponto de controle `casos_parcial`; na retomada, o Hermes procura no Zephyr (só leitura) o que pode ter sido criado no instante da queda.

## [0.26.0] - 2026-12-11

### Adicionado
- **Escritório (Héstia), degrau 1 da larga escala** (ADR 0026, [guia](docs/guias/escritorio.md)): `npm run escritorio` deixa tudo de pé (fila, painel e Argos) e `npm run pedir -- <STORY> --tarefas …` só aponta a story e as tarefas. `npm run pedir -- fila | ver | retomar | cancelar` e `npm run hestia`.
- **Tarefas** (`cenarios`, `casos`, `executar`, `gravar`/`tudo`): até onde o fluxo vai, também em `npm run zeus -- <STORY> --tarefas …`; nomes de agentes do registro escolhem quem entra.
- **Retomada por etapa**: o Zeus grava um ponto de controle por etapa (cenários, casos, execução, triagem e cada resultado gravado). Se o escritório cair, o pedido volta para a fila e retoma sem gerar de novo, sem criar caso repetido, sem disparar build e sem gravar resultado duas vezes.
- **Banco do escritório** (`saida/agentes.db`, SQLite que já vem no Node): fila, pontos de controle, eventos e a trava do escritório; WAL para vários processos; migrações versionadas. Camada nova `src/dados/`.
- **Barramento de eventos no banco**: todo comando grava os eventos no banco; o painel lê de lá (aberto só para leitura). O `.jsonl` continua.
- No painel: a Héstia na RECEPÇÃO, a caixa **Fila do escritório** e as cenas dos pedidos (ela recebe; o Hermes leva ao Zeus).

### Alterado
- **Pastas por responsabilidade e painel em back e front** (ADR 0027): `src/painel/servidor.js` (back) e `src/painel/web/` (front: HTML, CSS e oito scripts por assunto). Política de segurança sem script embutido (`script-src 'self'`). Tabela "quem decide o quê" na arquitetura.
- Node mínimo 22.13 (SQLite do Node sem flag); os scripts escondem o aviso de recurso experimental.

## [0.25.1] - 2026-12-11

### Alterado
- Higienização: saíram estações e variáveis do painel que ficaram sem uso (sofá e torcida dos passeios antigos, corredor fixo, `vidaTipo`); nomes de exemplo dos andares que repetiam agentes reais (Íris, Têmis, Ares) foram trocados.
- Documentação em dia: diagrama do fluxo com o Jano e várias stories; imagens e GIFs do painel refeitos com o mensageiro, a sala de incidente e a PORTARIA; README com a pasta `registro/`, o status do Jano e de várias stories e os próximos passos; ADR 0020 aponta a revisão do 0023.

## [0.25.0] - 2026-12-11

### Adicionado
- **Jano, o porteiro dos agentes de fora** (ADR 0025, [guia](docs/guias/jano.md)): cada `registro/<nome>.json` põe um agente no fluxo sem mexer no núcleo, em qualquer linguagem. O agente é um comando que lê JSON no stdin e escreve JSON no stdout, ou uma URL que recebe POST. Ele entra num de cinco pontos (`leitura`, `cenarios`, `casos`, `execucao`, `fim`), só nas stories que combinam com o `quando` (labels, componentes, palavras), com tempo-limite e dados mascarados.
- **O Zeus orquestra os agentes registrados**: em cada ponto, chama quem o Jano indicar, junta os pareceres (`ok`, `alerta`, `falha`) no `resumo.md` e no `relatorio.json`, e para o fluxo na etapa quando um agente com `bloqueia: true` falha.
- `npm run jano` (lista), `npm run jano -- plano <STORY>` (quem entra e por quê) e `npm run jano -- testar <NOME> [STORY]`.
- Agente de exemplo **Ares** (`registro/exemplos/`): revisão de segurança dos cenários de stories sensíveis.
- No painel, o Jano ganha mesa na PORTARIA; o agente registrado ganha mesa sozinho, com a cor do registro; o Hermes leva a demanda até ele e o parecer até o Zeus.
- `REGISTRO_PASTA` no `.env`.

## [0.24.0] - 2026-12-11

### Adicionado
- **Várias stories ao mesmo tempo** (ADR 0024, [guia](docs/guias/varias-stories.md)): `npm run zeus -- PROJ-101 PROJ-102 PROJ-103` roda até `ZEUS_PARALELO` stories juntas (padrão 1, até 8); uma que falha não para as outras, e no fim sai uma linha por story. Cada linha do terminal começa com a story.
- **Story em todo evento**, inclusive nos logs (`comStory`, `AsyncLocalStorage`): o painel e o relatório do dia não misturam stories.
- **Painel com um fluxo por story**: o quadro mostra a story que acabou de andar e fichas das outras em andamento; o que o Hermes carrega leva a etiqueta e a cor da story; o **▶ Rever** mostra só os eventos da story.
- **Incidente aberto até a resolução**: erro de ambiente (acesso, configuração, instabilidade) fecha quando qualquer story passa da etapa que falhou; erro de dados, quando a própria story passa; também fecha quando o Argos vê o job voltar a passar e com `npm run temis -- resolver [STORY] [nota]` (só registra em `saida/temis/resolvidos.jsonl`). O cartão diz há quanto tempo está aberto, como fecha e quantos há; **Fechar** só esconde o cartão. Ao resolver, o Zeus anuncia e quem estava na sala comemora e volta para a mesa.
- O evento `erro` traz `categoria` e `job`; o alerta do Argos traz a `chave` do pipeline.

### Corrigido
- A Têmis não acusa atraso quando outra story do mesmo comando ocupa o job do Jenkins: renova o prazo da etapa 4 e avisa no log.
- O relatório do dia conta o tempo das etapas por story (stories intercaladas não se misturam).
- O botão Fechar do cartão apagava a sala com o time ainda dentro.

## [0.23.0] - 2026-12-11

### Alterado
- **Pausa do café** de volta (ADR 0023): sem fluxo rodando, de vez em quando um colega (às vezes dois, conversando) sai da mesa, vai ao café e volta. Um evento novo faz ele voltar andando; depois de uma falha, ninguém sai até a próxima story.
- **Reunião na sala de incidente:** quando a etapa de alguém falha, ele entrega o relato ao Hermes e se reúne na sala de incidente com o Zeus e a Mnemósine; o Hermes leva o relato à mesa de reunião. Numa escalada, a Têmis entra. Na próxima story, todos voltam para a mesa. No resto do fluxo, só o Hermes anda.

## [0.22.0] - 2026-12-11

### Alterado
- **Um mensageiro, todos nas mesas** (ADR 0023, [guia](docs/guias/painel.md)): os agentes trabalham da mesa deles; só o Hermes anda, buscando a demanda na mesa de quem terminou e levando até quem faz a próxima etapa (Jira → Atena → Zephyr → Hefesto → Hermes → Zeus). Ele também leva o plano da Íris, a triagem da Mnemósine, os avisos do Argos e o relato do erro até a sala de incidente. Sem execução, só ele passeia; os outros tomam café, se alongam e olham o celular sentados.
- **Personagens arredondados**: cabeça com luz e sombra, bochechas, brilho nos olhos e boca que muda com o humor; tronco com ombros e volume; braços e pernas em dois segmentos com pontas redondas; sapatos, sombra macia, cadeira com encosto redondo. Eles respiram e olham para o Hermes quando ele passa.
- **Movimento suave**: curvas nas quinas do caminho, aceleração na saída e freada na chegada, giro gradual, passos sincronizados com a distância, poses interpoladas (nada troca num quadro só) e papéis voando com aceleração. Um trajeto novo sai de onde o Hermes está, sem teletransporte.

### Removido
- Passeios dos outros agentes (café em dupla, sofá, torcida no Jenkins, idas à sala de incidente).

## [0.21.0] - 2026-12-11

### Adicionado
- **IA com os provedores mais usados** (ADR 0022, [guia](docs/guias/ia.md)): além de Claude e Gemini, agora OpenAI, Azure OpenAI, DeepSeek, Mistral, Groq, xAI, OpenRouter, Ollama e LM Studio (locais, sem chave) e qualquer serviço compatível com OpenAI (`IA_PROVIDER=compativel`). Aceita apelidos como `claude`, `google` e `grok`.
- `npm run temis -- conexoes` testa a IA listando os modelos da conta: não gera texto nem gasta tokens, e avisa quando o `IA_MODELO` não existe.
- A Têmis aponta o que falta para cada provedor (URL, modelo, chave).

### Alterado
- Modelos padrão atualizados: `gemini-3.7-flash` (antes 3.6) e `gpt-6.2-sol`. Gemini, OpenAI e Azure não recebem mais `temperature`.
- O raciocínio devolvido junto com a resposta (Gemini, Claude) é descartado antes de ler o JSON.

## [0.20.0] - 2026-12-10

### Alterado
- **Noite no escritório** (ADR 0021, [guia](docs/guias/painel.md)): piso de madeira em tábuas, fundo escuro, poças de luz quente das luminárias, monitores que iluminam a mesa de quem trabalha e vinheta nas bordas. A página em volta também ficou escura.
- **Uma sala por agente**, com divisória de vidro, porta e etiqueta de ocupação: ORQUESTRADOR, CENÁRIOS, INTEGRAÇÕES, OFICINA, VIGIA, SUPERVISÃO, CAMADAS e MEMÓRIA ("0/1" quando o dono sai, "2/1" numa visita).
- Estantes com livros, luminárias de chão e áreas com nome (INFRA, LOUNGE).

### Corrigido
- Os caminhos respeitam as divisórias: saem pela porta, andam pelo corredor e entram pela porta da outra sala. Grade do A* com 4 unidades e heap; nenhum dos 992 trajetos do térreo atravessa parede ou móvel.

## [0.19.1] - 2026-12-10

### Corrigido
- **Personagens não atravessam mais mesas e móveis, nem dão a volta na sala.** O caminho fixo pelo corredor da direita virou busca de caminho (A*) numa grade do piso: mesas, cadeiras, estações, sofá, café, plantas e o vidro da sala de incidente são obstáculos. Para a mesa ao lado o trajeto agora é quase uma reta (167 contra 160 em linha reta, antes 292).
- Na mesa, o agente sai e chega pela lateral mais perto do destino.
- A sala de incidente ganhou uma segunda porta, do lado do Jenkins.

## [0.19.0] - 2026-12-10

### Alterado
- **Coworking em 2.5D** (ADR 0020, [guia](docs/guias/painel.md)): o pixel art virou um escritório isométrico vetorial, com paredes, janelas que seguem a hora do dia, telão do Argos e quadro do Zeus na parede. A página em volta usa a mesma paleta.
- **Personagens com traço próprio**: barba branca (Zeus), elmo com crista (Atena), capacete alado (Hermes), barba e óculos de forja (Hefesto), faixa com olhos (Argos), venda (Têmis), arco-íris (Íris), coque e óculos (Mnemósine). Andam com passos e balanço e aparecem de costas quando vão para o fundo.

### Adicionado
- **Vida no escritório**: sem execução, os agentes tomam café, visitam colegas, vão ao sofá, ao bebedouro e ao quadro, com conversas; na mesa, cada um tem seu ritmo (café, alongamento, celular).
- **Torcida durante o build**: até dois colegas livres vão ver o Jenkins, com a forja acesa e faíscas, e voltam quando o build termina.
- **Sala de incidente** de vidro, com placa livre/em uso, giroflex, piso avermelhado e tela com o erro; a Mnemósine entra junto para ver se o erro já apareceu.
- Quem estava passeando quando chega um evento volta andando para a mesa, sem teletransporte.

## [0.18.0] - 2026-12-10

Adaptação a outros ambientes, a partir da primeira rodada na empresa (ADR 0019, [guia](docs/guias/ambientes.md)).

### Adicionado
- **Perfis de ambiente:** `.env.<nome>` por cima do `.env`, com `--ambiente <nome>` em qualquer comando ou `AMBIENTE=<nome>`. Os `.env.*` ficam fora do Git.
- **Job pelo componente da story:** `JENKINS_JOB=Projetos/{componente}/main` ou `JENKINS_JOB=auto`, que procura a pasta do componente em qualquer profundidade. Multibranch usa `JENKINS_BRANCH`; exceções em `JENKINS_JOBS_COMPONENTES`. Uma story com `auten` e `gacc-gcli` roda os dois jobs e soma o resultado; sem componente, para antes de disparar.
- **`npm run temis -- conexoes`:** um GET em Jira, Zephyr, Jenkins (usuário e lista de jobs) e GitHub, com a causa e o que fazer, sem tokens.
- `resumo.md` lista os testes do relatório que não casaram com nenhum cenário.

### Corrigido
- Jobs do Jenkins em pastas com mais de três níveis (pasta → componente → branch) não apareciam ou apareciam como job.
- Casamento dos resultados: chave do caso em qualquer caixa e com `_` (sem casar `T1` com `T10`); nomes do Karate (`[1.1:7] Nome`), `Cenário:`, outlines (`[2]`), Playwright (`>`), Cypress (`--`) e pytest (`::`).
- Certificado de CA interna aparecia como "sem conexão"; agora diz para usar `NODE_EXTRA_CA_CERTS`. Tempo esgotado fora da máquina aponta o proxy; endereço inexistente aponta URL/VPN.
- Página de login (SSO) no lugar de JSON virava erro de leitura; agora é erro de acesso explicado.
- Serviço local fora do ar só manda "subir o mock" na porta do mock (8089).

## [0.17.1] - 2026-12-09

### Adicionado
- `npm run demo:argos`: demonstração de 1 minuto, sem Jenkins nem `.env`. O Argos acha a pipeline nova, avisa que o #1 começou e terminou e explica a falha do #2; painel abre sozinho na porta 4849.

### Corrigido
- Job novo cujo #1 estava rodando na primeira vez: o "terminou" agora aparece.
- Terminal mais limpo: rodadas rápidas (enquanto algo roda) só aparecem quando trazem novidade; avisos informativos com `•`.

## [0.17.0] - 2026-12-09

### Adicionado
- **O Argos acompanha qualquer pipeline do Jenkins**, sem lista fixa: com `ARGOS_JENKINS_JOBS` vazio (ou `*`), ele descobre todos os jobs a cada rodada, inclusive os de pastas, e avisa "job novo, passo a vigiar".
- Alertas de acompanhamento: **"#N começou"** (com o tempo que costuma levar) e **"#N terminou SUCCESS em 62,0 s"**. Enquanto algo roda, a próxima rodada vem em `ARGOS_INTERVALO_RODANDO_S` (padrão 15 s), e não em minutos.
- No painel, o Argos anuncia o começo e o fim de cada build.

### Alterado
- Cancelado sai como "terminou" (informação), ainda sem contar como falha.

## [0.16.0] - 2026-12-09

### Adicionado
- **A Íris escolhe as camadas de cada story** (ADR 0018, [guia](docs/guias/iris.md#em-quais-camadas-a-story-roda-o-plano)). Antes de executar, ela lê os sinais da story: `--camadas` no comando, componente e labels (o Hermes passa a lê-los), um campo próprio (`IRIS_CAMPO`) e as tags `@api`/`@web`/`@app` do `.feature`. Sem configuração, vale o nome da camada (com `mobile`, `frontend` e `backend` como sinônimos); `EXECUTOR_<CAMADA>_QUANDO` dá regras próprias. Sem sinal, roda todas (`IRIS_SEM_SINAL=todas`) ou para (`nenhuma`).
- O plano aparece no log, no `resumo.md`, no `relatorio.json` e no painel (a Íris conta ao Hefesto em que camadas a story roda). `npm run iris -- plano <STORY>` mostra o plano sem executar.
- `npm run zeus -- <STORY> --camadas web,app` (ou `todas`).
- `IRIS_PARALELO=true`: as camadas escolhidas rodam juntas.
- Mock: a PROJ-102 tem componente "Portal Web" e label "api".

### Alterado
- `CAMADAS` ficou opcional: declarar `EXECUTOR_<CAMADA>` já cria a camada (ordem api, web, app e depois as outras).
- A Têmis confere o `.env` só das camadas que a story vai usar; uma camada escolhida sem configuração não roda e as outras seguem.

## [0.15.0] - 2026-12-09

### Adicionado
- **Cada funcionalidade é um agente.** Dois novos, com guia, ADR, comando, skill e personagem no coworking:
  - **Íris** (ADR 0016, [guia](docs/guias/iris.md)): a mesma story em **API, web e app**, cada camada no seu executor (`CAMADAS=api,web,app`, `EXECUTOR_<CAMADA>_…`). Resultado combinado por cenário (falha se qualquer camada falhar), cobertura por camada, testes sem cenário, cenários sem resultado e cobertura **esperada** pelas tags `@api`/`@web`/`@app` (`@mobile`). Uma camada fora não derruba as outras. `npm run iris -- <STORY>`.
  - **Mnemósine** (ADR 0017, [guia](docs/guias/mnemosine.md)): assume a triagem e ganha **memória de erros** (assinatura sem números, ids e URLs; parecido por palavras) com o bug ligado a cada erro, que passa a valer para o mesmo erro em outros casos; **busca inteligente** de bugs abertos no Jira (JQL + pontuação) mostrada como "possível bug". `npm run mnemosine -- erros | buscar | ligar`.
- Formatos de app e web testados: **Appium** com WebdriverIO, TestNG/Surefire e pytest, e **Selenium** com JUnit 5. O motivo da falha ganha o tipo da exceção (`NoSuchElementException: …`).
- Triagem por camada: "PROJ-T3 nova no web".
- A Têmis confere o `.env` de cada camada; a orientação do erro cita a variável da camada (`EXECUTOR_WEB_GITHUB_REPO`).
- Mock: busca JQL (`/rest/api/2/search`).

### Alterado
- `triagem.js` virou `mnemosine.js`; a leitura dos bugs ligados saiu do Hermes e foi para a Mnemósine.
- No painel, o Hefesto é "execução dos testes"; a triagem é dita pela Mnemósine e a cobertura, pela Íris.

## [0.14.0] - 2026-12-09

### Adicionado
- **Executores do Hefesto** (`EXECUTOR`, ADR 0014, [guia](docs/guias/executores.md)): `jenkins` (padrão), `github` (dispara workflow do GitHub Actions, espera e baixa o JUnit do artefato), `local` (roda um comando na máquina) e `junit` (só lê um arquivo). `npm run zeus -- <STORY> --junit <caminho>` e `npm run hefesto -- junit <caminho>`.
- Leitor de **JUnit XML** sem dependências, testado com Playwright, Cypress, RSpec, Karate, pytest e k6; leitor de ZIP para os artefatos do GitHub.
- Casamento do resultado também pela chave no estilo do pytest (`test_PROJ_T12_…`) e pelo nome no fim do título (describe do Playwright e do Cypress).
- **Triagem das falhas** (ADR 0015, [guia](docs/guias/mnemosine.md)): nova, recorrente, conhecida (bug aberto ligado ao caso no Zephyr) e instável, mais "voltou" para quem passou depois de falhar. Aparece no terminal, no `resumo.md`, no comentário do Zephyr, no painel (cena do Hefesto com o Zeus e placar) e nos alertas do Argos. Histórico em `saida/historico/cenarios.json`, somado ao do Argos.
- A Têmis confere o `.env` de cada executor antes de começar; a orientação do erro conhece o GitHub (404 do workflow, 422 sem `workflow_dispatch`, permissão de escrita).
- Mock: GitHub Actions como executor (disparo, execução, artefato ZIP com JUnit), casos com `issueLinks` (`MOCK_BUGS`) e os bugs PROJ-88 (aberto) e PROJ-89 (concluído).

### Alterado
- O resumo diz "Execução" no lugar de "Build", já que nem todo executor é o Jenkins.
- O Argos guarda a data de cada execução dos cenários.

## [0.13.1] - 2026-12-09

### Manutenção
- `npm run check` confere a sintaxe de todos os arquivos JavaScript (`scripts/verificar-sintaxe.mjs`), não só de três.
- Diagrama do fluxo com a Têmis (`docs/img/fluxo.png`), com a fonte em `docs/img/fonte/fluxo.html` para regerar.
- Arquitetura, guia do painel, AGENTS.md e as skills `zeus-fluxo`, `story-revisada` e `kit-automacao` alinhados com a Têmis e o erro em três linhas.
- `ehLocal` como única regra de "máquina local" (HTTPS obrigatório e padrões da Têmis); comentários desatualizados corrigidos.

## [0.13.0] - 2026-12-09

### Alterado
- Erro em três linhas: onde, o que aconteceu e **o que fazer** (linha "→"), na ordem certa e sem contradição. A orientação conhece o sistema, a etapa e o `.env` (ex.: 404 na etapa 4 → "o job X não existe: rode npm run hefesto -- jobs"). Vale para o Zeus, os comandos avulsos, o Argos e o painel (ADR 0013).
- Uma escrita que falhou com 5xx avisa que não foi repetida e pede para conferir no sistema antes de rodar de novo.
- Novas tentativas: "Jira não respondeu (ECONNREFUSED)" no lugar de "respondeu sem resposta".
- Argos:
  - analisa **todas** as execuções desde a última rodada (uma falha no meio não se perde; várias viram um alerta);
  - **explica a falha**: cenário e mensagem do JUnit, ou a linha de erro do log do console (Jenkins), ou o job e o passo (GitHub);
  - acompanha a **branch padrão** do repositório, sem PRs (`ARGOS_GITHUB_BRANCH` muda);
  - cancelado/pulado não é falha nem entra no % de sucesso; a média usa só execuções que passaram;
  - avisa **build travado** (3× a média, mínimo 10 min);
  - na primeira rodada já lê os últimos 5 builds, para os cenários terem média;
  - cenário do Zephyr aparece com o título do Jenkins; fonte com erro diz o que fazer uma vez só; a Têmis não polui mais o terminal dele.

### Adicionado
- A Têmis confere o `.env` **antes da etapa 1** (job, ciclo, tokens fora da máquina local, chave da IA, arquivo do `--feature`) e para com a lista do que falta, sem ler nem criar nada.
- Mock: job `nao-existe…` responde 404; `consoleText` dos builds; jobs das execuções e branch padrão no GitHub; um PR com falha no histórico.

## [0.12.0] - 2026-12-08

### Adicionado
- **Têmis**, supervisora dos agentes (ADR 0012, [guia](docs/guias/temis.md)):
  - **portão de revisão** antes de gravar no Zephyr: sem cenários, sem "Então", duplicados e casos demais sempre bloqueiam; critérios fracos e cenários fora do formato bloqueiam com `TEMIS_RIGOR=bloquear`;
  - **aprovação humana** (`TEMIS_APROVACAO=humana`, padrão com Jira real): `npm run temis -- aprovar <STORY>`, presa à impressão digital dos cenários;
  - **prazos por etapa** (`TEMIS_PRAZOS`) e aviso de etapa lenta pela mediana das últimas execuções;
  - **escalada** do erro com categoria e o que fazer, em `saida/temis/incidentes.md`;
  - `npm run temis -- revisar | aprovar | relatorio | incidentes`.
- Coworking: a Têmis tem mesa (com balança) e cenas para revisão, aprovação, prazo, nova tentativa e escalada; o quadro mostra "AGUARDANDO APROVAÇÃO" e o cartão do incidente traz a orientação dela.
- Skill `temis-supervisora` para o Antigravity.
- Mock: opção `instavel` para simular 503 passageiros nos testes.

### Alterado
- Nova tentativa segura: uma escrita (POST/PUT) não repete mais em 502/503/504 ou timeout, para não duplicar caso no Zephyr. Leitura repete com espera exponencial e respeita `Retry-After`.
- O Zeus grava o evento de erro antes da escalada, para o painel mostrar a sala de incidente e depois a Têmis.

## [0.11.0] - 2026-12-08

### Adicionado
- Coworking: **cronômetro por etapa** no quadro e destaque do **gargalo** (etapa mais lenta e % do tempo), também no placar e no histórico.
- **Sala de incidente**: no erro de uma etapa, o agente e o Zeus vão à mesa de reunião, a luz vermelha pisca e um cartão mostra etapa, agente e motivo resumido. O histórico registra "erro na etapa N".
- **Replay** de uma story pelo histórico ("▶ Rever"), com pausa, 1x/2x/4x e barra de posição; os eventos ao vivo esperam e entram ao sair.
- **Modo TV** (`?tv=1`): placar grande, legenda do momento, troca automática de andar e botão de tela cheia.
- A demonstração ganhou a PROJ-105, que falha no Jenkins (401) para mostrar a sala de incidente.

## [0.10.0] - 2026-12-08

### Alterado
- Erros resumidos por etapa: o terminal mostra só a etapa que falhou ("✗ Etapa 1/5 · Hermes · ler a story…") e o motivo em uma linha, com o que fazer (401, 403, 404, 400, 5xx, sem conexão). O painel recebe o mesmo resumo no balão do agente que falhou.
- O Argos usa o mesmo resumo para fontes sem resposta.
- `DEBUG=1` mostra a pilha completa quando precisar.

## [0.9.1] - 2026-12-08

### Corrigido
- Erro de conexão claro no lugar de "fetch failed": diz o endereço e o motivo (ex.: `ECONNREFUSED`) e, em `localhost`, lembra de abrir o `npm run mock`.

## [0.9.0] - 2026-12-08

### Adicionado
- Integração com o **QA Automation Kit** por arquivos (ADR 0011): `saida/<STORY>/story.json` (critérios avaliados pela Atena) e `casos.json` (cenário → chave e tag do caso no Zephyr), gravados pela Atena e pelo Zeus.
- Em `DRY_RUN`, `casos.json` marca `"simulado": true` e não traz tag.
- Skill `kit-automacao` no Antigravity: da story ao teste automatizado com o kit.
- Guia `docs/guias/qa-automation-kit.md` com o diagrama da integração.

## [0.8.1] - 2026-12-08

### Documentação
- README e guias com imagens: diagrama do fluxo, fluxo revisado, GIF do coworking, coworking completo, Argos no terminal, alerta do Argos e caixa de monitoramento (`docs/img/`).
- Contagem de testes e de skills atualizada.

## [0.8.0] - 2026-12-08

### Adicionado
- **Argos** (`npm run argos`): agente fixo e somente leitura que, a cada `ARGOS_INTERVALO_MIN` minutos, consulta os builds do Jenkins, as execuções do GitHub Actions e os resultados do Zephyr com o tempo de cada cenário (ADR 0010).
- Alertas de pipeline que falhou ou voltou, pipeline ou cenário mais lento que a média, cenário instável e fonte sem resposta, sem repetir o mesmo alerta.
- `saida/argos/resumo.md` e `estado.json`; `npm run argos -- uma` para uma rodada só.
- Integração de leitura com o GitHub Actions (`GITHUB_TOKEN` opcional, fine-grained e só leitura).
- No coworking: mesa do Argos, telão com a luz de cada pipeline e a caixa "Monitoramento · Argos"; nos alertas ele vai até o Hefesto, a Atena ou o Zeus.
- Skill `argos-monitor` no Antigravity.
- Mock com histórico de exemplo (builds, workflows e resultados); `MOCK_HISTORICO=false` desliga.
- Guia do Argos com a tarefa agendada do Windows para ele iniciar sozinho.

## [0.7.0] - 2026-12-08

### Alterado
- O painel virou um coworking: uma sala aberta com uma mesa por agente, distribuídas automaticamente (ADR 0009).
- Resolução maior: o desenho acompanha a tela e a densidade de pixels; personagens maiores, com acessórios próprios.
- Cada evento vira uma cena entre os agentes: bilhete do Zeus, story entregue pelo Hermes à Atena, cenários para o Hermes, casos para o Hefesto, relatório do build de volta, comemoração no fim. As cenas aceleram quando os eventos chegam mais rápido que a animação.
- Estações no térreo: quiosque do Jira, arquivo do Zephyr, rack do Jenkins, quadro do fluxo e café.

### Adicionado
- Andares: cada sala comporta 10 agentes; o 11º sobe para o 1º andar (Laboratório) e o 21º para o 2º andar (Terraço). Agentes e papéis trocam de andar pelo elevador.
- Botões de andar e "Seguir a ação" (só mudam a visão; o painel continua somente leitura).
- Agente com nome novo nos eventos ganha mesa automaticamente.
- Demonstração com mais agentes: `?demo=1&agentes=14`.
- Teste que garante que a página só usa `EventSource` (sem `fetch`, formulários ou WebSocket).

## [0.6.0] - 2026-12-08

### Adicionado
- Painel dos agentes (`npm run painel`): escritório em pixel art com as salas da Atena, do Hermes, do Hefesto e do Zeus, placar, feed de atividade e histórico de stories, em tempo real (ADR 0008).
- Modo demonstração do painel (`?demo=1`).
- Eventos dos agentes em `saida/eventos.jsonl`, com segredos mascarados (`EVENTOS=off` desliga).
- Guia do painel em `docs/guias/painel.md`.

### Alterado
- README enxuto como porta de entrada; detalhes em `docs/guias/` (Jira e Zephyr, Jenkins, Atena).
- Documentação de rede corporativa (CA interna e proxy), conta de serviço e privacidade no Antigravity.

## [0.5.0] - 2026-12-08

### Adicionado
- `npm run zeus -- <STORY> --feature <arquivo>`: executa o `.feature` revisado pelo QA ou pela IDE, sem gerar de novo (ADR 0007).
- Reaproveitamento de casos: cenário com `@PROJ-T…` não cria caso novo; as chaves novas são gravadas no próprio arquivo.
- `JIRA_CAMPO_CRITERIOS`: critérios de aceite em campo próprio do Jira (texto, lista ou ADF).
- `npm run hermes -- campos <STORY>`: lista os campos da story para achar o campo dos critérios.
- Skill `story-revisada` no Antigravity: avaliar → gerar → revisar com o QA → simular → executar.
- Story `PROJ-105` no mock, com critérios em campo próprio.

## [0.4.0] - 2026-12-08

### Adicionado
- Documentação em `docs/`: arquitetura, configuração, operação, segurança e ADRs.
- CI no GitHub Actions: testes em Linux e Windows, varredura de segredos e Gitleaks.
- `Dockerfile` e `Jenkinsfile` para rodar os agentes na esteira.
- `npm run check`: sintaxe + varredura de segredos sem dependências.
- Governança: LICENSE proprietária, CONTRIBUTING, SECURITY, templates de PR e issues, CODEOWNERS.

### Alterado
- Código em camadas: `src/agentes`, `src/integracoes`, `src/core` e `src/cli` (ADR 0006).
- Testes separados em `test/unit`, `test/integracao` e `test/projeto`.
- Stories de exemplo do mock em `mock/dados/stories.json`.

## [0.3.0] - 2026-12-08

### Adicionado
- Atena avalia a qualidade dos critérios de aceite antes de gerar cenários (`npm run atena -- avaliar`).
- `ATENA_BLOQUEAR_VAGOS` para parar o fluxo com critério vago.
- Story `PROJ-104` no mock, mal escrita, para demonstração.

## [0.2.0] - 2026-12-08

### Adicionado
- Atena com IA opcional (Gemini ou Claude), com validação, cobertura garantida pelas regras e dados mascarados.
- Pacote do Antigravity: 4 skills e 2 rules em `.agents/`.

## [0.1.0] - 2026-12-08

### Adicionado
- Agentes Atena, Hermes, Hefesto e Zeus.
- Mock local de Jira, Zephyr e Jenkins.
- Hefesto: parâmetros do job, crumb CSRF, lista de jobs e motivo das falhas a partir do JUnit.
- Fluxo validado contra o Jenkins real (job `karate-api-tests`).
