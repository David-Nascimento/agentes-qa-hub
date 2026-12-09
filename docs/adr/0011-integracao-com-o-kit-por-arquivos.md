# 0011 · Integração com o QA Automation Kit por arquivos

- **Status:** Aceito
- **Data:** 2026-12-08

## Contexto

O QA Automation Kit (projeto separado, licença proprietária) projeta e escreve testes no padrão de cada repositório de automação. Os agentes já leem a story, criam os casos no Zephyr e executam no Jenkins. Faltava ligar os dois: o design do kit partir dos critérios avaliados pela Atena, e os testes escritos pelo kit levarem a chave do caso para o resultado voltar ao Zephyr.

## Decisão

- A integração é **só por arquivos** em `saida/<STORY>/`: `story.json` (critérios avaliados) e `casos.json` (cenário → chave e tag do caso). Os dois são JSON versionados (`"versao": 1`) e gerados por funções puras (`src/agentes/atena/pacote.js`).
- O kit **só lê**; nunca chama Jira, Zephyr nem Jenkins. Os agentes nunca escrevem código de teste.
- `story.json` leva só título e critérios, sem a descrição completa da story.
- Chave criada em `DRY_RUN` vai como `"simulado": true`, sem tag, e o kit não a usa.
- O teste automatizado leva a tag do caso **e** começa o título pela chave, porque o JUnit do Karate traz o título, não as tags.
- A orquestração fica na skill `kit-automacao` (Antigravity); no kit, a integração é opcional (seção 12 do perfil).

## Consequências

- Os dois projetos continuam independentes: o kit funciona sem os agentes, e os agentes sem o kit.
- Mudança no formato dos arquivos exige subir `versao` e atualizar o kit junto.
