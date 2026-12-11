# Várias stories ao mesmo tempo

Decisão: [ADR 0024](../adr/0024-varias-stories-e-incidente-ate-a-resolucao.md).

## Rodar

```bash
npm run zeus -- PROJ-101 PROJ-102 PROJ-103
```

- `ZEUS_PARALELO` no `.env` diz quantas rodam ao mesmo tempo (padrão `1`: uma depois da outra; até 8). Com `ZEUS_PARALELO=2`, as duas primeiras começam juntas e a terceira entra quando uma termina.
- Uma story que falha não para as outras. No fim, o Zeus mostra uma linha por story:

```
Zeus · 3 stories
✓ PROJ-101: 3 ok · 0 falha
✗ PROJ-102: erro na etapa 4/5 · Jenkins: login recusado (HTTP 401)
⏸ PROJ-103: esperando aprovação (npm run temis -- aprovar PROJ-103)
1 de 3 precisam de atenção.
```

- Cada story grava na sua pasta (`saida/<STORY>/`). Com mais de uma rodando, cada linha do terminal começa com a story.
- `--feature` vale para uma story só. `--param` e `--camadas` valem para todas.
- Também dá para rodar em terminais (ou pipelines) separados: o painel junta tudo pelos eventos.

## Jenkins

Se as stories usam o mesmo job e ele não permite builds ao mesmo tempo, a segunda espera na fila do Jenkins. No mesmo comando, a Têmis sabe disso e não acusa atraso. Para rodar de verdade em paralelo, marque no job "Execute concurrent builds if necessary".

## No painel

- Cada evento sai com a story dele (até os logs), e o painel guarda um fluxo por story.
- O quadro mostra a story que acabou de andar; as outras em andamento aparecem como fichas no canto do cartão, com a etapa (ou "incidente").
- O Hermes atende as entregas em ordem de chegada. Com mais de uma story no escritório, o que ele carrega leva uma etiqueta com a chave e a cor da story.
- Incidentes são por story e ficam abertos até a resolução ([guia da Têmis](temis.md#o-incidente-fica-aberto-até-a-resolução)). O erro de uma story não fecha nem apaga o andamento da outra.
- Com outra story rodando, quem falhou não sai da mesa para a reunião (a outra story precisa dele): só o relato vai para a sala de incidente.
- O **▶ Rever** do histórico mostra só os eventos daquela story.
- O relatório do dia (`npm run temis -- relatorio`) conta o tempo de cada etapa por story.
