# ADR 0036: Ambiente mínimo para processos filhos, chave de story validada e tetos de leitura

- Status: aceito
- Data: 2026-12-12

## Contexto

Uma revisão estática da versão 1.1.0 achou quatro pontos:

- **Tokens herdados por processos de fora.** O comando de um agente do Jano (código de terceiros) e o comando local do Hefesto (a suíte de testes) rodavam com `env: process.env`: recebiam `JIRA_TOKEN`, `JENKINS_TOKEN`, `GITHUB_TOKEN`, `IA_API_KEY`, a senha do SMTP e os webhooks. Um `console.log(process.env)` num script de teste bastava para o token ir parar num log ou num relatório.
- **Chave da story como caminho.** O `pedir` validava o formato da chave, mas o `zeus` montava `join(saida, storyKey)` com o que chegasse: `../algo` escrevia fora de `saida/`.
- **Leitura sem teto.** O ZIP do artefato do GitHub era descompactado inteiro em memória, sem limite (uma bomba de descompressão derrubava o processo), e o JUnit era lido sem olhar o tamanho.
- **CI com falha mascarada.** O job Docker rodava `zeus PROJ-101 || true` e só conferia que a situação não era `erro`. Ao tirar a máscara apareceu um defeito real: o serviço `demo` do compose não tinha `JENKINS_JOB`, então a story parava na conferência do `.env`.

## Decisão

1. **Ambiente mínimo** (`src/core/ambiente-filho.js`). O processo filho recebe só o que o sistema precisa para rodar um programa (`PATH`, pastas do usuário e temporárias, idioma, fuso, proxy, certificados, `JAVA_HOME`, `ComSpec`/`SystemRoot` no Windows), mais o que foi declarado:
   - **Jano:** só o `tokenEnv` do próprio agente, que agora vale também para `comando`.
   - **Hefesto local:** `EXECUTOR_LOCAL_VARIAVEIS` (ou `EXECUTOR_<CAMADA>_LOCAL_VARIAVEIS`), lista de nomes e prefixos com `*` (ex.: `BASE_URL,CYPRESS_*`).

   As credenciais do projeto (`JIRA_USER`, `JIRA_TOKEN`, `JENKINS_USER`, `JENKINS_TOKEN`, `GITHUB_TOKEN`, `IA_API_KEY`, `SMTP_SENHA`, `TEAMS_WEBHOOK_URL`, `AVISOS_WEBHOOK_URL`) **nunca** passam. Declarar uma é erro de configuração (no `.env`) ou de registro (no `tokenEnv`), para ninguém achar que passou. O nome é comparado sem diferenciar maiúsculas, como no Windows.
2. **Chave de story validada** (`ehChaveDeStory` no `config.js`, a mesma regra do `pedir`): no CLI do `zeus`, no começo de `executarFluxo`, no `temis aprovar` e antes de gravar `situacao.json`. Fora do formato, nada é lido, criado ou escrito.
3. **Tetos de leitura:**
   - ZIP: até 10.000 entradas, 50 MB por arquivo e 200 MB no total, descompactados. O tamanho declarado no cabeçalho é conferido antes, e o próprio zlib para no teto (`maxOutputLength`), porque o cabeçalho pode mentir. O Hefesto só abre os `.xml` do artefato. O artefato maior que o teto nem é baixado (o GitHub informa o tamanho).
   - JUnit em disco: até 500 arquivos, 50 MB por arquivo e 200 MB no total, conferidos pelo tamanho antes de ler.

   Estourou, o erro é da categoria `dados` e diz o que conferir. O processo não cai.
4. **CI:** `timeout-minutes` em cada job, `concurrency` que cancela a execução velha do mesmo branch, actions pinadas pelo commit (com a versão em comentário). O job Docker espera exatamente o que o mock produz: código 1 e `PIOR=falhas`. Outro código ou outra situação derruba o job. O serviço `demo` ganhou `JENKINS_JOB`, `JIRA_PROJECT` e `POLL_MS`.

## Consequências

- Uma suíte local que dependia de variável do `.env` sem declarar vai sentir falta dela. Basta listá-la em `EXECUTOR_LOCAL_VARIAVEIS`. Ferramentas comuns (npm, npx, Playwright, Cypress, Maven, pytest) rodam com o mínimo.
- Um agente do Jano que usava `JIRA_TOKEN` no `tokenEnv` para de carregar, com a mensagem pedindo um token só dele.
- Os tetos ficam muito acima de um relatório real. Se um dia faltar, eles estão num lugar só (`LIMITES_ZIP` e `LIMITES_JUNIT`).
