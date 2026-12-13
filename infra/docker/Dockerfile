# Imagem dos agentes de QA: sem dependências, só o Node.js (guia: docs/guias/docker.md · ADR 0034 e 0038).
# O contexto do build é a raiz do projeto; este arquivo e o .dockerignore ficam em infra/docker/:
#   docker build -f infra/docker/Dockerfile -t agentes-qa-hub .
#   docker run --rm --init --env-file infra/env/.env -v "$(pwd)/saida:/app/saida" agentes-qa-hub zeus PROJ-101
#   npm run docker:up               escritório de pé, painel em http://localhost:4848
FROM node:22-alpine

LABEL org.opencontainers.image.title="agentes-qa-hub" \
      org.opencontainers.image.description="Agentes de QA: da story no Jira ao resultado no Zephyr, passando pelo Jenkins" \
      org.opencontainers.image.source="https://github.com/David-Nascimento/agentes-qa-hub" \
      org.opencontainers.image.licenses="LicenseRef-Proprietaria"

# node:sqlite ainda é experimental no Node 22: o aviso some, os erros continuam aparecendo.
# PAINEL_HOST=0.0.0.0: dentro do container o painel precisa escutar fora do loopback para o Docker publicar a porta;
# quem limita o acesso é o "-p 127.0.0.1:4848:4848" (só esta máquina) e a checagem do Host do painel.
ENV NODE_ENV=production \
    NODE_OPTIONS=--disable-warning=ExperimentalWarning \
    PAINEL_HOST=0.0.0.0 \
    NO_COLOR=1

WORKDIR /app
COPY package.json ./
COPY src ./src
COPY mock ./mock
COPY scripts/situacao-esteira.mjs ./scripts/
COPY registro ./registro

# o .env nunca entra na imagem (.dockerignore): as variáveis chegam com --env-file, -e ou o env_file do compose.
# saida/ é a memória do escritório (banco, histórico, relatórios): monte um volume nela para não perder nada.
RUN mkdir -p saida && chown node:node saida
VOLUME ["/app/saida"]
USER node

EXPOSE 4848
# saudável = painel respondendo (só faz sentido no escritório; nos comandos avulsos o Docker não checa até 30 s)
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PAINEL_PORTA||4848)+'/').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"

ENTRYPOINT ["node", "src/cli/index.js"]
CMD ["--help"]
