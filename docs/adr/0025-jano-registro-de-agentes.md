# ADR 0025: Jano, registro de agentes de fora no fluxo do Zeus

- Status: aceito
- Data: 2026-12-11

## Contexto

O projeto vai crescer com agentes de outras pessoas e equipes. Até aqui, pôr um agente no fluxo exigia mudar o `zeus.js`, escrever em Node e mexer no painel. As etapas (Jira → Atena → Zephyr → Hefesto → gravar) estavam fixas no código.

## Decisão

- **Registro em arquivos.** Cada agente é um `registro/<nome>.json`: nome, papel, ponto do fluxo (`leitura`, `cenarios`, `casos`, `execucao`, `fim`), para quais stories (`quando`), como é chamado (`comando` ou `url`), tempo-limite e se bloqueia o fluxo quando falha.
- **Contrato em JSON, em qualquer linguagem.** Entrada no stdin (ou no corpo do POST) com a story mascarada e o que já existe naquele ponto; saída com `status` (`ok`, `alerta`, `falha`), `resumo` e `itens`. Qualquer outra coisa vira `falha` com o motivo; nada lança exceção no Zeus.
- **Jano, o porteiro** (`src/agentes/jano.js`, `npm run jano`): valida o registro, diz quem entra em cada story (`plano`), testa um agente sozinho (`testar`) e faz a chamada com tempo-limite.
- **O Zeus orquestra tudo.** Em cada ponto, ele pergunta ao Jano quem entra, chama em ordem, emite `trabalho_inicio` e `trabalho` para o painel e junta os pareceres no `relatorio.json` e no `resumo.md`. Um agente com `bloqueia: true` que falha para o fluxo na etapa dele (antes do Zephyr, se o ponto for `cenarios`).
- **Segurança.** Nome de agente do núcleo é recusado; URL fora da máquina precisa ser `https://`; token só por nome de variável (`tokenEnv`); dados da story mascarados (`mascararDados`); `dryRun` vai na entrada.

## Consequências

- Agente novo = um arquivo de registro e o programa dele, sem mexer no núcleo nem no painel (a mesa aparece sozinha).
- Agentes registrados opinam e podem barrar o fluxo, mas ainda não alteram cenários nem resultados: isso fica para uma próxima versão do contrato (`versao: 2`).
- Configuração montada à mão (testes) só lê registro com `REGISTRO_PASTA` explícito: um `registro/` local não muda o resultado dos testes.
