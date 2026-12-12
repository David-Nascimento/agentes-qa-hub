# ADR 0033: Estabilidade para uso contínuo (higienização da 1.0)

- Status: aceito
- Data: 2026-12-12

## Contexto

Com a 1.0, a esteira passa a ficar de pé por dias: o escritório aberto, o Cairós olhando o quadro, o Argos vigiando, o painel aberto no telão. Uma revisão do código e uma bateria de testes de comportamento (story repetida, queda no meio, Jenkins e Jira fora, três stories em paralelo, servidor reiniciado com o painel aberto, porta ocupada) encontrou pontos em que o uso contínuo quebrava ou degradava:

1. **Caso duplicado no Zephyr.** Rodar a mesma story de novo sem o `.feature` revisado (ou a story voltar para "Em teste" no quadro) criava todos os casos outra vez.
2. **Build disparado duas vezes.** Se o escritório caía com o build no Jenkins, a retomada disparava outro build em vez de acompanhar o que já estava rodando.
3. **Escritório preso depois de uma queda.** A trava só era liberada depois de 30 s sem sinal de vida, mesmo com o processo antigo morto na mesma máquina. Um pedido que derrubava o escritório entrava num laço de quedas.
4. **Laços que morrem por uma falha.** Um erro do banco numa volta da Héstia derrubava o processo; o Cairós desistia se o Jira estivesse fora na hora de abrir; uma rodada do Argos com o arquivo travado (antivírus, OneDrive) parava a vigia.
5. **Coisas que crescem para sempre.** `saida/eventos.jsonl`, o `estado.json` do Argos (cenários e jobs apagados), a memória de silêncio do Eco e os eventos do banco (limpos só ao abrir).
6. **Memória da Mnemósine perdida.** Com várias stories em paralelo, uma gravação apagava o aprendizado da outra; uma queda no meio da gravação deixava o JSON pela metade e a memória voltava a zero.
7. **Painel em dobro.** Com o servidor reiniciado e a aba aberta, o navegador reconectava e o histórico entrava de novo por cima: atividade, histórico e cartões em dobro.
8. **Porta ocupada derrubava o escritório**, com um erro técnico, logo depois de abrir.
9. **Quadro do Zeus e placar com números diferentes** no fim da story (o quadro contava o build inteiro do job; o placar, os casos da story).

## Decisão

- **Hermes confere antes de criar (`HERMES_CONFERIR`, padrão `true`).** Fora do `DRY_RUN`, antes de cada caso novo o Hermes procura no Zephyr um caso com o mesmo nome e o rótulo do cenário (ou a story ligada) e reaproveita. O resumo conta esses como reaproveitados. As aspas do nome vão escapadas na TQL. `false` volta ao comportamento antigo (uma consulta a menos por caso).
- **Build em curso no ponto de controle.** Assim que o Jenkins tira o build da fila, o número vai para o ponto de controle `build_em_curso:<camada>`. Na retomada, o Hefesto acompanha esse build até o fim; se ele não existe mais (404), dispara outro.
- **Trava que entende a queda.** Na mesma máquina, se o processo dono da trava não existe mais (ou é zumbi no Linux), o escritório novo assume na hora. Um pedido que já caiu 3 vezes (`MAX_QUEDAS`) vira `erro` com a explicação, em vez de voltar para a fila.
- **Laços resistentes.** A volta da Héstia, a vigia do Cairós e a do Argos capturam a falha da volta, registram uma vez (e de tempos em tempos enquanto durar) e tentam na próxima. O Cairós relê as colunas do quadro a cada hora. `npm run argos -- uma` continua falhando na hora, para quem roda manual ver o erro.
- **Fechar de qualquer jeito.** O escritório fecha igual com Ctrl+C, `SIGTERM` (Docker, serviço, tarefa agendada) e `SIGHUP` (terminal fechado): espera até 30 s as stories em andamento e solta a trava.
- **Limites.** `eventos.jsonl` gira ao passar de 20 MB (`eventos.1.jsonl`; o `npm run temis -- relatorio` lê os dois). O Argos guarda no máximo 3.000 cenários (os vistos por último) e tira do estado os jobs apagados do Jenkins. O Eco esquece as chaves de silêncio vencidas. A Héstia limpa os eventos antigos do banco uma vez por dia, não só ao abrir.
- **Gravação segura (`src/core/arquivos.js`).** A memória da Mnemósine é gravada de forma atômica (arquivo temporário e troca), em fila por arquivo e **mesclada**: na hora de gravar, relê o arquivo e aplica só as chaves que esta execução mudou.
- **Painel.** Ao reconectar, a página recomeça a visão antes de aplicar o histórico. O quadro do Zeus mostra no fim o mesmo resultado do placar (os casos da story). Com a porta ocupada, o painel recusa com o que fazer e o escritório segue sem ele.
- **Guarda das camadas.** `scripts/verificar-camadas.mjs` entra no `npm run check` (e, com ele, no CI e no Jenkinsfile): uma importação na direção errada (`core` importando `agentes`, por exemplo) ou um `import` no front do painel falha antes do review.

## Consequências

- Uma consulta a mais no Zephyr por caso novo. Em troca, a story pode voltar para "Em teste" quantas vezes for preciso sem lixo no Zephyr.
- A busca por nome depende da TQL do Zephyr Scale Server/DC aceitar `name = "..."` com aspas escapadas. Se a busca falhar, o Hermes avisa e cria (o comportamento antigo), nunca para o fluxo.
- Retomar um build vale para o executor Jenkins. No GitHub Actions a retomada ainda dispara outro workflow (anotado no roadmap).
- A mescla da memória resolve as gravações no mesmo processo (várias stories do escritório). Dois processos gravando ao mesmo tempo continuam sem trava entre si; o escritório é um por banco, então isso só acontece com `npm run zeus` manual ao lado do escritório.
