---
name: jano-registro
description: Liga um agente de fora (qualquer linguagem, comando ou URL) no fluxo do Zeus pelo registro do Jano, mostra quais agentes entram numa story e testa um agente sozinho. Use quando o usuário quiser "plugar um agente novo", "conectar outro agente no fluxo" ou perguntar "quem roda nesta story?".
---

# Jano: agentes registrados

O Jano é o porteiro: cada arquivo `registro/<nome>.json` põe um agente no fluxo sem mexer no núcleo. O Zeus chama o agente no ponto certo e junta o parecer no `resumo.md` da story. Guia completo: `docs/guias/jano.md`.

## Ligar um agente

1. Pergunte o que o agente faz, **em que ponto entra** (`leitura`, `cenarios`, `casos`, `execucao`, `fim`), para quais stories (`quando`: labels, componentes, palavras) e como é chamado (`comando` local ou `url`).
2. Crie `registro/<nome>.json`. O nome não pode ser de um agente do núcleo (Zeus, Atena, Hermes, Hefesto, Argos, Têmis, Íris, Mnemósine, Jano). URL fora da máquina precisa ser `https://`.
3. Token de URL: no arquivo vai só o **nome** da variável (`"tokenEnv": "ARES_TOKEN"`); o valor fica no `.env`. Nunca escreva o token no registro.
4. `bloqueia: true` só quando o usuário pedir: se o agente falhar, o fluxo para na etapa dele.
5. Teste sozinho: `npm run jano -- testar <NOME> [STORY]`.
6. Veja quem entra numa story: `npm run jano -- plano <STORY>`.

## Contrato

- Entrada (stdin do comando ou corpo do POST): JSON com `versao`, `agente`, `ponto`, `dryRun`, `story` (título e descrição mascarados) e, conforme o ponto, `cenarios`, `casos`, `execucoes`, `resultados`, `totais`.
- Saída (última linha JSON do stdout ou corpo da resposta): `{ "status": "ok" | "alerta" | "falha", "resumo": "...", "itens": [{ "nome", "status", "detalhe" }] }`.
- Com `dryRun: true`, o agente não deve gravar nada fora da máquina.

## Exemplo

`registro/exemplos/ares.json` (revisão de segurança dos cenários). Para ligar: copie para `registro/ares.json`.
