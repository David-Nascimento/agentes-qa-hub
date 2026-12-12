# Cairós: as colunas de teste do Jira alimentam a fila

O **Cairós** olha o quadro do Jira. Quando uma story cai em **"Pronto para teste"** ou em **"Em teste"** (ou nos nomes em inglês, ou nos do seu time), ele põe a story na fila do escritório com as tarefas daquela coluna. Ninguém precisa rodar `npm run pedir`. Decisão: [ADR 0032](../adr/0032-cairos-quadro-do-jira.md).

## Ligar

```bash
npm run cairos                 # quais colunas ele reconheceu no seu projeto
npm run cairos -- agora        # olha o quadro uma vez e põe na fila o que caiu nas colunas
npm run escritorio -- --quadro # o escritório olhando o quadro a cada minuto
```

Para o escritório sempre olhar o quadro, ponha `QUADRO_VIGIAR=true` no `.env`.

```
$ npm run cairos
Cairós · projeto PROJ · tipos: Story
  pronto para teste: Pronto para Teste → cenarios
  em teste:          Em teste → tudo
  outras colunas:    A fazer, Refinamento, Em desenvolvimento, Concluído
```

## O que acontece em cada coluna

| Coluna | Reconhece (sem acento e sem caixa) | Tarefas (padrão) |
| --- | --- | --- |
| **Pronto para teste** | Pronto para teste, Pronta para teste, Aguardando teste, Aguardando QA, A testar · Ready for Test, Ready for Testing, Ready to Test, Ready for QA, To Test, Awaiting QA | `cenarios`: a Atena gera o `.feature` para o QA revisar |
| **Em teste** | Em teste, Teste, Testes, Testando, Em QA, QA, Homologação, Em validação · In Test, Testing, Test, In QA, QA in Progress, Under Test | `tudo`: o fluxo inteiro; se já existe `saida/<STORY>/<STORY>.feature`, usa o revisado |

Com Jira real, a Têmis continua esperando a sua aprovação antes de gravar no Zephyr, e o `DRY_RUN` vale como sempre.

## Ajustar para o seu time

| Variável | Padrão | O que é |
| --- | --- | --- |
| `QUADRO_VIGIAR` | `false` | O `npm run escritorio` olha o quadro |
| `QUADRO_COLUNAS_PRONTO` | — | Nomes do seu time para "pronto para teste" (vírgula). Vencem os sinônimos |
| `QUADRO_COLUNAS_EM_TESTE` | — | Nomes do seu time para "em teste" |
| `QUADRO_TAREFAS_PRONTO` | `cenarios` | `cenarios`, `casos`, `executar`, `tudo` e/ou agentes do registro |
| `QUADRO_TAREFAS_EM_TESTE` | `tudo` | Idem |
| `QUADRO_TIPOS` | Story, História, Estória, User Story | Tipos de issue que contam como story |
| `QUADRO_JQL` | — | Filtro a mais, ex.: `sprint in openSprints()` ou `component = Pagamentos` |
| `QUADRO_INTERVALO_S` | `60` | De quanto em quanto tempo olha (mínimo 15) |
| `QUADRO_PRIMEIRA` | `registrar` | Na primeira olhada, só registra o que já estava nas colunas; `enfileirar` inclui |

Exemplo de um time que chama a coluna de "QA" e valida com o PO:

```dotenv
QUADRO_COLUNAS_PRONTO=QA
QUADRO_COLUNAS_EM_TESTE=Validação do PO
```

## Regras

- Entra na fila quando a story **cai** na coluna (ou passa de "pronto" para "em teste"). Parada na mesma coluna, não entra de novo.
- Se a story volta para desenvolvimento e depois para teste, entra de novo.
- Pedido igual já na fila não repete (regra da Héstia).
- O Cairós só **lê** o Jira; quem escreve é o Zeus, do jeito de sempre.
- Story que volta para "Em teste" reaproveita os casos que já tem no Zephyr (o Hermes procura antes de criar): nada duplica.
- Jira fora do ar, mesmo na hora de abrir o escritório: o Cairós avisa e tenta de novo a cada volta. As colunas do projeto são relidas a cada hora (coluna nova ou renomeada entra sem reiniciar).
- No painel, o Cairós tem a mesa **QUADRO** no andar de cima, com um mini quadro onde um cartão passa de coluna; cada story que cai aparece na atividade.
