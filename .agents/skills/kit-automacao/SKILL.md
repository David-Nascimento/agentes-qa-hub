---
name: kit-automacao
description: Da story à automação com o QA Automation Kit - os agentes avaliam a story e criam os casos no Zephyr, o kit projeta os testes e escreve a automação no repositório de testes com a chave de cada caso, e o Zeus executa e grava o resultado. Use quando pedirem para "automatizar a story X", "criar os testes Karate/web da story X com o kit" ou integrar o qa-automation-kit com os agentes.
---

# Da story à automação: agentes-qa-hub + QA Automation Kit

Dois projetos, um fluxo. **Os agentes** falam com Jira, Zephyr e Jenkins. **O kit** projeta e escreve os testes no repositório de automação (Karate, web, mobile), seguindo o perfil daquele repositório. Eles se conversam por arquivos em `saida/<STORY>/` (ADR 0011):

| Arquivo | Quem grava | Quem lê | Para quê |
| --- | --- | --- | --- |
| `story.json` | Atena (`npm run atena`) | kit, `/projetar-testes` | Critérios de aceite com nota (ok, atenção, vago) e sugestões |
| `<STORY>.feature` | QA + kit (`revisor-gherkin`) | Zeus (`--feature`) | Cenários revisados: a fonte da verdade |
| `casos.json` | Zeus, depois de criar os casos | kit, `/novo-teste-*` | Cenário → chave do caso (`PROJ-T12`) e a tag `@PROJ-T12` |

## Antes de começar

- Workspace com as duas pastas: este projeto e o **repositório de testes com o kit instalado** (ex.: `karate-api-framework`). No perfil do kit (`.agents/project-profile.md`, seção 12) o caminho deste projeto e o formato da tag de caso precisam estar preenchidos.
- Siga a skill `story-revisada` para os cuidados com Jira real (`.env`, política da empresa, `DRY_RUN`).

## Passo a passo

1. **Avaliar** (aqui): `npm run atena -- avaliar <STORY>` → `saida/<STORY>/story.json`. Critério vago: mostre as sugestões e pergunte ao QA antes de seguir; nada de inventar regra.
2. **Projetar** (no repositório de testes): `/projetar-testes` usando `saida/<STORY>/story.json` como requisito. O kit aplica as técnicas formais e decide o nível de cada caso (API, web, mobile, manual).
3. **Escrever o `.feature` revisado** (aqui): `npm run atena -- <STORY>` gera o rascunho; reescreva os cenários com a seção "Cenários a automatizar" do design, revisados pela skill `revisor-gherkin` do kit e pela rule `cenarios-gherkin` daqui. Mostre ao QA.
4. **Criar os casos** (aqui): `DRY_RUN=true` e `npm run zeus -- <STORY> --feature saida/<STORY>/<STORY>.feature`; com o OK do QA, de novo sem `DRY_RUN` (com Jira real, a Têmis pede antes `npm run temis -- aprovar <STORY>`, rodado pelo QA). O Zeus grava `saida/<STORY>/casos.json` com a tag de cada caso. Com `"simulado": true` o arquivo ainda não serve para o passo 5.
5. **Automatizar** (no repositório de testes): `/novo-teste-api` (ou `/novo-teste-web`, `/nova-feature`) a partir do design, e para cada cenário de `casos.json`:
   - a tag do caso (`@PROJ-T12`) no cenário;
   - o **título começa pela chave**: `PROJ-T12 Login com sucesso`. É assim que o Zeus casa o resultado do Jenkins com o caso certo.
   Depois `/revisar` e o quality gate do kit. Commit e push só com pedido do QA.
6. **Executar e acompanhar** (aqui): `npm run zeus -- <STORY> --feature …` roda o job, grava Pass/Fail de cada caso no ciclo. O Argos (`npm run argos`) passa a vigiar a pipeline e os tempos desses cenários.

## Regras

- Nunca invente chave de caso: só as de `casos.json` com `"simulado": false`.
- O kit não fala com Jira nem Jenkins; os agentes não escrevem código de teste. Cada um no seu papel.
- Não leia nem mostre o `.env` de nenhum dos dois projetos.
