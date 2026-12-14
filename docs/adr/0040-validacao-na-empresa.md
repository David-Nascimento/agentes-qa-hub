# ADR 0040: Fail-closed na aprovação, ciclo do Zephyr e ajustes da validação na empresa

- Status: aceito
- Data: 2026-12-14

## Contexto

A primeira validação contra o Jira, o Zephyr Scale Server e o Jenkins de uma empresa achou casos que o mock não mostrava:

- Um build UNSTABLE com o JUnit só de testes pulados ("0 ok · 0 falha · 5 sem resultado") saía como `situacao: ok`, porque o Zeus olhava só `totais.fail`.
- Job com parâmetros recusa o `/build` (HTTP 400). `JENKINS_JOB` apontando para uma pasta não roda nada, e o erro aparecia como "o Jenkins não devolveu o item da fila".
- O Zephyr da empresa aceita o BDD só com as palavras-chave em inglês e exige campos próprios no caso.
- O job cria o ciclo de teste e imprime a chave no console; o ciclo precisa ficar ligado à story, e o `PUT` do ciclo responde 500 sem `projectKey` e `name`.
- O painel pintava de verde o build UNSTABLE e as etapas que não aconteceram.
- A máquina da empresa tem Node 22.9, em que o `node:sqlite` exige `--experimental-sqlite`.
- O hub roda pelo binário `agentes-qa` de dentro do projeto de automação: sem `.env` ali, o CLI não achava a configuração, e os eventos iam para a `saida/` daquele projeto, longe do painel.

## Decisão

1. **Fail-closed:** a execução não é aprovada quando há teste reprovado, quando o build não termina SUCCESS (UNSTABLE, FAILURE, ABORTED) ou quando um build real termina sem nenhum teste aprovado e com teste pulado ou sem resultado (`execucaoComFalha`). Vale para `situacao.json`, a linha do resultado e o código de saída do `npm run zeus`. Quem aprova é evidência, não ausência de erro.
2. **Incidente de testes:** a Têmis abre a sala de incidente na etapa 4 quando o build termina UNSTABLE, FAILURE ou ABORTED (categoria `testes`, não é de ambiente). Ele só fecha com evidência: um build SUCCESS do mesmo job e da mesma story, a story terminar SUCCESS, o Argos ver o job voltar a passar ou `npm run temis -- resolver`. Seguir para a etapa 5 não fecha.
3. **Jenkins:** `/build` com HTTP 400 vira `/buildWithParameters` (valores padrão do job). `JENKINS_JOB` que é pasta ou sigla (Folder, multibranch): o Zeus e o Hefesto (`resolverJobAutomatico`) leem a classe do job antes; um job só dentro da pasta é esse; vários, o do componente da story; sem componente que resolva, o job com o nome da pasta, com `main` e `master` antes das outras branches.
4. **Zephyr:** HTTP 400 de BDD inválido repete uma vez com Given/When/Then/And/But (o texto dos passos fica em português). `ZEPHYR_CUSTOM_FIELDS` leva os campos próprios no caso. `ZEPHYR_CYCLE=auto` lê a chave do ciclo do console do job (`[TEST_CYCLE] [CHAVE]`). Com todos os builds SUCCESS, o Eudoro liga o ciclo à story: lê o ciclo e faz o `PUT` com `projectKey`, `name` e `issueKey` (`ZEPHYR_VINCULAR_CICLO=false` desliga).
5. **Perguntas no terminal:** antes de criar casos de verdade (`DRY_RUN=false`), o `npm run zeus` pergunta; `JENKINS_PERGUNTAR` lista parâmetros sim/não do job para perguntar. Só com terminal interativo e fora de esteira (`CI`, `BUILD_NUMBER`, `JENKINS_HOME`, `GITHUB_ACTIONS`); sem isso vale o padrão. `PERGUNTAR=false` desliga.
6. **Listas do `.env`** aceitam vírgula ou ponto e vírgula.
7. **Painel:** build UNSTABLE (ou 0 ok com teste pulado) amarelo no quadro, na linha do tempo e no histórico; FAILURE e ABORTED vermelhos; casos sem nenhum criado nem reaproveitado e gravação sem nada gravado ficam cinza. O `fluxo_fim` passa a levar `buildResultado` e `gravados`.
8. **Node 22.9+:** os scripts levam `--experimental-sqlite` (nas versões novas a flag não muda nada).
9. **Binário `agentes-qa`:** `bin` no `package.json` e o `src/cli/index.js` executável, com o shebang `#!/usr/bin/env -S node --disable-warning=ExperimentalWarning --experimental-sqlite`. Sem `.env` nem `infra/env/.env` na pasta atual, o CLI carrega o `infra/env/.env` do hub (sem passar por cima do que já veio). `eventos.jsonl` e `agentes.db` ficam sempre na `saida/` do hub (achada pelo `import.meta.url`), salvo `EVENTOS_ARQUIVO` e `BANCO_ARQUIVO`; os arquivos da story continuam em `saida/<STORY>/` da pasta atual.

## Consequências

- Mais stories aparecem como "precisam de atenção": build UNSTABLE sem teste reprovado da story também conta.
- A sala de incidente passa a acender em build UNSTABLE; a triagem da Mnemósine diz se é defeito novo, conhecido ou instável.
- Um `GET` a mais por execução (a classe do job), só leitura e ignorado se falhar.
