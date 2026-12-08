# 0010 · Argos: monitor contínuo, somente leitura e sem IA

- **Status:** Aceito
- **Data:** 2026-12-08

## Contexto

O QA quer acompanhar as pipelines do Jenkins e do GitHub Actions e o tempo de execução dos cenários no Zephyr sem precisar pedir a um agente de IA a cada vez.

## Decisão

- Um agente fixo, o **Argos** (`npm run argos`), consulta as fontes a cada `ARGOS_INTERVALO_MIN` minutos (padrão 5).
- **Só leitura:** usa apenas `GET` (builds, execuções, resultados). Há teste que confere, no mock, que nenhuma escrita acontece.
- **Sem IA:** a análise é por regras (falhou, voltou, mais lento que média × fator, instável quando alterna entre passar e falhar). Barato, previsível e nada sai da máquina.
- Cada fonte é independente: uma fora do ar vira um alerta e as outras seguem.
- O estado fica em `saida/argos/estado.json`, para avisar só do que mudou. A primeira rodada registra o histórico sem alertar de cada cenário.
- Os resultados vão para `saida/argos/resumo.md` e para o painel, pelos mesmos eventos mascarados dos outros agentes.
- Para rodar sempre, usa o agendador do sistema operacional (tarefa agendada do Windows), não um serviço próprio.

## Consequências

- O GitHub exige token para repositório privado (fine-grained, Actions read-only). Sem token, o limite é de 60 consultas por hora.
- A rota de resultados do Zephyr (`testrun/{ciclo}/testresults`) pode variar entre versões do Server/DC; `ZEPHYR_API_PATH` continua configurável.
- Abrir bug ou comentar no Jira a partir de um alerta seria escrita: fica para um ADR futuro, com `DRY_RUN`.
