# Outros ambientes (sua máquina, empresa, homologação)

O mesmo projeto roda na sua máquina, com o mock ou um Jenkins local, e no ambiente da empresa. Três peças fazem essa troca sem reescrever o `.env`:

1. **Perfis de ambiente:** um `infra/env/.env.<nome>` com só o que muda.
2. **Job pelo componente da story:** o Jenkins da empresa costuma ter uma pasta por componente.
3. **`npm run temis -- conexoes`:** diz, sistema por sistema (Jira, Zephyr, Jenkins, GitHub e IA), se a conexão funciona e o que fazer quando não funciona.

Decisão técnica: [ADR 0019](../adr/0019-adaptacao-a-outros-ambientes.md).

## 1. Perfis de ambiente

O `infra/env/.env` continua sendo a base. Crie um arquivo por ambiente, na mesma pasta, só com as variáveis diferentes:

```ini
# infra/env/.env.empresa
JIRA_URL=https://jira.empresa.com.br
JIRA_PROJECT=GACC
ZEPHYR_CYCLE=GACC-C12
JENKINS_URL=https://jenkins.empresa.com.br
JENKINS_JOB=auto
DRY_RUN=true
```

Os tokens da empresa também podem ficar no `.env.empresa`. Ele não vai para o Git: o `.gitignore` ignora todo `.env` e `.env.*`, menos os `*.example`. Um perfil antigo na raiz (`.env.empresa`) ainda vale, com aviso para mover para `infra/env/` (ADR 0038).

Use com qualquer comando:

```powershell
npm run temis -- conexoes --ambiente empresa
npm run zeus -- GACC-123 --ambiente empresa
npm run argos -- --ambiente empresa
```

Ou deixe fixo no `.env` com `AMBIENTE=empresa`. O terminal avisa qual perfil entrou e quantas variáveis ele trocou, sem mostrar valores:

```
[Zeus] Ambiente empresa: infra/env/.env.empresa (6 variável(is) por cima do .env)
```

## 2. Job pelo componente da story

No Jenkins da empresa, cada componente de automação fica numa pasta, por exemplo `Projetos/auten/main` e `Projetos/gacc-gcli/main`. Em vez de fixar um `JENKINS_JOB`, deixe a story dizer qual rodar, pelo **componente** no Jira:

| `JENKINS_JOB` | O que acontece |
| --- | --- |
| `karate-api-tests` | Sempre este job (como antes) |
| `Projetos/{componente}/main` | Modelo: o nome do componente entra no lugar de `{componente}`. A Íris confere se o job existe |
| `auto` | A Íris procura no Jenkins o job com uma pasta igual ao componente, em qualquer profundidade |

A comparação ignora acento, maiúscula e espaço: "GACC GCLI" casa com a pasta `gacc-gcli`. Quando o componente é multibranch, vale a primeira branch de `JENKINS_BRANCH` que existir (padrão `main,master,develop`). Uma story com dois componentes roda os dois jobs, e o resultado é somado:

```
[Íris] Componente Auten → Projetos/auten/main (pasta auten, branch main)
[Íris] Componente GACC GCLI → Projetos/gacc-gcli/main (pasta gacc-gcli)
[Zeus] 4/5 Hefesto executando 2 componente(s): auten (Jenkins Projetos/auten/main) · gacc-gcli (Jenkins Projetos/gacc-gcli/main)
```

Para nomes que não batem, declare as exceções:

```ini
JENKINS_JOBS_COMPONENTES=Portal Web=Projetos/portal/web/e2e/main;Autenticação=Projetos/auten/main
```

Se a story não tem componente, ou o componente não tem job, o fluxo para **antes** de disparar qualquer build e diz o que fazer. `npm run hefesto -- jobs` lista todos os caminhos, inclusive dentro de pastas.

Com camadas (`EXECUTOR_API_JENKINS_JOB=Projetos/{componente}/api`), o modelo vale por camada.

## 3. Conexões

```powershell
npm run temis -- conexoes --ambiente empresa
```

```
Conexões · ambiente empresa (só leitura)

✓ Jira            https://jira.empresa.com.br
  token aceito: David Nascimento (bearer) · 210 ms
✗ Zephyr          https://jira.empresa.com.br/rest/atm/1.0
  Jira: o token não tem permissão (HTTP 403)
  → O token não tem permissão: peça o perfil no projeto (criar casos e executar testes no Zephyr).
✗ Jenkins         https://jenkins.empresa.com.br
  Jenkins: certificado não confiável em https://jenkins.empresa.com.br (SELF_SIGNED_CERT_IN_CHAIN)
  → O certificado de Jenkins é de uma CA interna: no terminal, antes de rodar, $env:NODE_EXTRA_CA_CERTS="C:\caminho\ca-da-empresa.pem" …
```

Só faz GETs, com uma tentativa, e nunca mostra token. As causas que ele separa:

| Causa | Sinal | O que fazer |
| --- | --- | --- |
| Token recusado | HTTP 401 | Renovar o token no `infra/env/.env.<ambiente>` |
| Sem permissão | HTTP 403 | Pedir o perfil (Zephyr) ou Job/Read e Job/Build (Jenkins) |
| Certificado interno | `SELF_SIGNED_CERT_IN_CHAIN`, `UNABLE_TO_VERIFY…` | `NODE_EXTRA_CA_CERTS` com o `.pem` da empresa |
| Proxy | tempo esgotado, `ECONNRESET` | `NODE_USE_ENV_PROXY=1` e `HTTPS_PROXY` (Node 24+) |
| Endereço | `ENOTFOUND` | URL errada ou VPN desligada |
| Página de login (SSO) | HTML no lugar de JSON | URL base da API, sem `/login`; token aceito? |
| Jenkins anônimo | respondeu sem usuário | API token em `JENKINS_USER` e `JENKINS_TOKEN` |

`NODE_EXTRA_CA_CERTS`, `NODE_USE_ENV_PROXY` e `HTTPS_PROXY` são lidas quando o Node inicia: vão no terminal ou nas variáveis de ambiente do Windows, não no `.env`. Nunca use `NODE_TLS_REJECT_UNAUTHORIZED=0`.

## 4. Resultado casado com o caso errado (ou sem caso)

O Zeus casa cada teste do relatório com um caso do Zephyr nesta ordem:

1. A chave do caso (`GACC-T123`) no nome ou na classe do teste, em qualquer caixa e também como `gacc_t123`. `GACC-T1` não casa com `GACC-T10`.
2. O nome igual ao do cenário, depois de limpar as formas de cada ferramenta: Karate `[1.1:7] Nome`, `Cenário: Nome`, outline `Nome [2]`, Playwright `arquivo > describe > Nome`, Cypress `Feature -- Nome` e pytest `arquivo::test_nome`.
3. O nome terminando com o nome do cenário.

Quando sobra cenário sem resultado, o terminal avisa e o `resumo.md` lista **os testes do relatório que não casaram**, para comparar os nomes lado a lado. O jeito mais firme de garantir o casamento é pôr a chave do caso no nome do teste (o QA Automation Kit já faz isso).
