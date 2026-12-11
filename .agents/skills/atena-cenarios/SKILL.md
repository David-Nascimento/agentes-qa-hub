---
name: atena-cenarios
description: Avalia a qualidade dos critérios de aceite de uma story do Jira e gera cenários de teste BDD (Gherkin pt-BR). Use quando pedirem para revisar uma story no refinamento, apontar critérios vagos ou criar cenários de teste (ex.: "a PROJ-101 está pronta para testar?").
---

# Atena: cenários a partir da story

Você transforma os critérios de aceite de uma story em cenários Gherkin, sem criar nada no Jira.

## Passos

1. Confirme a chave da story (formato `PROJ-123`). Se o usuário não informou, pergunte.
2. **Avalie os critérios primeiro:**
   ```
   npm run atena -- avaliar <CHAVE>
   ```
   Leia `saida/<CHAVE>/avaliacao-criterios.md`. Para cada critério `vago`, proponha uma reescrita concreta no formato "Dado…, quando…, então…", usando só o que a story já diz. Se faltar informação (o tempo exato, a mensagem exata), pergunte ao usuário em vez de inventar.
3. Gere os cenários:
   ```
   npm run atena -- <CHAVE>
   ```
4. Abra `saida/<CHAVE>/<CHAVE>.feature` e apresente os cenários ao usuário.
5. Aponte o que precisa de atenção:
   - cenários com `# ATENÇÃO`: vieram de critério vago, não automatize antes de ajustar a story;
   - cenários com `# REVISAR`: o critério estava em texto livre;
   - cenários `@negativo` e `@borda`: sugeridos pela IA, confira se não inventam regra de negócio;
   - critério ambíguo na story: sugira ao usuário reescrever no formato "Dado…, quando…, então…".

## Decisões

- **A story não tem "Critérios de aceite"?** Não invente cenários. Diga isso ao usuário e sugira incluir a seção na story.
- **Quer cenários negativos e de borda?** Eles só vêm com a IA ligada (`IA_PROVIDER` no `.env`: Claude, Gemini, OpenAI, Azure, DeepSeek, Mistral, Groq, xAI, OpenRouter, Ollama, LM Studio ou compatível; guia `docs/guias/ia.md`). Sem IA, a Atena usa regras e gera um cenário por critério.
- **O usuário quer criar os casos no Zephyr?** Isso é com a skill `hermes-jira` ou o fluxo completo `zeus-fluxo`.

## Não faça

- Não escreva o `.feature` à mão no lugar do comando: a saída precisa ser a mesma que o Zeus usa.
- Não copie tokens nem o conteúdo do `.env` para a conversa.
