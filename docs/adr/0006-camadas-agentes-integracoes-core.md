# 0006 · Camadas agentes / integrações / core

- **Status:** Aceito
- **Data:** 2026-12-08

## Contexto

Na primeira versão, cada agente montava as próprias requisições HTTP. Trocar o Zephyr ou o Jenkins exigiria mexer na regra de negócio.

## Decisão

- `src/agentes/`: decisões de QA (o que fazer, `DRY_RUN`, quando parar).
- `src/integracoes/`: só chamadas aos sistemas externos (endpoints, formatos, autenticação).
- `src/core/`: config, HTTP com retry e mascaramento, log.
- `src/cli/`: entrada dos comandos.

Dependência sempre para baixo: `cli → agentes → integracoes → core`.

## Consequências

- Trocar um sistema externo é escrever uma integração nova com a mesma interface.
- As integrações podem ser testadas isoladamente contra o mock.
- Um pouco mais de arquivos; compensado pela clareza para quem chega ao projeto.
