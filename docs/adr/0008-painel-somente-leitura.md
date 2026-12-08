# 0008 · Painel somente leitura, alimentado por arquivo de eventos

- **Status:** Aceito
- **Data:** 2026-12-08

## Contexto

Acompanhar os agentes pelo terminal é pouco visual. Avaliamos o Habblaud, um escritório de agentes pronto, e descartamos: ele aprova permissões e manda mensagens aos agentes pelo navegador, o que abre uma porta para qualquer processo local agir em nome do QA.

## Decisão

- Os agentes gravam eventos em `saida/eventos.jsonl` (uma linha JSON por passo), com a mesma máscara de segredos dos logs.
- `npm run painel` lê o arquivo e envia as novidades por Server-Sent Events para uma página em pixel art.
- O painel é **somente leitura**: só `GET`, só `127.0.0.1`, verificação do cabeçalho `Host`, CSP. Não conhece tokens e não fala com Jira nem Jenkins.
- O CLI liga os eventos; os testes e o uso como biblioteca não gravam nada, a menos que `EVENTOS_ARQUIVO` seja definido.

## Consequências

- O painel e os agentes rodam em processos separados: o painel pode ser aberto antes, durante ou depois do fluxo e reconstrói o estado pelo histórico.
- Não há como disparar fluxos pelo painel. Se um dia for preciso, será outro ADR, com autenticação e `DRY_RUN` obrigatório.
- Continua sem dependências: HTTP, SSE e canvas nativos.
