# Guia: integração com o QA Automation Kit

Os agentes levam a story do Jira ao resultado no Zephyr, passando pelo Jenkins. O **QA Automation Kit** projeta e escreve os testes no padrão do repositório de automação (Karate, web, mobile). Juntos, fecham o caminho inteiro: **da story ao teste automatizado com Pass/Fail no caso certo**.

![Agentes e kit trocam arquivos em saida/<STORY>/](../img/integracao-kit.png)

Os dois só trocam **arquivos** (ADR 0011). O kit não chama Jira nem Jenkins; os agentes não escrevem código de teste.

| Arquivo em `saida/<STORY>/` | Quem grava | Quem lê | Conteúdo |
| --- | --- | --- | --- |
| `story.json` | `npm run atena -- avaliar` (e `atena`, `zeus`) | kit, `/projetar-testes` | Título e critérios de aceite, cada um com nota (`ok`, `atencao`, `vago`), problemas e sugestão. Sem a descrição completa da story |
| `<STORY>.feature` | QA + kit (`revisor-gherkin`) | Zeus (`--feature`) | Cenários revisados, a fonte da verdade (ADR 0007) |
| `casos.json` | `npm run zeus` | kit, `/novo-teste-api`, `/novo-teste-web`, `/nova-feature` | Cenário → chave do caso (`PROJ-T12`) e `tag` (`@PROJ-T12`). Em `DRY_RUN`, `"simulado": true` e nenhuma tag |
| `../argos/estado.json` | `npm run argos` | kit, `/revisar-cobertura` | Histórico de tempo e status de cada cenário; `instavel: true` quando alterna |

## Configurar (uma vez)

1. No repositório de testes, instale o kit (versão 1.4.0 ou mais nova) e rode `/mapear-projeto`.
2. Preencha a **seção 12** do perfil do kit (`.agents/project-profile.md`): caminho desta pasta (ex.: `../agentes`), formato da tag (`@PROJ-T123`) e título começando pela chave (`sim`).
3. No Antigravity, abra **as duas pastas** no mesmo workspace.

## Da story ao teste

| # | Onde | O que fazer |
| --- | --- | --- |
| 1 | agentes | `npm run atena -- avaliar PROJ-101` → `story.json`. Critério vago: ajuste a story antes de seguir |
| 2 | kit | `/projetar-testes PROJ-101`: técnicas formais, prioridade e nível (API, web, mobile, manual) |
| 3 | agentes + kit | `npm run atena -- PROJ-101` gera o rascunho; o QA revisa com o `revisor-gherkin` |
| 4 | agentes | `npm run zeus -- PROJ-101 --feature saida/PROJ-101/PROJ-101.feature`, primeiro com `DRY_RUN=true` → casos no Zephyr e `casos.json` |
| 5 | kit | `/novo-teste-api`: cada teste com a tag `@PROJ-T12` e o título começando pela chave (`PROJ-T12 Login com sucesso`). Depois `/revisar` e o quality gate |
| 6 | agentes | `npm run zeus -- PROJ-101 --feature …` roda no Jenkins e grava Pass/Fail no ciclo; o Argos vigia |

No Antigravity, a skill **`kit-automacao`** conduz esse fluxo inteiro.

## Por que o título começa pela chave

O Zeus casa o resultado do Jenkins com o caso pela **chave no nome do teste** (ou, sem chave, pelo nome igual ao do cenário). O relatório JUnit do Karate traz o título do cenário, não as tags: com `PROJ-T12 Login com sucesso`, o resultado sempre volta ao `PROJ-T12`, mesmo que alguém mude o resto do título.

## Cuidados

- Nunca use chave de `casos.json` com `"simulado": true`: ela não existe no Zephyr.
- `saida/` fica fora do Git dos dois repositórios.
- Sem a seção 12 preenchida, o kit funciona como antes, sem integração.
