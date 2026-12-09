---
name: story-revisada
description: Fluxo recomendado com Jira e Jenkins reais e sem chave de LLM - avalia a story, gera os cenários, revisa o .feature com o QA na própria IDE e só então cria os casos e executa. Use quando pedirem para "preparar os testes da story X", "revisar e rodar a story X" ou para trabalhar com a story de verdade da empresa.
---

# Story revisada: gerar → revisar → executar

Neste fluxo **você (o agente da IDE) faz o papel da IA**: melhora os cenários junto com o QA. Os comandos `npm run …` fazem as integrações. Nada é criado no Jira antes da aprovação do QA.

## 0. Antes de tudo

- Confirme a chave da story e se o `.env` aponta para o **Jira real** ou para o **mock**. Diga só se as variáveis estão preenchidas, nunca os valores.
- Com Jira real, a política da empresa precisa permitir que a IDE leia dados da story. Na dúvida, pergunte ao QA.
- Se os critérios ficam num **campo próprio** do Jira, e não na descrição, rode `npm run hermes -- campos <CHAVE>` e peça ao QA para colocar o id em `JIRA_CAMPO_CRITERIOS`.

## 1. Avaliar a story

```
npm run atena -- avaliar <CHAVE>
```

Leia `saida/<CHAVE>/avaliacao-criterios.md`. Para cada critério vago, sugira uma reescrita no formato "Dado…, quando…, então…" **usando só o que a story diz**. Faltou informação (tempo, mensagem, limite)? Pergunte ao QA. Não invente.

## 2. Gerar o rascunho

```
npm run atena -- <CHAVE>
```

Gera `saida/<CHAVE>/<CHAVE>.feature`.

## 3. Revisar o .feature com o QA (o seu trabalho)

Edite o arquivo diretamente, seguindo a rule `cenarios-gherkin`:

- passos concretos e verificáveis (mensagem exata, status, valor);
- um `Quando` por cenário;
- inclua cenários `@negativo` e `@borda` que a story justifica: entrada inválida, permissão, limite, vazio, duplicado;
- remova o que for duplicado ou fora do escopo da story;
- **não apague** as tags `@<CHAVE>-CAxx` nem as tags `@PROJ-T…` que já existirem: é por elas que o Zeus reaproveita os casos;
- cenário novo pode ficar sem tag: o Zeus cria o caso e escreve a chave no arquivo.

Mostre ao QA o que mudou e peça aprovação.

## 4. Simular

```
npm run zeus -- <CHAVE> --feature saida/<CHAVE>/<CHAVE>.feature
```

com `DRY_RUN=true`. Confira em `saida/<CHAVE>/<CHAVE>.dry-run.feature` e no log quantos casos seriam criados e quantos reaproveitados. O arquivo revisado não é alterado.

## 5. Executar de verdade

Só com aprovação explícita do QA para `DRY_RUN=false`:

```
npm run zeus -- <CHAVE> --feature saida/<CHAVE>/<CHAVE>.feature
```

Com o Jira real, a **Têmis** para antes de gravar e pede a aprovação de uma pessoa: mostre `saida/<CHAVE>/revisao-temis.md` ao QA. **Quem aprova é ele**, rodando `npm run temis -- aprovar <CHAVE>`; depois, rode o mesmo comando do Zeus de novo.

O Zeus cria só os casos que ainda não existem, grava as chaves no próprio `.feature`, roda o job e grava os resultados no ciclo. Apresente o `resumo.md`.

## Não faça

- Não rode o passo 5 sem aprovação.
- Não rode o `zeus` **sem** `--feature` depois da revisão: ele geraria tudo de novo e ignoraria o trabalho do QA.
- Não mostre tokens nem o conteúdo do `.env`.
