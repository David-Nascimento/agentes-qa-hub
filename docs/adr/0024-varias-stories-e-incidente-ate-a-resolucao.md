# ADR 0024: várias stories ao mesmo tempo e incidente aberto até a resolução

- Status: aceito
- Data: 2026-12-11

## Contexto

O painel guardava um fluxo só: quando uma segunda story começava, o quadro trocava, os eventos da primeira caíam no fluxo da segunda e a sala de incidente fechava, mesmo com o problema de pé. Os logs não diziam de qual story eram, e o relatório do dia contava o tempo das etapas como se as stories fossem uma depois da outra. O Zeus rodava uma story por comando.

## Decisão

- **Story em todo evento.** `comStory(story, fn)` (`AsyncLocalStorage`, em `core/eventos.js`) guarda a story do trecho em execução; `emitir` completa a story de qualquer evento, inclusive logs. Com várias stories, cada linha do terminal começa com a story.
- **Várias stories num comando.** `npm run zeus -- A B C` roda até `ZEUS_PARALELO` ao mesmo tempo (`executarVarias`), cada uma no seu contexto; uma que falha não para as outras; `resumoVarias` dá uma linha por story.
- **Têmis e o job ocupado.** O Hefesto registra o job em uso (`usarJob`); se outra story do mesmo processo ocupa o job, o prazo da etapa 4 é renovado (até 5 vezes) em vez de virar alerta.
- **Painel por story.** `fluxos[story]`; o quadro mostra a story que acabou de andar e fichas das outras em andamento; o Hermes etiqueta o que carrega quando há mais de uma story.
- **Incidente até a resolução.** Um incidente por story e etapa. O erro traz `categoria` e `job`: de ambiente (`acesso`, `configuracao`, `instabilidade`) fecha quando qualquer story passa da etapa; de dados ou do fluxo, só quando a própria story passa. Também fecha com o Argos vendo o job voltar a passar e com `npm run temis -- resolver [STORY]`, que só registra (não fala com Jira nem Jenkins). "Fechar" só esconde o cartão.

## Consequências

- O painel continua somente leitura: a resolução à mão é um evento gravado pelo CLI, como a aprovação.
- Stories em terminais separados aparecem juntas no painel, mas a Têmis de um terminal não sabe do job ocupado pelo outro.
- Eventos antigos, sem story, continuam valendo para a última story iniciada.
