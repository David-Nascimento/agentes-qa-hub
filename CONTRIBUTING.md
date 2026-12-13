# Como contribuir

## Antes de começar

- Node.js 22.9+ (veja `.nvmrc`).
- `cp infra/env/.env.example infra/env/.env` e mantenha o `.env` fora do Git. Variável nova no código vai para o `infra/env/.env.completo.example`.
- `npm test` precisa passar antes de qualquer mudança.

## Fluxo de trabalho

1. Crie uma branch a partir da `main`: `feat/…`, `fix/…`, `docs/…` ou `refactor/…`.
2. Faça a mudança com teste. Rota nova do Jira, Jenkins ou IA entra também no mock (ADR 0003).
3. Rode `npm test` e `npm run check` (sintaxe, segredos e direção das camadas).
4. Atualize o `README.md`, o `docs/` e o `CHANGELOG.md` (seção "Não lançado") quando o comportamento mudar.
5. Abra o PR usando o template. O CI precisa estar verde.

## Padrões

- **Camadas** (ADR 0006): regra de QA em `src/agentes/`, chamada HTTP em `src/integracoes/`, infraestrutura em `src/core/`.
- **Sem dependências** (ADR 0001): use só o que vem no Node.js. Exceções pedem um ADR.
- **Mensagens de commit** no padrão [Conventional Commits](https://www.conventionalcommits.org/pt-br/), em português: `feat: …`, `fix: …`, `docs: …`, `test: …`, `refactor: …`, `chore: …`.
- **Segredos**: nunca em código, teste, skill, rule ou log. Valores de teste são fictícios (`token-do-mock`).
- **Idioma**: código, mensagens e documentação em português do Brasil.

## Versão

Versionamento semântico: `feat` sobe o minor, `fix` sobe o patch, mudança incompatível sobe o major. Cada versão ganha uma tag `vX.Y.Z` e uma entrada no `CHANGELOG.md`.
