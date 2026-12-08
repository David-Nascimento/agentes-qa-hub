# Changelog

Mudanças relevantes do projeto. O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e as versões seguem o [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [0.4.0] - 2026-12-08

### Adicionado
- Documentação em `docs/`: arquitetura, configuração, operação, segurança e ADRs.
- CI no GitHub Actions: testes em Linux e Windows, varredura de segredos e Gitleaks.
- `Dockerfile` e `Jenkinsfile` para rodar os agentes na esteira.
- `npm run check`: sintaxe + varredura de segredos sem dependências.
- Governança: LICENSE proprietária, CONTRIBUTING, SECURITY, templates de PR e issues, CODEOWNERS.

### Alterado
- Código em camadas: `src/agentes`, `src/integracoes`, `src/core` e `src/cli` (ADR 0006).
- Testes separados em `test/unit`, `test/integracao` e `test/projeto`.
- Stories de exemplo do mock em `mock/dados/stories.json`.

## [0.3.0] - 2026-12-08

### Adicionado
- Atena avalia a qualidade dos critérios de aceite antes de gerar cenários (`npm run atena -- avaliar`).
- `ATENA_BLOQUEAR_VAGOS` para parar o fluxo com critério vago.
- Story `PROJ-104` no mock, mal escrita, para demonstração.

## [0.2.0] - 2026-12-08

### Adicionado
- Atena com IA opcional (Gemini ou Claude), com validação, cobertura garantida pelas regras e dados mascarados.
- Pacote do Antigravity: 4 skills e 2 rules em `.agents/`.

## [0.1.0] - 2026-12-08

### Adicionado
- Agentes Atena, Hermes, Hefesto e Zeus.
- Mock local de Jira, Zephyr e Jenkins.
- Hefesto: parâmetros do job, crumb CSRF, lista de jobs e motivo das falhas a partir do JUnit.
- Fluxo validado contra o Jenkins real (job `karate-api-tests`).
