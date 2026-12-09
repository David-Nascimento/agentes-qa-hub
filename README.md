# agentes-qa-hub

[![CI](https://github.com/David-Nascimento/agentes-qa-hub/actions/workflows/ci.yml/badge.svg)](https://github.com/David-Nascimento/agentes-qa-hub/actions/workflows/ci.yml)
![Versão 0.13.1](https://img.shields.io/badge/vers%C3%A3o-0.13.1-4C9A2A)
![Node.js 22+](https://img.shields.io/badge/node-22%2B-4C9A2A)
![Dependências: 0](https://img.shields.io/badge/depend%C3%AAncias-0-4C9A2A)
![Licença: proprietária](https://img.shields.io/badge/licen%C3%A7a-propriet%C3%A1ria-lightgrey)

Agentes de IA para QA: da story no Jira ao resultado no ciclo do Zephyr Scale, passando pelo Jenkins.

![Fluxo: story no Jira → Atena → Hermes → Hefesto → resultado no Zephyr; o Zeus orquestra, a Têmis supervisiona e revisa antes de gravar, e o Argos vigia as pipelines](docs/img/fluxo.png)

![Coworking dos agentes em ação: o Hermes busca a story no Jira e entrega à Atena](docs/img/coworking.gif)

| Agente | O que faz |
| --- | --- |
| **Atena** | Avalia a **qualidade dos critérios de aceite**, gera cenários BDD (Gherkin pt-BR) por regras ou com IA e lê o `.feature` revisado pelo QA. |
| **Hermes** | Jira + Zephyr Scale **Server/DC**: lê a story, cria os casos ligados a ela e grava o resultado de cada caso no ciclo. |
| **Hefesto** | Jenkins: dispara o job, acompanha fila e build, lê o JUnit e explica o motivo de cada falha. |
| **Zeus** | Orquestra o fluxo, casa cada resultado com o caso certo e gera `.feature`, resumo e relatório. |
| **Argos** | Agente fixo, **só leitura**: a cada 5 minutos, sozinho, vigia as pipelines do Jenkins e do GitHub Actions e o tempo dos cenários no Zephyr. Avisa de falha, lentidão e cenário instável. [Guia](docs/guias/argos.md). |
| **Têmis** | Supervisora: cronometra as etapas e cobra prazo, tenta de novo só quando é seguro, escala o erro com o que fazer e **revisa os cenários antes de gravar no Zephyr**, com aprovação humana no Jira real. [Guia](docs/guias/temis.md). |

**Sem dependências** (só Node.js 22.9+), **nenhum segredo no código**, **HTTPS obrigatório** fora do localhost e **`DRY_RUN`** para simular antes de escrever em sistemas reais.

## Início rápido (mock, sem tocar em nada real)

```powershell
git clone https://github.com/David-Nascimento/agentes-qa-hub.git
cd agentes-qa-hub
copy .env.example .env
npm test                      # 100 testes
npm run mock                  # terminal 1: Jira, Zephyr, Jenkins e IA falsos em localhost:8089
npm run zeus -- PROJ-101      # terminal 2: fluxo completo
```

Resultado: 4 casos criados, **3 ok e 1 falha** (o mock reprova de propósito a "conta bloqueada", para mostrar o caminho da falha). Veja `saida/PROJ-101/` e `http://localhost:8089/__estado`.

Outras demonstrações do mock:

| Story | Mostra |
| --- | --- |
| `PROJ-103` | Os 4 cenários `@smoke` do Karate; com o Jenkins real, 4/4 aprovados |
| `PROJ-104` | Story mal escrita: `npm run atena -- avaliar PROJ-104` dá nota 25/100 |
| `PROJ-105` | Critérios num campo próprio do Jira (`JIRA_CAMPO_CRITERIOS=customfield_10500`) |

## Com o QA Automation Kit: da story ao teste automatizado

O [QA Automation Kit](docs/guias/qa-automation-kit.md) projeta e escreve os testes no padrão do repositório de automação. Os agentes deixam em `saida/<STORY>/` o `story.json` (critérios avaliados pela Atena) e o `casos.json` (a chave de cada caso no Zephyr); o kit lê os dois, projeta os testes e põe a tag `@PROJ-T12` em cada teste automatizado, para o resultado do Jenkins voltar ao caso certo. No Antigravity, a skill `kit-automacao` conduz o fluxo.

![Agentes e kit trocam arquivos em saida/<STORY>/](docs/img/integracao-kit.png)

## Têmis: supervisão e revisão antes de gravar

Antes de o Hermes criar casos no Zephyr, a Têmis revisa os cenários (sem "Então", duplicados, casos demais, critérios fracos) e, com Jira real, espera a aprovação de uma pessoa:

```powershell
npm run zeus -- PROJ-101            # para depois da revisão: "Aguardando aprovação"
npm run temis -- aprovar PROJ-101   # você confere saida/PROJ-101/ e aprova
npm run zeus -- PROJ-101            # agora grava
npm run temis -- relatorio          # como foi o dia
```

Ela também cobra o prazo de cada etapa, repete só os pedidos seguros (nunca uma escrita que pode duplicar caso) e, quando o fluxo para, diz a categoria do erro e o que fazer. [Guia da Têmis](docs/guias/temis.md).

| Revisão ok: o Hermes pode gravar | Erro escalado na sala de incidente |
| --- | --- |
| ![A Têmis libera a gravação](docs/img/temis-revisao.png) | ![A Têmis orienta o que fazer com o 401](docs/img/temis-escalada.png) |

## Argos: monitoramento contínuo

```powershell
npm run argos              # fica rodando; uma consulta a cada ARGOS_INTERVALO_MIN minutos
npm run argos -- uma       # uma consulta só
```

Configure no `.env` o que vigiar (`ARGOS_JENKINS_JOBS`, `ARGOS_GITHUB_REPOS`, `ARGOS_CICLOS`) e, para repositório privado, um `GITHUB_TOKEN` só de leitura. O resultado fica em `saida/argos/resumo.md` e no coworking. Para ligar junto com o Windows, veja o [guia do Argos](docs/guias/argos.md).

![Exemplo de saída do Argos no terminal](docs/img/argos-terminal.png)

| No coworking, o Argos leva cada alerta a quem precisa saber | Caixa de monitoramento |
| --- | --- |
| ![O Argos avisa o Hefesto que o build falhou](docs/img/argos-alerta.png) | ![Pipelines e cenários mais lentos](docs/img/argos-monitoramento.png) |

## Coworking dos agentes

```powershell
npm run painel        # http://localhost:4848 — ou ?demo=1 para a demonstração
```

Um coworking em pixel art onde cada evento vira uma cena entre os agentes: o Zeus passa o bilhete da etapa, o Hermes busca a story no quiosque do Jira e entrega à Atena, a Atena manda os cenários, o Hefesto roda o build no rack do Jenkins e leva o relatório. Cada sala comporta 10 agentes; do 11º em diante eles vão para o andar de cima (Laboratório, depois Terraço) e descem de elevador quando são chamados. Placar, atividade e histórico ficam abaixo. É **somente leitura**: só observa os eventos, não fala com Jira nem Jenkins. [Guia do painel](docs/guias/painel.md).

![Coworking completo: escritório, atividade, monitoramento e histórico](docs/img/painel-completo.png)

Recursos para acompanhar o time:

| Recurso | O que faz |
| --- | --- |
| ⏱️ Cronômetro e gargalo | O quadro mostra quanto durou cada etapa e destaca em laranja a mais lenta ("gargalo: build 31%") |
| 🚨 Sala de incidente | Quando uma etapa falha, o agente e o Zeus vão para a mesa de reunião, a luz vermelha pisca e um cartão mostra a etapa e o motivo |
| ▶ Replay | No histórico, "Rever" reapresenta uma story, com pausa, 1x/2x/4x e barra de posição; os eventos ao vivo esperam e entram ao sair |
| 📺 Modo TV | `?tv=1` para o telão do time: placar grande, legenda do que acontece agora e troca de andar sozinha |

![Sala de incidente: Hefesto e Zeus na mesa de reunião depois do erro 401 no Jenkins](docs/img/sala-incidente.gif)

## Na empresa: gerar → revisar → executar

Fluxo recomendado com Jira e Jenkins reais, sem precisar de chave de LLM. Quem melhora os cenários é o QA com o agente da IDE (no Antigravity, a skill `story-revisada` conduz tudo):

![Avaliar, gerar, revisar, simular, executar e acompanhar](docs/img/fluxo-revisado.png)

```powershell
npm run hermes -- story PROJ-101        # 1. valida o acesso (só lê)
npm run atena -- avaliar PROJ-101       # 2. nota dos critérios + sugestões para o refinamento
npm run atena -- PROJ-101               # 3. rascunho em saida/PROJ-101/PROJ-101.feature
#                                          4. QA + IDE revisam o .feature
npm run zeus -- PROJ-101 --feature saida/PROJ-101/PROJ-101.feature   # 5. DRY_RUN=true, depois de verdade
```

O `.feature` revisado é a fonte da verdade: o Zeus executa o que está nele, cria só os casos que ainda não existem e grava as chaves no próprio arquivo. Rodar de novo não duplica nada.

Guias passo a passo: [Jira e Zephyr](docs/guias/jira-zephyr.md) (PAT, primeira escrita, rede corporativa) · [Jenkins](docs/guias/jenkins.md) (token, job, JUnit) · [Atena](docs/guias/atena.md) (critérios, IA, revisão).

## No Antigravity

Abra a pasta do projeto como workspace. O Antigravity carrega `AGENTS.md`, as skills e as rules:

| Skill / rule | Para quê | Exemplo de pedido |
| --- | --- | --- |
| `story-revisada` | Gerar → revisar com o QA → executar | "Prepare e rode os testes da PROJ-101" |
| `atena-cenarios` | Avaliar a story e gerar cenários | "A PROJ-101 está pronta para testar?" |
| `hermes-jira` | Ler story, achar campos, gravar resultado | "Em que campo ficam os critérios da PROJ-101?" |
| `hefesto-jenkins` | Rodar job e explicar falhas | "Por que o karate-api-tests falhou?" |
| `argos-monitor` | Situação das pipelines e cenários lentos ou instáveis | "Como estão as pipelines?" |
| `kit-automacao` | Da story ao teste automatizado com o QA Automation Kit | "Automatize a PROJ-101 com o kit" |
| `zeus-fluxo` | Fluxo completo gerando os cenários | "Teste a PROJ-103 de ponta a ponta" |
| rule `cenarios-gherkin` | Padrão dos `.feature` | Ao editar `*.feature` |
| rule `jira-jenkins-reais` | Cuidados fora do mock | Ao usar Jira ou Jenkins reais |

As skills chamam os comandos `npm run …`: o Antigravity raciocina e conversa, e as integrações ficam no código testado. O modelo da IDE também é IA na nuvem: confira a política da empresa antes de usá-lo com dados reais do Jira.

## Na esteira

- **Docker:** `docker run --rm --env-file .env -v "$(pwd)/saida:/app/saida" agentes-qa-hub zeus PROJ-101`. A imagem roda sem root e nunca leva o `.env`.
- **Jenkinsfile:** testes do projeto e, com `STORY` (e opcionalmente `FEATURE`), o fluxo do Zeus. Começa com `DRY_RUN` ligado e pega os tokens das credenciais do Jenkins.
- **CI:** em todo push e PR, testes em Linux e Windows (Node 22 e 24), varredura de segredos, Gitleaks e build da imagem.

## Documentação

```
agentes-qa-hub/
├── src/            cli → agentes → integracoes → core
├── mock/           Jira, Zephyr, Jenkins e IA falsos + dados/stories.json
├── test/           unit · integracao · projeto
├── src/painel/     coworking em pixel art (somente leitura)
├── docs/           arquitetura · configuração · operação · segurança · guias/ · adr/
├── .agents/        skills e rules do Antigravity
└── Dockerfile · Jenkinsfile · .github/ (CI, templates)
```

| Documento | Para quê |
| --- | --- |
| [Arquitetura](docs/arquitetura.md) | Camadas, fluxos e como o resultado volta para o caso certo |
| [Configuração](docs/configuracao.md) | Todas as variáveis do `.env` e perfis prontos |
| [Operação](docs/operacao.md) | Comandos, saídas e solução de problemas |
| [Segurança](docs/seguranca.md) | Segredos, HTTPS, `DRY_RUN` e privacidade com IA |
| [Guias](docs/guias/) | Jira e Zephyr, Jenkins, Atena, painel, Argos, QA Automation Kit |
| [Decisões (ADR)](docs/adr/) | Por que o projeto é como é (13 decisões) |
| [CHANGELOG](CHANGELOG.md) | O que mudou em cada versão |

## Status

| Integração | Situação |
| --- | --- |
| Atena: critérios, regras, IA e `.feature` revisado | ✅ testado (100 testes no projeto) |
| Painel dos agentes (coworking com andares) | ✅ ao vivo e modo demonstração |
| Argos: Jenkins, GitHub Actions e Zephyr | ✅ no mock · ⏳ validar com o Jenkins, o GitHub e o Zephyr reais |
| Hefesto ↔ Jenkins real | ✅ validado (job `karate-api-tests`, 4/4 aprovados) |
| Hermes ↔ Jira/Zephyr | ✅ no mock · ⏳ validação no Jira corporativo |
| Integração com o QA Automation Kit | ✅ `story.json` e `casos.json` · ⏳ primeiro uso num repositório real |
| Têmis: prazos, nova tentativa segura, portão e aprovação | ✅ no mock · ⏳ primeira aprovação no Jira corporativo |
| Pacote do Antigravity | ✅ 8 skills e 2 rules |

## Próximos passos

- Validar a leitura e a primeira escrita no Jira/Zephyr corporativo.
- Suporte a "Esquema do Cenário" (tabelas de exemplos) no `.feature` revisado.
- Outros executores além do Jenkins: importar JUnit gerado por qualquer CI, execução local e GitHub Actions.
- Abrir bug no Jira para cada falha, como o QA HUB IA já faz.
- Têmis avisando fora do terminal (Teams ou e-mail) quando escalar um erro ou esperar aprovação.

## Contribuição e licença

Veja [CONTRIBUTING.md](CONTRIBUTING.md) e [SECURITY.md](SECURITY.md).

Código publicado **apenas para consulta**, sob [licença proprietária](LICENSE): uso, cópia ou adaptação dependem de autorização do autor.
