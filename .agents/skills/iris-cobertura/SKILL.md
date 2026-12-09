---
name: iris-cobertura
description: Mostra a cobertura de uma story por camada (API, web e app): o que cada camada testou, o que falhou em qual camada, o que as tags @api/@web/@app pediam e não veio e os testes sem cenário. Use quando o usuário perguntar "essa story está coberta?", "falta testar no app?" ou "em que camada falhou?".
---

# Íris: cobertura por camada

## Passos

1. **Cobertura da última execução:**
   ```powershell
   npm run iris -- <STORY>
   ```
   ou a seção "Cobertura por camada" de `saida/<STORY>/resumo.md`.
2. Destaque, nesta ordem:
   - camadas que **não rodaram** (⛔) e o que fazer, que vem na própria linha;
   - cenários com **⚠️ falta**: a tag pedia a camada e não veio resultado;
   - falhas por camada (`[web] …`);
   - **testes sem cenário**: rodaram mas não são da story (título sem a chave?).
3. Para incluir uma camada, mostre as variáveis de `docs/guias/iris.md` (`CAMADAS` e `EXECUTOR_<CAMADA>_…`); quem edita o `.env` é o usuário.

## Regras

- Não edite o `.env` nem leia valores dele.
- Rodar as camadas (`npm run zeus`) contra sistemas reais: primeiro com `DRY_RUN=true` e com o OK do usuário.
