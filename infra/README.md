# infra: ambiente e infraestrutura

Tudo o que configura **onde** e **como** os agentes rodam fica aqui. O código fica em `src/`. Decisão: [ADR 0038](../docs/adr/0038-pasta-infra.md).

| Pasta | O que tem | Guia |
| --- | --- | --- |
| `env/` | `.env.example`: o mínimo para rodar (Jira, Zephyr, Jenkins, `DRY_RUN`)<br>`.env.completo.example`: os ajustes de cada agente, comentados, com o padrão<br>**Fora do Git:** o seu `.env` e os perfis `.env.<nome>` (`.env.empresa`, `.env.cloud`…) | [Configuração](../docs/configuracao.md) · [Outros ambientes](../docs/guias/ambientes.md) |
| `docker/` | `Dockerfile`, `Dockerfile.dockerignore` e `docker-compose.yml` | [Docker](../docs/guias/docker.md) · [validar passo a passo](../docs/guias/validar-docker.md) |
| `jenkins/` | `Jenkinsfile` da esteira (no job: Script Path `infra/jenkins/Jenkinsfile`) | [Esteira no Jenkins](../docs/guias/esteira-jenkins.md) |

O CI fica em `.github/workflows/`, porque o GitHub só procura lá.

## Começar

```powershell
copy infra\env\.env.example infra\env\.env     # o mínimo; tudo aponta para o mock
npm run mock                                   # terminal 1
npm run zeus -- PROJ-101                       # terminal 2
```

Outro ambiente: crie `infra/env/.env.<nome>` só com o que muda e rode com `--ambiente <nome>`.

## Docker

Rode da pasta do projeto: o contexto do build é a raiz.

```powershell
npm run docker:demo     # demonstração com o mock · painel em http://localhost:4849
npm run docker:up       # escritório com o infra/env/.env · painel em http://localhost:4848
npm run docker:logs
npm run docker:down
```

## Regras

- Token, senha e webhook só no `.env` e nos perfis, nunca no Git (o `.gitignore` barra todo `.env` e `.env.*`, menos os `*.example`).
- Variável nova no código entra no `env/.env.completo.example`: um teste falha se faltar.
- A imagem nunca leva o `.env`: o `Dockerfile.dockerignore` deixa `infra/env/` e todo `.env` de fora.
