---
name: iris-cobertura
description: Planeja em quais camadas uma story roda (pelos sinais da story) e mostra a cobertura de uma story por camada (API, web e app): o que cada camada testou, o que falhou em qual camada, o que as tags @api/@web/@app pediam e não veio e os testes sem cenário. Use quando o usuário perguntar "essa story está coberta?", "falta testar no app?" ou "em que camada falhou?".
---

# Íris: plano e cobertura por camada

## Passos

0. **Em quais camadas a story roda (sem executar):**
   ```powershell
   npm run iris -- plano <STORY>
   ```
   Explique o porquê de cada camada (componente, label, campo, tag ou `--camadas`) e as que ficaram fora. Para mudar, o usuário marca componente/label na story, usa tags `@api`/`@web`/`@app` ou roda `npm run zeus -- <STORY> --camadas web,app`.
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
3. Para incluir uma camada, mostre as variáveis de `docs/guias/iris.md` (`EXECUTOR_<CAMADA>`, `EXECUTOR_<CAMADA>_…` e `EXECUTOR_<CAMADA>_QUANDO`); quem edita o `.env` é o usuário.

## Regras

- Não edite o `.env` nem leia valores dele.
- Rodar as camadas (`npm run zeus`) contra sistemas reais: primeiro com `DRY_RUN=true` e com o OK do usuário.
