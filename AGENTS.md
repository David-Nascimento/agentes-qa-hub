# Instruções para agentes de IA (Antigravity, Claude Code, Gemini CLI)

Projeto: agentes de QA em Node.js 22.13+, sem dependências (ESM, `node:test`). Arquitetura em `docs/arquitetura.md`; decisões em `docs/adr/`.

## Camadas (dependência sempre para baixo: cli, painel → agentes → integracoes, dados → core)

- `src/cli/index.js`: comandos `npm run …`.
- `src/agentes/`: regras de QA, `DRY_RUN`, quando parar.
  - **Atena** (`atena/cenarios.js`): critérios de aceite → cenários Gherkin pt-BR. Modo regras: funções puras, sem rede. Modo IA (`gerarCenariosComIA`): recebe o cliente de IA injetado, valida a resposta e volta para as regras em qualquer falha.
  - **Atena · feature** (`atena/feature.js`): lê o `.feature` revisado (fonte da verdade, ADR 0007), inclusive Esquema do Cenário com Exemplos (um caso por esquema; ADR 0029), e grava nele as chaves dos casos novos, sem mexer no resto. Funções puras.
  - **Atena · pacote** (`atena/pacote.js`): `story.json` e `casos.json` para o QA Automation Kit (ADR 0011). Funções puras; nunca pôr a descrição completa nem chave simulada como tag.
  - **Atena · critérios** (`atena/criterios.js`): qualidade dos critérios de aceite (termos vagos, sem resultado, limite sem número). Local, sem IA, funções puras.
  - **Hermes** (`hermes.js`): story, casos e resultados no Jira/Zephyr.
  - **Hefesto** (`hefesto.js`): executa os testes (`EXECUTOR`: jenkins, github, local, junit; ADR 0014) e devolve o resultado de cada um.
  - **Íris** (`iris.js`): escolhe as camadas de cada story pelos sinais dela (ADR 0018) e mede a cobertura por camada (API, web, app; ADR 0016). Regras puras.
  - **Mnemósine** (`mnemosine.js`): memória dos testes (ADR 0015 e 0017): triagem nova/recorrente/conhecida/instável, memória de erros por assinatura e busca de bug aberto no Jira; arquivos em `saida/historico/`. A única escrita é o bug de falha nova (ADR 0030), só com `MNEMOSINE_BUGS=abrir` (fluxo inteiro, sem `DRY_RUN`) ou pelo comando `abrir-bugs` da pessoa; sempre procura o rótulo `erro-<assinatura>` antes, para não duplicar.
  - **Jano** (`jano.js`): porteiro dos agentes de fora (ADR 0025). Lê `registro/<nome>.json`, diz quem entra em cada ponto do fluxo (`leitura`, `cenarios`, `casos`, `execucao`, `fim`) e chama por comando (JSON no stdin/stdout) ou URL, com tempo-limite e dados mascarados. Regras puras; a chamada nunca lança (falha vira parecer `falha`). Nunca registrar token no arquivo: só `tokenEnv`.
  - **Héstia** (`hestia.js`): guardiã do escritório (ADR 0026). `npm run escritorio` deixa tudo de pé; `npm run pedir` enfileira. Pega pedidos do banco (até `ZEUS_PARALELO`), passa ao Zeus a `retomada` do pedido e as tarefas (`cenarios`, `casos`, `executar`, `gravar`), anota o fim. Um escritório por banco (trava com sinal de vida); órfãos voltam para a fila ao abrir. Passa `retomando` ao Zeus quando o pedido já caiu antes: o Hermes procura no Zephyr antes de criar.
  - **Eco** (`eco.js`): avisos fora do terminal (ADR 0031). Destino do barramento registrado pelo CLI; manda para Teams, webhook ou e-mail (SMTP mínimo, TLS) a escalada, a aprovação pendente, o bug aberto e o incidente resolvido. Nunca decide nem aprova; nunca lança. URL dos webhooks e senha do SMTP só no `.env`.
  - **Cairós** (`cairos.js`): quadro do Jira (ADR 0032). Reconhece as colunas "pronto para teste" e "em teste" (sinônimos pt/en + `QUADRO_COLUNAS_*`) pelos status do projeto e enfileira a story que **cai** nelas, com as tarefas da coluna; memória na tabela `quadro`. Só lê o Jira; escreve só na fila local. Regras puras (`reconhecerColunas`, `montarJql`, `decidir`).
  - **Cada funcionalidade nova é um agente** com nome, arquivo, guia, ADR, comando (`npm run <agente>`), skill e personagem no painel.
  - **Zeus** (`zeus.js`): orquestra e grava `saida/<STORY>/`. Em cada ponto do fluxo chama os agentes registrados que o Jano indicar (`agentesNoPonto`) e junta os pareceres no relatório. Recebe `retomada` (`ler`/`gravar`, sem conhecer o banco) e grava um ponto de controle por etapa; com ele, não gera de novo, não cria caso, não dispara build nem grava resultado duas vezes. `ate` para o fluxo na tarefa pedida. Várias stories: `executarVarias` (até `ZEUS_PARALELO`), cada uma em `comStory` para os eventos e logs saírem com a story certa (ADR 0024).
  - **Argos** (`argos.js`): agente fixo e **somente leitura** (ADR 0010). Vigia Jenkins, GitHub Actions e Zephyr em laço; regras de alerta são funções puras. Nunca adicionar escrita aqui.
  - **Têmis** (`temis.js`): supervisora (ADR 0012). Prazos por etapa, escalada de erros e portão de revisão antes de o Hermes gravar no Zephyr, com aprovação humana fora da máquina local. Regras puras. Nunca aprovar por conta própria nem afrouxar o portão para "destravar" um fluxo.
