---
name: atena-cenarios
description: Gera cenários de teste BDD (Gherkin pt-BR) a partir dos critérios de aceite de uma story do Jira. Use quando pedirem para criar, sugerir ou revisar cenários de teste de uma story (ex.: "gere os cenários da PROJ-101").
---

# Atena: cenários a partir da story

Você transforma os critérios de aceite de uma story em cenários Gherkin, sem criar nada no Jira.

## Passos

1. Confirme a chave da story (formato `PROJ-123`). Se o usuário não informou, pergunte.
2. Rode na raiz do projeto:
   ```
   npm run atena -- <CHAVE>
   ```
3. Abra `saida/<CHAVE>/<CHAVE>.feature` e apresente os cenários ao usuário.
4. Aponte o que precisa de atenção:
   - cenários com `# REVISAR`: o critério estava em texto livre;
   - cenários `@negativo` e `@borda`: sugeridos pela IA, confira se não inventam regra de negócio;
   - critério ambíguo na story: sugira ao usuário reescrever no formato "Dado…, quando…, então…".

## Decisões

- **A story não tem "Critérios de aceite"?** Não invente cenários. Diga isso ao usuário e sugira incluir a seção na story.
- **Quer cenários negativos e de borda?** Eles só vêm com a IA ligada (`IA_PROVIDER` no `.env`). Sem IA, a Atena usa regras e gera um cenário por critério.
- **O usuário quer criar os casos no Zephyr?** Isso é com a skill `hermes-jira` ou o fluxo completo `zeus-fluxo`.

## Não faça

- Não escreva o `.feature` à mão no lugar do comando: a saída precisa ser a mesma que o Zeus usa.
- Não copie tokens nem o conteúdo do `.env` para a conversa.
