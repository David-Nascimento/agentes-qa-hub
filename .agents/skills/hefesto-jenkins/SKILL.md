---
name: hefesto-jenkins
description: Dispara jobs no Jenkins, acompanha o build e mostra o resultado de cada teste com o motivo das falhas. Use para rodar uma suíte, listar jobs ou investigar por que um build de testes falhou.
---

# Hefesto: Jenkins (e outros executores)

O Hefesto também roda no GitHub Actions, num comando local ou só lê um JUnit (`EXECUTOR`, veja `docs/guias/executores.md`). Para ler um resultado pronto: `npm run hefesto -- junit <caminho>`. Cada falha do Zeus sai com a triagem (nova, recorrente, conhecida, instável): comece pelas **novas** (`docs/guias/triagem.md`).

## Passos

1. **Descobrir o nome do job:**
   ```
   npm run hefesto -- jobs
   ```
2. **Rodar um job** (usa `JENKINS_JOB` e `JENKINS_PARAMS` do `.env` quando não informados):
   ```
   npm run hefesto -- <JOB> --param AMBIENTE=des --param TAGS=@smoke
   ```
3. Leia a tabela e a seção **"Motivo das falhas"** e explique ao usuário a causa provável de cada falha.

## Como interpretar

- **Cenário com tempo 0 e falha:** quebrou antes de chegar na API (configuração do ambiente, URL base, credencial). Olhe a exceção no motivo.
- **Todos os cenários do Karate falham e os testes unitários passam:** problema de ambiente, não de código de teste.
- **HTTP 404 em `/job/...`:** nome do job errado. Use o passo 1.
- **HTTP 403:** sem permissão, ou senha sem crumb. Prefira API token em `JENKINS_TOKEN`.
- **`não publicou relatório JUnit`:** o job precisa do passo `junit` no `post { always { ... } }`.
- **O job clona o código do GitHub:** se a falha vem de um arquivo que já foi corrigido localmente, a versão do repositório remoto está desatualizada.

## Não faça

- Não dispare builds em loop. Um build por pedido do usuário.
- Não mostre o `JENKINS_TOKEN`.
