# ADR 0038: Pasta infra para ambiente e infraestrutura, e .env enxuto

- Status: aceito
- Data: 2026-12-13

## Contexto

A raiz do projeto misturava código e configuração de ambiente: `.env`, `.env.example`, os perfis `.env.<nome>`, `Dockerfile`, `.dockerignore`, `docker-compose.yml` e `Jenkinsfile`. O `.env.example` tinha cerca de 80 variáveis numa lista só, misturando o obrigatório com ajustes de cada agente; na primeira validação num Jira real (Jira Cloud de testes), configurar o perfil confundiu mais do que ajudou.

## Decisão

1. **`infra/`** guarda o que configura onde e como os agentes rodam:
   - `infra/env/`: `.env.example`, `.env.completo.example` e, fora do Git, o `.env` e os perfis `.env.<nome>`;
   - `infra/docker/`: `Dockerfile`, `Dockerfile.dockerignore` (o BuildKit lê o dockerignore ao lado do Dockerfile) e `docker-compose.yml`, com `name: agentes` para manter os nomes de container e volume;
   - `infra/jenkins/`: `Jenkinsfile` (no job, Script Path `infra/jenkins/Jenkinsfile`).
   - O CI fica em `.github/workflows/`, onde o GitHub exige.
2. **Carregamento:** o `npm run` lê `infra/env/.env`; o `--ambiente <nome>` lê `infra/env/.env.<nome>`. Um `.env` ou perfil antigo na raiz ainda vale, com aviso para mover; se houver os dois, vale o de `infra/env/`.
3. **Dois exemplos:** `.env.example` só com o mínimo para o fluxo (até 15 variáveis, apontando para o mock) e `.env.completo.example` com todos os ajustes, por agente, comentados e com o padrão. Um teste confere que toda variável lida pelo código está num dos dois.
4. **Atalhos:** `npm run docker:up`, `docker:demo`, `docker:logs` e `docker:down` passam o `-f infra/docker/docker-compose.yml`.
5. **Varredura de segredos:** passa a olhar também os arquivos novos ainda não commitados (o que o `.gitignore` não barra), para pegar o segredo antes do commit.

## Consequências

- Quem já tinha o `.env` na raiz continua funcionando e vê o aviso para mover.
- Job Pipeline já criado no Jenkins precisa trocar o Script Path para `infra/jenkins/Jenkinsfile`.
- `docker compose` sem o `-f` não acha mais o arquivo: use os atalhos `npm run docker:*` ou `$env:COMPOSE_FILE`.
