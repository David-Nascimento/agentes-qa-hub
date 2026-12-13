# Guia da Atena: critérios, cenários e revisão

A Atena cuida de tudo o que vem antes da execução: avalia a story, gera os cenários e lê o `.feature` revisado.

## 1. Qualidade dos critérios de aceite

Critério vago gera cenário vago. Antes de gerar qualquer cenário, a Atena avalia cada critério, **localmente e sem IA**:

| Problema | Exemplo | Sugestão da Atena |
| --- | --- | --- |
| Termo vago | "deve ser **rápido**", "mensagem **adequada**", "**etc.**" | Troque por algo medível: "em até 2 segundos", a mensagem exata |
| Sem resultado esperado | "Cliente cria carrinho" | Complete com "então <o que o usuário vê>" |
| Limite sem número | "limite **máximo** de itens" | Informe o valor: "até 10 itens" |
| Várias ações | dois "quando" no mesmo critério | Um critério por ação |
| Fora do formato | texto livre | "Dado <contexto>, quando <ação>, então <resultado>" |

```powershell
npm run atena -- avaliar PROJ-104     # story mal escrita do mock: nota 25/100
```

**Os critérios podem vir do jeito que o time escreve no Jira.** Um por linha ("Dado X, quando Y, então Z") ou como cenário em várias linhas, com ou sem negrito e marcador, em português ou inglês:

```
Cenário 1: Acesso realizado com sucesso
*Dado* que sou um usuário com cadastro ativo,
*Quando* preencho e-mail e senha corretos,
*Então* vejo a tela inicial com o meu nome no topo.
```

Cada cenário vira **um** critério: os passos ficam como foram escritos e o título vira o nome do cenário. Sem a seção "Critérios de aceite", a Atena usa os cenários que achar na descrição. Ninguém precisa reescrever a story para os agentes.

- O resultado fica em `saida/<STORY>/avaliacao-criterios.md`, pronto para levar ao refinamento.
- No `.feature`, cada cenário que veio de um critério vago ganha o comentário `# ATENÇÃO`.
- O Zeus sempre mostra a nota. Com `ATENA_BLOQUEAR_VAGOS=true`, ele **para antes de criar casos** quando há critério vago.

### Critérios num campo próprio do Jira

Por padrão, a Atena lê a seção "Critérios de aceite" da descrição. Se a empresa usa um campo separado:

```powershell
npm run hermes -- campos PROJ-101     # o campo provável aparece primeiro
```

Coloque o id em `JIRA_CAMPO_CRITERIOS` (ex.: `customfield_10500`). O campo tem prioridade sobre a descrição e pode ser texto, lista ou o formato ADF do Jira Cloud.

## 2. Geração dos cenários

### Por regras (padrão)

- `Dado…, quando…, então…` vira passos Gherkin; "e …" no resultado vira um passo `E`.
- Critério em texto livre vira um cenário marcado `# REVISAR`.
- Determinístico: mesma story, mesmos cenários. Nada sai da máquina.

### Com IA (opcional)

```
IA_PROVIDER=gemini          # ou anthropic, openai, azure, deepseek, mistral, groq, xai, openrouter, ollama, lmstudio, compativel (docs/guias/ia.md)
IA_API_KEY=<sua chave>
```

Com IA, a Atena:

- **valida** a resposta (passos em Gherkin, um `Quando` por cenário, critério existente);
- garante **cobertura**: critério que a IA esquecer entra pelas regras;
- marca os cenários com `@negativo` ou `@borda` e avisa no topo do `.feature` que foram sugeridos por IA;
- **volta para as regras** se o modelo estiver fora do ar ou responder fora do formato.

**Privacidade:** antes do envio, e-mails, tokens, números longos (CPF, conta, telefone) e URLs são mascarados. Mesmo assim, o título e os critérios vão para o provedor. Com o Jira da empresa, confira a política interna.

Para testar sem chave real: `IA_PROVIDER=gemini`, `IA_API_KEY=qualquer`, `IA_URL=http://localhost:8089` (o mock). Para os provedores no formato OpenAI, use `IA_URL=http://localhost:8089/v1`. Todos os provedores e exemplos: [guia de IA](ia.md).

## 3. Revisão: o `.feature` revisado é a fonte da verdade

Sem chave de LLM, quem melhora os cenários é o QA com o agente da IDE. No Antigravity, a skill `story-revisada` conduz o fluxo.

```powershell
npm run atena -- avaliar PROJ-101       # 1. nota e sugestões
npm run atena -- PROJ-101               # 2. rascunho em saida/PROJ-101/PROJ-101.feature
#                                         3. QA + IDE revisam o arquivo
npm run zeus -- PROJ-101 --feature saida/PROJ-101/PROJ-101.feature   # 4. com DRY_RUN=true, depois de verdade
```

O que o Zeus faz com o arquivo revisado:

- **não gera nada de novo**: executa o que está no arquivo;
- cenário com `@PROJ-T…` **reaproveita o caso**; cenário novo vira caso novo;
- grava as chaves novas **no próprio arquivo**, preservando comentários, passos e ordem. Rodar de novo não duplica nada no Zephyr;
- com `DRY_RUN=true`, não toca no arquivo: a simulação sai em `<STORY>.dry-run.feature`;
- recusa arquivo de outra story.

Boas práticas na revisão (também na rule `cenarios-gherkin` do Antigravity):

- passos concretos e verificáveis (mensagem exata, status, valor);
- um `Quando` por cenário;
- cenários `@negativo` e `@borda` só para regras que a story já tem;
- **não apague** as tags `@<STORY>-CAxx` nem `@PROJ-T…`;
- "Esquema do Cenário" com `Exemplos` vira **um caso** no Zephyr, com a tabela no script; cada linha do relatório conta para esse caso e ele só passa se todas passarem ([ADR 0029](../adr/0029-esquema-do-cenario.md)). Use `<coluna>` só com colunas que existem na tabela.
