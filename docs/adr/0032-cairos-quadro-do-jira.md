# ADR 0032: Cairós, as colunas de teste do Jira alimentam a fila

- Status: aceito
- Data: 2026-12-11

## Contexto

Até aqui alguém precisava pedir cada story (`npm run pedir`). Na rotina do time, o gatilho natural é o quadro do Jira: a story cai em "Pronto para teste" ou em "Em teste". Os nomes variam por time e por idioma ("Ready for QA", "Testing", "QA", "Teste", "Homologação").

## Decisão

- Novo agente **Cairós** (`src/agentes/cairos.js`), o momento certo: olha o quadro do Jira e põe na fila do escritório (ADR 0026) a story que **caiu** numa coluna de teste.
- **Colunas:** lê os status do projeto (`GET /rest/api/2/project/{projeto}/statuses`) e reconhece, nos tipos de story (`Story`, `História`, `Estória`, `User Story`, ou `QUADRO_TIPOS`), duas colunas por sinônimos em português e inglês, sem acento e sem caixa:
  - **pronto para teste** ("Pronto para teste", "Aguardando teste", "Ready for Test", "Ready for QA", "To Test"…);
  - **em teste** ("Em teste", "Teste", "Testando", "QA", "Homologação", "In Test", "Testing"…).
  Nomes próprios do time entram por `QUADRO_COLUNAS_PRONTO` e `QUADRO_COLUNAS_EM_TESTE` e vencem os sinônimos. A JQL só usa status que o projeto tem (status inexistente na JQL dá erro no Jira).
- **Tarefas por coluna:** pronto → `QUADRO_TAREFAS_PRONTO` (padrão `cenarios`, para o QA revisar o `.feature`); em teste → `QUADRO_TAREFAS_EM_TESTE` (padrão `tudo`). No "em teste", se existe `saida/<STORY>/<STORY>.feature`, o pedido usa o revisado. A Têmis continua pedindo aprovação antes de gravar no Zephyr real.
- **Caiu, não está:** a última coluna vista de cada story fica no banco (tabela `quadro`, migração 3). Entra na fila quando aparece numa coluna de teste ou muda de uma para a outra; sai da memória quando deixa as colunas de teste, e entra de novo se voltar. Na **primeira olhada**, por padrão só registra o que já estava lá (`QUADRO_PRIMEIRA=enfileirar` inclui).
- **Onde roda:** `npm run escritorio` com `QUADRO_VIGIAR=true` (ou `--quadro`), a cada `QUADRO_INTERVALO_S` (padrão 60, mínimo 15). Também `npm run cairos` (colunas reconhecidas), `npm run cairos -- agora` (uma olhada) e `npm run cairos -- vigiar`. Falha de rede numa volta só vira log.
- **Só leitura no Jira:** o Cairós escreve só na fila local. Quem fala com o Jira e o Zephyr é o Zeus, com `DRY_RUN`.

## Consequências

- Olhar o quadro é polling (uma busca por volta); webhooks do Jira exigiriam um endereço que o Jira alcance, o que o escritório local não tem.
- Uma story que passa pelas duas colunas entre duas voltas entra uma vez só, com a coluna em que está.
