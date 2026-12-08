# agentes-qa-hub

[![CI](https://github.com/David-Nascimento/agentes-qa-hub/actions/workflows/ci.yml/badge.svg)](https://github.com/David-Nascimento/agentes-qa-hub/actions/workflows/ci.yml)
![Node.js 22+](https://img.shields.io/badge/node-22%2B-4C9A2A)
![Dependências: 0](https://img.shields.io/badge/depend%C3%AAncias-0-4C9A2A)
![Licença: proprietária](https://img.shields.io/badge/licen%C3%A7a-propriet%C3%A1ria-lightgrey)

Agentes de IA para QA: da story no Jira ao resultado no ciclo do Zephyr Scale, passando pelo Jenkins. Quatro agentes, cada um com uma responsabilidade:

```
Story (Jira) → Atena (avalia critérios + cenários) → Hermes (casos no Zephyr) → Hefesto (build no Jenkins) → Hermes (resultados no ciclo)
                                         Zeus orquestra tudo
```

| Agente | Arquivo | O que faz |
| --- | --- | --- |
| **Atena** | `src/agentes/atena/` | Avalia a **qualidade dos critérios de aceite** e gera cenários BDD (Gherkin pt-BR). Por **regras** (padrão) ou com **IA** (Gemini ou Claude), que sugere também cenários negativos e de borda. |
| **Hermes** | `src/agentes/hermes.js` | Jira + Zephyr Scale **Server/DC** (API ATM `/rest/atm/1.0`): lê a story, cria os casos (`PROJ-T…`) ligados a ela e grava o resultado de cada caso no ciclo. |
| **Hefesto** | `src/agentes/hefesto.js` | Jenkins: dispara o job (com ou sem parâmetros), espera a fila e o build e lê o relatório JUnit (`testReport`). |
| **Zeus** | `src/agentes/zeus.js` | Orquestra o fluxo, casa cada resultado do Jenkins com o caso do Zephyr e grava `saida/<STORY>/`. |

Sem dependências: só Node.js **22.9+**. Nenhum segredo fica no código: tudo vem do `.env`.

## Estrutura

```
agentes-qa-hub/
├── src/
│   ├── cli/            comandos npm run …
│   ├── agentes/        regras de QA: atena/, hermes, hefesto, zeus
│   ├── integracoes/    chamadas HTTP: jira-zephyr, jenkins, ia
│   └── core/           config (.env), HTTP com retry, log
├── mock/               Jira, Zephyr, Jenkins e IA falsos + dados/stories.json
├── test/               unit/ · integracao/ · projeto/
├── docs/               arquitetura, configuração, operação, segurança, adr/
├── .agents/            skills e rules do Antigravity
├── scripts/            varredura de segredos
├── .github/            CI, templates de PR e issues, CODEOWNERS
├── Dockerfile · Jenkinsfile
└── CHANGELOG · CONTRIBUTING · SECURITY · LICENSE
```

| Documento | Para quê |
| --- | --- |
| [Arquitetura](docs/arquitetura.md) | Camadas, fluxo do Zeus e como o resultado volta para o caso certo |
| [Configuração](docs/configuracao.md) | Todas as variáveis do `.env` e perfis prontos |
| [Operação](docs/operacao.md) | Comandos, saídas e solução de problemas |
| [Segurança](docs/seguranca.md) | Segredos, HTTPS, DRY_RUN e privacidade com IA |
| [Decisões (ADR)](docs/adr/) | Por que o projeto é como é |

## 1. Rodar contra o mock (sem tocar em nada real)

```powershell
git clone https://github.com/David-Nascimento/agentes-qa-hub.git
cd agentes-qa-hub
copy .env.example .env
npm test                      # 54 testes: unidade, integração com o mock e pacote do Antigravity
npm run check                 # sintaxe + varredura de segredos

# terminal 1
npm run mock                  # Jira + Zephyr + Jenkins falsos em http://localhost:8089

# terminal 2
npm run zeus -- PROJ-101
```

Resultado esperado: 4 casos criados (`PROJ-T1`…`PROJ-T4`), build `UNSTABLE`, **3 ok e 1 falha** (o mock reprova de propósito o cenário de conta bloqueada, para mostrar o caminho da falha). Confira:

- `saida/PROJ-101/PROJ-101.feature`: cenários com a tag do caso (`@PROJ-T3`)
- `saida/PROJ-101/resumo.md` e `relatorio.json`
- `http://localhost:8089/__estado`: tudo o que os agentes criaram no "Jira" e no "Jenkins"

Outros comandos:

```powershell
npm run atena -- PROJ-102                     # só gera os cenários (não cria nada)
npm run hermes -- story PROJ-101
npm run hefesto -- jobs                       # lista os jobs do Jenkins
npm run hefesto -- karate-api-tests --param AMBIENTE=des
$env:MOCK_FALHAR=""; npm run mock             # mock com tudo passando
```

## Qualidade dos critérios de aceite

Critério vago gera cenário vago. Antes de gerar qualquer cenário, a Atena avalia cada critério, localmente e sem IA, e aponta:

| Problema | Exemplo | Sugestão da Atena |
| --- | --- | --- |
| Termo vago | "deve ser **rápido**", "mensagem **adequada**", "**etc.**" | Troque por algo medível: "em até 2 segundos", a mensagem exata |
| Sem resultado esperado | "Cliente cria carrinho" | Complete com "então <o que o usuário vê>" |
| Limite sem número | "limite **máximo** de itens" | Informe o valor: "até 10 itens" |
| Várias ações | dois "quando" no mesmo critério | Um critério por ação |
| Fora do formato | texto livre | "Dado <contexto>, quando <ação>, então <resultado>" |

```powershell
npm run atena -- avaliar PROJ-104     # story mal escrita do mock, nota 25/100
```

O resultado fica em `saida/<STORY>/avaliacao-criterios.md`, pronto para levar ao refinamento. No `.feature`, cada cenário que veio de um critério vago ganha o comentário `# ATENÇÃO`. O Zeus sempre mostra a nota; com `ATENA_BLOQUEAR_VAGOS=true`, ele **para antes de criar casos** quando há critério vago.

## Atena com IA (opcional)

Por padrão a Atena usa regras: `Dado…, quando…, então…` vira passos e critério livre sai marcado `# REVISAR`. Com IA ligada, ela pede os cenários a um modelo e:

- **valida** a resposta (passos em Gherkin, um `Quando` por cenário, critério existente);
- garante **cobertura**: critério que a IA esquecer entra pelas regras;
- marca os cenários com `@negativo` ou `@borda` e avisa no topo do `.feature` que foram sugeridos por IA;
- **volta para as regras** se o modelo estiver fora do ar ou responder fora do formato. O fluxo nunca quebra por causa da IA.

```
IA_PROVIDER=gemini          # ou anthropic
IA_API_KEY=<sua chave>
```

**Privacidade:** antes de enviar, a Atena mascara e-mails, tokens, números longos (CPF, conta, telefone) e URLs da story. Mesmo assim, o título e os critérios vão para o provedor de IA. Com o Jira da empresa, confira a política interna antes de ligar.

Para testar sem chave real, aponte para o mock: `IA_PROVIDER=gemini`, `IA_API_KEY=qualquer`, `IA_URL=http://localhost:8089`.

## 2. Jenkins de verdade (devops-observability-stack)

1. Suba o stack: `docker compose up -d` na pasta do seu stack (ex.: [DevOps-Observability-Stack](https://github.com/David-Nascimento/DevOps-Observability-Stack)).
2. Gere um API token. O lugar muda conforme a versão do Jenkins: abra `http://localhost:8080/me/security` (versões novas) ou `http://localhost:8080/me/configure` (versões antigas) e procure a seção **API Token**. Sem essa seção, dá para usar a **senha** do usuário em `JENKINS_TOKEN`: o Hefesto pega o crumb (CSRF) sozinho.
3. No `.env`: `JENKINS_URL=http://localhost:8080`, `JENKINS_USER`, `JENKINS_TOKEN` e `JENKINS_JOB` (job em pasta: `pasta/job`).
4. O job precisa **publicar o JUnit** para o Hefesto ler os resultados. O `Jenkinsfile` do `karate-api-framework` já faz isso (`junit … target/karate-reports/*.xml`).
5. Job com parâmetros (o do Karate tem `AMBIENTE`, `TAGS` e `THREADS`): defina os padrões em `JENKINS_PARAMS`, separados por `;`, por exemplo `JENKINS_PARAMS=AMBIENTE=des;TAGS=@smoke;THREADS=2`. O `--param` da linha de comando tem prioridade.
6. Teste só o Hefesto: `npm run hefesto`.

Para o Zeus casar o resultado com o caso, o nome do cenário no relatório precisa **conter a chave do caso** (`PROJ-T12 …`) ou ser **igual ao nome** gerado pela Atena. Por isso o `.feature` já sai com a chave no nome do cenário.

## Na empresa: gerar → revisar → executar

Sem chave de LLM, quem melhora os cenários é o QA com o agente da IDE (no Antigravity, a skill `story-revisada` conduz tudo). O `.feature` revisado vira a fonte da verdade:

```powershell
npm run hermes -- campos PROJ-101       # só se os critérios ficam num campo próprio → JIRA_CAMPO_CRITERIOS
npm run atena -- avaliar PROJ-101       # nota dos critérios + sugestões para o refinamento
npm run atena -- PROJ-101               # rascunho em saida/PROJ-101/PROJ-101.feature
# QA + IDE revisam o .feature (passos concretos, negativos, bordas)
npm run zeus -- PROJ-101 --feature saida/PROJ-101/PROJ-101.feature   # primeiro com DRY_RUN=true
```

- O Zeus **não gera nada de novo**: executa o que está no arquivo.
- Cenário com `@PROJ-T…` reaproveita o caso; cenário novo vira caso novo, e a chave é gravada **no próprio arquivo**, preservando os comentários do revisor. Rodar de novo não duplica nada no Zephyr.
- Com `DRY_RUN=true`, o arquivo revisado não é tocado: o resultado aparece em `PROJ-101.dry-run.feature`.

## 3. Jira / Zephyr de verdade

1. Comece **sempre** com `DRY_RUN=true`: lê a story e simula o resto, sem criar nada.
2. `.env`: `JIRA_URL=https://…`, `JIRA_AUTH=bearer` + `JIRA_TOKEN` (PAT do Data Center) ou `basic` + `JIRA_USER`/`JIRA_TOKEN`, `JIRA_PROJECT` e `ZEPHYR_CYCLE` (ciclo de teste, de preferência um ciclo **só para testes**).
3. Confirme os endpoints da sua versão do Zephyr Scale Server/DC (estão no topo de `hermes.js`).
4. Depois `DRY_RUN=false` e uma story de teste.

## Resultado validado

Teste local com o **Jenkins real** (job `karate-api-tests` do [karate-api-framework](https://github.com/David-Nascimento/karate-api-framework)) e o Jira/Zephyr no mock, com a story `PROJ-103`, que espelha os cenários `@smoke` do Karate:

```text
[Zeus] 1/5 Lendo a story PROJ-103
[Atena] 4 cenário(s)
[Hermes] Caso PROJ-T1 criado: Login com credenciais válidas retorna token Bearer
...
[Hefesto] karate-api-tests #10 terminou: SUCCESS
[Hermes] PROJ-T1 → Pass no ciclo PROJ-C1
...
[Zeus] Pronto: 4 ok, 0 falha, 0 sem resultado → saida/PROJ-103
```

| Caso | Cenário | Status | Tempo |
| --- | --- | --- | --- |
| PROJ-T1 | Login com credenciais válidas retorna token Bearer | ✅ pass | 1.66s |
| PROJ-T2 | Cliente cria carrinho com produto em estoque | ✅ pass | 4.02s |
| PROJ-T3 | Cadastrar produto como administrador | ✅ pass | 1.80s |
| PROJ-T4 | Cadastrar usuário com dados válidos | ✅ pass | 0.60s |

Quando um cenário falha, o Hefesto mostra o motivo tirado do stack trace do JUnit (a exceção, não só a linha da feature).

## Na esteira

**Docker:**

```bash
docker build -t agentes-qa-hub .
docker run --rm --env-file .env -v "$(pwd)/saida:/app/saida" agentes-qa-hub zeus PROJ-101
```

A imagem roda sem root e nunca leva o `.env`.

**Jenkins:** o `Jenkinsfile` roda os testes do projeto e, com o parâmetro `STORY`, o fluxo do Zeus. Ele começa com `DRY_RUN` ligado, pega os tokens das credenciais do Jenkins (`agentes-jira-token`, `agentes-jenkins` e, com IA, `agentes-ia-key`) e arquiva `saida/**` no build.

**CI (GitHub Actions):** em todo push e PR, roda os testes em Linux e Windows (Node 22 e 24), a varredura de segredos, o Gitleaks no histórico completo e o build da imagem Docker.

## Segurança

- `.env` e `saida/` estão no `.gitignore`. `npm run check` e o CI procuram segredos em todo arquivo versionado.
- Fora de `localhost`, o token só trafega por **HTTPS** (o agente recusa `http://`).
- Tokens são mascarados (`***`) em logs, erros e relatórios.
- Detalhes em [docs/seguranca.md](docs/seguranca.md). Para reportar uma vulnerabilidade, veja [SECURITY.md](SECURITY.md).

## No Antigravity

Abra a pasta do projeto como workspace. O Antigravity carrega sozinho:

| Onde | O que é | Quando entra |
| --- | --- | --- |
| `AGENTS.md` | Papéis e regras do projeto | Sempre |
| `.agents/skills/atena-cenarios` | Gera os cenários de uma story | Pedido de cenários, ou `/atena-cenarios` |
| `.agents/skills/hermes-jira` | Lê story e grava resultado no Zephyr | Pedido sobre Jira, ou `/hermes-jira` |
| `.agents/skills/hefesto-jenkins` | Roda job e explica falhas | Pedido sobre Jenkins, ou `/hefesto-jenkins` |
| `.agents/skills/zeus-fluxo` | Fluxo completo da story | "Teste a story X de ponta a ponta", ou `/zeus-fluxo` |
| `.agents/skills/story-revisada` | Gerar → revisar com o QA → executar (sem LLM) | "Prepare e rode os testes da story X", ou `/story-revisada` |
| `.agents/rules/cenarios-gherkin.md` | Padrão dos `.feature` | Ao mexer em `*.feature` |
| `.agents/rules/jira-jenkins-reais.md` | Cuidados fora do mock | Quando o agente vai usar Jira/Jenkins reais |

As skills chamam os comandos `npm run …` do projeto: o Antigravity orquestra e explica, e a lógica fica no código testado. Exemplo de pedido: *"Rode o fluxo da PROJ-103 no Jenkins real e me explique as falhas"*.

## Próximos passos

- Validar a Atena com uma chave real do Gemini ou do Claude.
- Conectar ao Jira/Zephyr real (primeiro com `DRY_RUN=true`).
- Abrir bug no Jira para cada falha (o QA HUB IA já faz isso: `reportBug` em `qa-ai-agent/server/jira.js`).

## Contribuição e licença

Veja [CONTRIBUTING.md](CONTRIBUTING.md) e o histórico em [CHANGELOG.md](CHANGELOG.md).

Código publicado **apenas para consulta**, sob [licença proprietária](LICENSE): uso, cópia ou adaptação dependem de autorização do autor.
