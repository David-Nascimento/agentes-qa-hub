# ADR 0030: bug no Jira para falha nova (Mnemósine)

- Status: aceito
- Data: 2026-12-11

## Contexto

A Mnemósine classifica cada falha (nova, recorrente, conhecida, instável) e sugere o bug provável, mas abrir o bug era sempre à mão. Abrir bugs sozinho é escrita no Jira de outras pessoas: precisa ser opcional, sem duplicar e com a pessoa no controle.

## Decisão

- `MNEMOSINE_BUGS`: `off` (padrão), `propor` ou `abrir`.
  - `propor`: o Zeus deixa em `saida/<STORY>/bugs-propostos.md` e `.json` um rascunho por falha que pede bug. Nada vai para o Jira. A pessoa abre com `npm run mnemosine -- abrir-bugs <STORY> [CASO…]`.
  - `abrir`: o Zeus abre no Jira, mas só no fluxo inteiro (nunca nas tarefas `cenarios`, `casos` ou `executar`) e nunca com `DRY_RUN`.
- **Pede bug:** falha `nova` ou `recorrente`, sem bug ligado e **sem bug provável parecido** no Jira (se a Mnemósine achou um parecido, a pessoa decide ligar).
- **Sem duplicar:** o bug leva o rótulo `erro-<assinatura>` (a mesma assinatura da memória de erros). Antes de abrir, a Mnemósine procura um bug aberto com esse rótulo: se existe, só liga. Se a busca falhar, não abre. Na retomada, o ponto de controle `bugs` evita abrir de novo.
- O bug é ligado à story (`MNEMOSINE_BUG_LIGACAO`, padrão `Relates`) e entra na memória: a próxima falha igual já vira "conhecida". No máximo `MNEMOSINE_MAX_BUGS` (padrão 3) por execução.
- O resumo é `[<caso>] <cenário>: <primeira linha do erro>`; a descrição traz story, caso, execução, camada, triagem e o erro (já mascarado pelo Hefesto).

## Consequências

- Rotas novas: `POST /rest/api/2/issue` e `POST /rest/api/2/issueLink` (no mock também).
- Contra o Jira corporativo, comece com `propor`: o tipo de issue (`MNEMOSINE_BUG_TIPO`) e campos obrigatórios variam por projeto; se o Jira exigir um campo a mais, o erro diz qual.
