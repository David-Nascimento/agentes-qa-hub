# Imagem dos agentes de QA: sem dependências, só o Node.js.
#   docker build -t agentes-qa-hub .
#   docker run --rm --env-file .env -v "$(pwd)/saida:/app/saida" agentes-qa-hub zeus PROJ-101
FROM node:22-alpine

LABEL org.opencontainers.image.title="agentes-qa-hub" \
      org.opencontainers.image.description="Agentes de QA: da story no Jira ao resultado no Zephyr, passando pelo Jenkins" \
      org.opencontainers.image.source="https://github.com/David-Nascimento/agentes-qa-hub" \
      org.opencontainers.image.licenses="LicenseRef-Proprietaria"

WORKDIR /app
COPY package.json ./
COPY src ./src
COPY mock ./mock

# o .env nunca entra na imagem (.dockerignore): as variáveis chegam com --env-file ou -e
RUN mkdir -p saida && chown node:node saida
USER node

ENTRYPOINT ["node", "src/cli/index.js"]
CMD ["--help"]
