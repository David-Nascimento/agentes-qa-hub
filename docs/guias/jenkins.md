# Guia do Jenkins

Este guia liga os agentes ao Jenkins que **roda a sua suíte**. Para rodar os próprios agentes numa pipeline, veja o [guia da esteira no Jenkins](esteira-jenkins.md).

## Conectar

1. Gere um **API token**. O lugar muda conforme a versão: `<jenkins>/me/security` (versões novas) ou `<jenkins>/me/configure` (versões antigas), seção **API Token**. Sem essa seção, dá para usar a **senha** em `JENKINS_TOKEN`: o Hefesto obtém o crumb (CSRF) sozinho. O token é melhor porque pode ser revogado sem trocar a senha.
2. No `.env`: `JENKINS_URL`, `JENKINS_USER`, `JENKINS_TOKEN`.
3. Descubra o nome exato do job e coloque em `JENKINS_JOB` (job em pasta: `pasta/job`):
   ```powershell
   npm run hefesto -- jobs
   ```
4. Job com parâmetros: defina os padrões em `JENKINS_PARAMS`, separados por `;`, por exemplo `AMBIENTE=des;TAGS=@smoke;THREADS=2`. O `--param` da linha de comando tem prioridade.
5. Teste só o Hefesto:
   ```powershell
   npm run hefesto
   ```

## O que o job precisa ter

- **Publicar o JUnit** no `post { always { junit '...xml' } }`. Karate, Playwright, Cypress, RSpec/Cucumber, pytest e k6 geram esse formato.
- Os nomes dos cenários no relatório precisam **conter a chave do caso** (`PROJ-T12 Login…`) ou ser **iguais** aos do `.feature`. O `.feature` gerado e o revisado já saem com a chave no nome.
- Se o job clona o código do GitHub, a versão publicada na branch do job é a que roda. Código corrigido só na máquina não vale.

- **Job com parâmetros:** se o `/build` responder HTTP 400, o Hefesto dispara pelo `/buildWithParameters` com os valores padrão do job. Para perguntar parâmetros sim/não no terminal antes de disparar (ex.: `SalvarEvidencias`), use `JENKINS_PERGUNTAR`.
- **`JENKINS_JOB` numa pasta:** se o caminho é uma pasta (Folder ou multibranch), o Zeus procura o job que roda dentro dela: um só é esse; vários, o do componente da story.

## Ler o resultado

A tabela do Hefesto mostra cada teste com status e tempo, e a seção **"Motivo das falhas"** traz a exceção tirada do stack trace do JUnit, não só a linha da feature.

| Sintoma | Leitura |
| --- | --- |
| Todos os cenários falham com tempo 0 | Quebrou antes da primeira requisição: ambiente, URL base, credencial do job |
| Cenários falham e testes unitários passam | Problema de ambiente, não do código de teste |
| `não publicou relatório JUnit` | Falta o passo `junit` no job |

## Validado

Job `karate-api-tests` do [karate-api-framework](https://github.com/David-Nascimento/karate-api-framework), com o Jira/Zephyr no mock e a story `PROJ-103`, que espelha os cenários `@smoke`:

| Caso | Cenário | Status | Tempo |
| --- | --- | --- | --- |
| PROJ-T1 | Login com credenciais válidas retorna token Bearer | ✅ pass | 1.66s |
| PROJ-T2 | Cliente cria carrinho com produto em estoque | ✅ pass | 4.02s |
| PROJ-T3 | Cadastrar produto como administrador | ✅ pass | 1.80s |
| PROJ-T4 | Cadastrar usuário com dados válidos | ✅ pass | 0.60s |
