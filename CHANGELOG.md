# Changelog

Mudanças relevantes do projeto. O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e as versões seguem o [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [0.6.0] - 2026-12-08

### Adicionado
- Painel dos agentes (`npm run painel`): escritório em pixel art com as salas da Atena, do Hermes, do Hefesto e do Zeus, placar, feed de atividade e histórico de stories, em tempo real (ADR 0008).
- Modo demonstração do painel (`?demo=1`).
- Eventos dos agentes em `saida/eventos.jsonl`, com segredos mascarados (`EVENTOS=off` desliga).
- Guia do painel em `docs/guias/painel.md`.

### Alterado
- README enxuto como porta de entrada; detalhes em `docs/guias/` (Jira e Zephyr, Jenkins, Atena).
- Documentação de rede corporativa (CA interna e proxy), conta de serviço e privacidade no Antigravity.

## [0.5.0] - 2026-12-08

### Adicionado
- `npm run zeus -- <STORY> --feature <arquivo>`: executa o `.feature` revisado pelo QA ou pela IDE, sem gerar de novo (ADR 0007).
- Reaproveitamento de casos: cenário com `@PROJ-T…` não cria caso novo; as chaves novas são gravadas no próprio arquivo.
- `JIRA_CAMPO_CRITERIOS`: critérios de aceite em campo próprio do Jira (texto, lista ou ADF).
- `npm run hermes -- campos <STORY>`: lista os campos da story para achar o campo dos critérios.
- Skill `story-revisada` no Antigravity: avaliar → gerar → revisar com o QA → simular → executar.
- Story `PROJ-105` no mock, com critérios em campo próprio.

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
