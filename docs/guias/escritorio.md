# Escritório: um comando para tudo (Héstia)

A **Héstia** é a guardiã do escritório. Com ele de pé, você só aponta a story e as tarefas; ela põe na fila, entrega ao Zeus e anota como terminou. Se o escritório cair no meio, o pedido volta para a fila e o Zeus **retoma de onde parou**, sem criar caso repetido, sem disparar build de novo e sem gravar resultado duas vezes. Decisão: [ADR 0026](../adr/0026-escritorio-fila-e-banco.md).

## Usar

Terminal 1, deixa tudo de pé (fila, painel e, se configurado, o Argos):

```bash
npm run escritorio
```

Terminal 2 (ou a IA da sua IDE), só aponta:

```bash
npm run pedir -- PROJ-101                         # o fluxo inteiro
npm run pedir -- PROJ-102 PROJ-103 --tarefas cenarios
npm run pedir -- PROJ-104 --tarefas executar --prioridade alta
npm run pedir -- PROJ-105 --tarefas casos,Ares    # e só o Ares do registro do Jano
```

Ou deixe o **Cairós** olhar o quadro do Jira: a story que cai em "Pronto para teste" ou "Em teste" (também Ready for QA, In Test…) entra sozinha na fila ([guia do Cairós](cairos.md)):

```bash
npm run escritorio -- --quadro    # ou QUADRO_VIGIAR=true no .env
```

Acompanhar e corrigir:

```bash
npm run pedir -- fila          # o que está rodando, na fila e o que terminou
npm run pedir -- ver 7         # um pedido e os pontos de controle dele
npm run pedir -- retomar 7     # pedido com erro volta para a fila e retoma do último ponto
npm run pedir -- cancelar 8    # só antes de começar
npm run hestia                 # o escritório está de pé? quantos na fila?
```

O painel (`http://localhost:4848`) mostra a fila na caixa **Fila do escritório · Héstia**, e a Héstia ganha mesa na **RECEPÇÃO**: ela recebe o pedido e o Hermes leva ao Zeus.

## Tarefas

Cada tarefa inclui as anteriores.

| Tarefa | Até onde vai | Escreve fora? |
| --- | --- | --- |
| `cenarios` | Lê a story, avalia os critérios e gera o `.feature` (para antes do portão da Têmis) | Não |
| `casos` | Cria no Zephyr os casos que ainda não existem | Zephyr |
| `executar` | Roda os testes e mostra o resultado no resumo, **sem gravar no ciclo** | Dispara o build |
| `gravar` ou `tudo` (padrão) | O fluxo inteiro | Zephyr e build |

Nomes de agentes do registro do Jano também valem nas tarefas: só os nomeados entram (sem nomes, entram todos os que combinam com a story). Palavra desconhecida para com a lista do que vale.

O mesmo `--tarefas` funciona no comando direto: `npm run zeus -- PROJ-101 --tarefas cenarios`.

## Regras da fila

- Um pedido igual (mesma story e tarefas) ainda na fila ou rodando não é repetido; `--repetir` força.
- `--prioridade alta` passa na frente (`baixa` vai para o fim; também aceita número).
- A mesma story nunca roda duas vezes ao mesmo tempo.
- Até `ZEUS_PARALELO` stories ao mesmo tempo.
- Um escritório por banco: um segundo `npm run escritorio` avisa que já há um aberto. Se o primeiro cair, depois de 30 s sem sinal de vida o próximo assume.
- `Ctrl+C` fecha o escritório: para de pegar pedidos e espera até 30 s os que estão rodando. O que não terminar volta para a fila no próximo início.

## Retomada (pontos de controle)

Cada pedido guarda no banco o que cada etapa já produziu:

| Ponto | O que guarda | Ao retomar |
| --- | --- | --- |
| `cenarios` | os cenários gerados (com IA, a mesma resposta) | não gera de novo |
| `casos_parcial` | cada caso, assim que é criado no Zephyr | não cria de novo os que já foram; na retomada, o Hermes ainda procura no Zephyr (só leitura) o que pode ter sido criado no instante da queda |
| `casos` | os casos criados no Zephyr (e os que já estavam lá) | não cria de novo |
| `build_em_curso:<camada>` | o número do build assim que o Jenkins o tira da fila | acompanha o mesmo build até o fim, sem disparar outro (se ele sumiu do Jenkins, dispara de novo) |
| `execucao` | builds e resultados de cada camada | não dispara build de novo |
| `triagem` | a triagem da Mnemósine | não registra o histórico duas vezes |
| `gravados` | as chaves já gravadas no ciclo | não grava duas vezes |

## Quedas e uso contínuo

- **Reabrir depois de uma queda:** na mesma máquina, o escritório novo vê que o processo antigo não existe mais e assume o banco na hora. Em outra máquina, espere 30 s (o sinal de vida do antigo vence).
- **Pedido que derruba o escritório:** depois de 3 quedas no meio do mesmo pedido, ele vira `erro` ("parou no meio 3 vezes") em vez de voltar para a fila. Olhe o log e retome com `npm run pedir -- retomar <ID>`.
- **Fechar:** `Ctrl+C`, `SIGTERM` (serviço, Docker, tarefa agendada) ou fechar o terminal: todos esperam até 30 s as stories em andamento.
- **Falha passageira:** um erro do banco numa volta (arquivo ocupado, disco cheio) vira aviso, e a Héstia tenta na volta seguinte. Os eventos antigos saem do banco ao abrir e uma vez por dia.
- **Painel:** porta ocupada não derruba o escritório: ele segue sem painel e diz como trocar a porta (`PAINEL_PORTA`).

Detalhes e motivos: [ADR 0033](../adr/0033-estabilidade-para-uso-continuo.md).

## O banco

`saida/agentes.db` (fora do Git), SQLite que já vem no Node 22.9+ (os scripts passam `--experimental-sqlite`, que o 22.9 exige), sem dependência. Guarda a fila, os pontos de controle e os **eventos**: todo comando grava neles e o painel lê de lá (o `saida/eventos.jsonl` continua sendo gravado, para o relatório do dia e para quem já lê o arquivo). Eventos com mais de `ESCRITORIO_DIAS_EVENTOS` dias (padrão 30) são apagados ao abrir o escritório.

| Variável | Padrão | O que é |
| --- | --- | --- |
| `BANCO_ARQUIVO` | `saida/agentes.db` | Arquivo do banco. `BANCO=off` desliga (só o `.jsonl`) |
| `ZEUS_PARALELO` | `1` | Quantas stories rodam ao mesmo tempo |
| `ESCRITORIO_ARGOS` | `true` | `false` não liga o Argos junto (ou `npm run escritorio -- --sem-argos`) |
| `ESCRITORIO_DIAS_EVENTOS` | `30` | Por quantos dias os eventos ficam no banco |
| `PAINEL_PORTA` | `4848` | Porta do painel (`--sem-painel` não sobe o painel) |

Para olhar o banco por fora, qualquer cliente SQLite serve (por exemplo, `sqlite3 saida/agentes.db "select id, story, estado from pedidos"`). Só leia: quem escreve é o escritório.
