---
name: mnemosine-memoria
description: Explica as falhas de uma execução pelo histórico: o que é falha nova, recorrente, conhecida ou instável, se o mesmo erro já apareceu antes e qual bug aberto no Jira parece ser o dele. Use quando o usuário perguntar "esse erro já aconteceu?", "tem bug aberto para isso?", "o que olho primeiro?" ou "essa falha é nova?".
---

# Mnemósine: memória dos testes

## Passos

1. **Triagem da última execução:** leia a seção "Triagem das falhas" de `saida/<STORY>/resumo.md`. Apresente primeiro as **novas**, depois as **recorrentes** (pedem um bug), as **instáveis** (flaky) e as **conhecidas** (já têm bug).
2. **O erro já apareceu?**
   ```powershell
   npm run mnemosine -- buscar "<mensagem do erro>"
   ```
   Mostra o mesmo erro (ou parecido) na memória, quantas vezes e desde quando, e os bugs **abertos** no Jira com as mesmas palavras.
3. **Erros mais frequentes:** `npm run mnemosine -- erros`.
4. **Ligar um bug a um erro** (só na memória local, o Jira não muda): proponha ao usuário e rode só com o OK dele:
   ```powershell
   npm run mnemosine -- ligar PROJ-T3 PROJ-88
   ```

## Regras

- "Possível bug" é sugestão por palavras em comum: confirme com o usuário antes de tratar como o bug certo.
- Nunca abra nem edite bugs no Jira a partir daqui.
- Não leia nem mostre o `.env`.
