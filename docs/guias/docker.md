# Guia do Docker

Os arquivos ficam em `infra/docker/` (ADR 0038): `Dockerfile`, `Dockerfile.dockerignore` e `docker-compose.yml`. Rode tudo da pasta do projeto (no PowerShell, `$env:COMPOSE_FILE = "infra/docker/docker-compose.yml"` dispensa o `-f` no terminal inteiro); os atalhos `npm run docker:up`, `docker:demo`, `docker:logs` e `docker:down` já passam o `-f infra/docker/docker-compose.yml`. O nome do projeto no compose continua `agentes`: containers e volumes de antes continuam valendo.

A imagem leva só o Node.js e o projeto, sem dependências. Ela roda sem root, nunca leva o `.env` e guarda a memória do escritório (banco, histórico, relatórios) num volume em `/app/saida`. Decisão: [ADR 0034](../adr/0034-esteira-jenkins-e-container.md).

## Escritório de pé (compose)

```bash
cp infra/env/.env.example infra/env/.env      # ajuste o .env para o seu ambiente
npm run docker:up                              # escritório de pé; painel em http://localhost:4848
docker compose -f infra/docker/docker-compose.yml run --rm escritorio pedir PROJ-101 --tarefas cenarios
npm run docker:logs
npm run docker:down                            # a Héstia termina o que pegou e solta a trava
```

- O painel é publicado só em `127.0.0.1`: ninguém da rede chega nele. Dentro do container ele escuta em `0.0.0.0` (`PAINEL_HOST`) para o Docker conseguir publicar a porta, e continua atendendo só quem chega como `localhost`.
- `init: true` faz o `Ctrl+C` e o `docker stop` chegarem ao Node, e a Héstia fecha direito.
- `restart: unless-stopped`: com a máquina reiniciada, o escritório volta e retoma os pedidos da fila.
- O container fica **saudável** quando o painel responde (`docker compose -f infra/docker/docker-compose.yml ps`).
- Jenkins ou Jira na própria máquina: use `http://host.docker.internal:<porta>` no `infra/env/.env` (o compose já liga esse nome à máquina).
- `.feature` revisados e agentes de fora (Jano): descomente os volumes `features` e `registro` no `docker-compose.yml`.

## Demonstração com o mock

Sem tocar em nada real, com o Jira, o Zephyr e o Jenkins simulados:

```bash
npm run docker:demo                                                        # painel em http://localhost:4849
docker compose -f infra/docker/docker-compose.yml exec demo node src/cli/index.js pedir PROJ-101 PROJ-102
docker compose -f infra/docker/docker-compose.yml --profile demo down -v
```

O mock escuta em `127.0.0.1:8089` dentro do container da demonstração, por isso os padrões do `infra/env/.env.example` funcionam sem mudar nada.

## Comandos avulsos

```bash
docker build -f infra/docker/Dockerfile -t agentes-qa-hub .
docker run --rm --init --env-file infra/env/.env -v "$(pwd)/saida:/app/saida" agentes-qa-hub zeus PROJ-101
docker run --rm --init --env-file infra/env/.env agentes-qa-hub temis conexoes
```

No PowerShell, troque `"$(pwd)/saida"` por `"${PWD}/saida"`.

## O que a imagem garante

| | |
| --- | --- |
| Usuário | `node`, sem root |
| `.env` | Nunca entra na imagem (`infra/docker/Dockerfile.dockerignore` deixa `infra/env/` e todo `.env` de fora); as variáveis chegam por `--env-file`, `-e` ou `env_file` |
| `saida/` | Volume: o banco e a memória sobrevivem a uma nova versão da imagem |
| Avisos | `node:sqlite` é experimental no Node 22; o aviso não aparece, os erros sim |
| Saúde | `HEALTHCHECK` no painel (só faz sentido no escritório) |

Para conferir tudo na sua máquina, passo a passo: [validar o Docker](validar-docker.md).

O CI constrói a imagem, confere usuário e `.env`, sobe a demonstração pelo compose, checa o painel (200, 403 para outro Host, 405 para POST) e roda uma story de ponta a ponta contra o mock.