- `src/integracoes/`: só HTTP. `jira-zephyr.js`, `jenkins.js`, `github.js` (Actions, leitura, usado pelo Argos), `github-execucao.js` (dispara workflow para o Hefesto), `ia.js` (catálogo de provedores em três formatos: Anthropic, Gemini e OpenAI Chat Completions; ADR 0022; + `mascararDados`).
- `src/dados/`: banco do escritório com `node:sqlite` (ADR 0026): `banco.js` (WAL, migrações em `MIGRACOES`, nunca editar uma publicada: criar a próxima), `fila.js`, `pontos.js`, `eventos.js` (barramento), `incidentes.js`, `quadro.js`, `trava.js`. Só guarda e busca: nenhuma regra de QA, nenhuma chamada externa.
- `src/core/`: `config.js` (.env, HTTPS obrigatório), `erros.js` (erro em três linhas: `ErroEtapa`, `resumirErro`, `orientar`, `erroCom`; ADR 0013), `http.js` (erros sem segredo), `tentativas.js` (nova tentativa segura: escrita só repete 429 e falha antes de conectar), `junit.js` e `zip.js` (formatos, puros), `log.js`, `eventos.js` (saida/eventos.jsonl e destinos registrados com `adicionarDestino`: o CLI registra o banco; `comStory` põe a story em todo evento, ADR 0024). O `core` não importa `dados/`.
- `src/painel/`: back em `servidor.js` (entrega só `web/`, lê o banco só para leitura ou o `.jsonl`, SSE) e front em `web/` (`index.html`, `estilo.css`, `js/` por assunto, carregados em ordem; só `principal.js` começa a rodar coisas; `estado.js` não toca em tela) (ADR 0027). Nada de script embutido no HTML. Coworking em 2.5D, à noite, com uma sala por agente (ADR 0020 e 0021). Todos ficam nas mesas; só o Hermes, mensageiro, anda levando as demandas pelo fluxo (`MENSAGEIRO`, `r.levar`; ADR 0023). Em cenas, `r.andar` só para o mensageiro; os outros saem da mesa só para o café (sem fluxo) e para a sala de incidente (`erro`, `escalada`). Painel **somente leitura** (ADR 0008 e 0009). Nunca adicionar rota que escreva ou que fale com Jira/Jenkins; a página só usa `EventSource`. Até 10 agentes por andar (`POR_ANDAR`). Um fluxo por story (`fluxos`). Incidentes: o front só mostra (`incidente_aberto`/`incidente_resolvido` e o retrato `event: incidentes`); a regra é da Têmis (`decidirIncidentes`, ADR 0028). Nenhuma regra de negócio no front.

## Regras

- Nunca escreva tokens em código, testes, skills, rules ou logs: só no `.env` e nos perfis `.env.<ambiente>` (fora do Git; ADR 0019). Valores de teste são fictícios.
- Contra Jira/Jenkins reais, rode primeiro com `DRY_RUN=true`.
- Nada da story vai para a IA sem passar por `mascararDados`. A IA fica desligada por padrão (`IA_PROVIDER` vazio).
- Toda mudança passa em `npm test` e `npm run check`.
- Rota nova do Jira, Jenkins ou IA → a mesma rota no mock (`mock/servidor.js`) e um teste em `test/integracao/`.
- Função pura nova → teste em `test/unit/`.
- Decisão técnica relevante → novo ADR em `docs/adr/`.
- Mantenha `README.md`, `docs/` e `CHANGELOG.md` atualizados a cada ajuste.
