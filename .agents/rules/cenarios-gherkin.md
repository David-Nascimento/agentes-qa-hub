---
trigger: glob
description: Padrão dos cenários Gherkin em português dos agentes de QA
globs: "**/*.feature"
---

# Cenários Gherkin

- Arquivo começa com `# language: pt`.
- Palavras-chave em português: `Funcionalidade`, `Cenário`, `Dado`, `Quando`, `Então`, `E`, `Mas`.
- Um `Quando` por cenário. Mais de uma ação = mais de um cenário.
- Nome do cenário com a chave do caso no Zephyr quando ela existir: `Cenário: PROJ-T12 Login com senha válida`. É assim que o Zeus casa o resultado do Jenkins com o caso.
- Tags: chave da story (`@PROJ-101`), id do critério (`@PROJ-101-CA01`) e tipo quando não for positivo (`@negativo`, `@borda`).
- Cenário negativo ou de borda testa uma regra que está na story. Não invente regra de negócio.
- Dados de teste fictícios (ex.: `qa@qa.com.br`). Nada de e-mail, CPF ou token real.
