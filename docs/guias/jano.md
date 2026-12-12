# Jano: agentes de fora no fluxo

O **Jano** é o porteiro (deus romano das portas e passagens). Ele deixa agentes de fora entrarem no fluxo do Zeus sem mexer no núcleo: cada agente é um arquivo `registro/<nome>.json` e um programa em **qualquer linguagem** (ou uma URL) que recebe JSON e devolve JSON. Decisão: [ADR 0025](../adr/0025-jano-registro-de-agentes.md).

```
Jira → [leitura] → Atena → [cenarios] → portão da Têmis → Zephyr → [casos] → Hefesto → [execucao] → gravar → [fim]
```

Os colchetes são os **pontos** onde um agente registrado entra. Em cada ponto, o Zeus pergunta ao Jano quem entra para aquela story, chama um de cada vez e junta o parecer no `resumo.md` (seção "Agentes registrados") e no `relatorio.json` (`agentes`).

## Ligar um agente

```bash
cp registro/exemplos/ares.json registro/ares.json
npm run jano                    # lista os agentes registrados
npm run jano -- plano PROJ-101  # quem entra no fluxo desta story e por quê
npm run jano -- testar Ares     # chama o agente sozinho e mostra o parecer
```

Depois disso, todo `npm run zeus` (com uma ou várias stories) já chama o Ares quando a story combinar.

## O arquivo do registro

```json
{
  "nome": "Ares",
  "papel": "revisão de segurança dos cenários",
  "ponto": "cenarios",
  "quando": { "labels": ["seguranca"], "componentes": [], "palavras": ["senha", "token"] },
  "comando": "node registro/exemplos/ares.mjs",
  "tempoLimiteS": 30,
  "bloqueia": false,
  "cor": "#B3403A",
  "acaoNaFalha": "Inclua os cenários de segurança que o Ares apontou no .feature e rode de novo."
}
```

| Campo | Obrigatório | O que é |
| --- | --- | --- |
| `nome` | sim | Nome no terminal, no relatório e no painel (até 20 caracteres; não pode ser de um agente do núcleo) |
| `ponto` | sim | `leitura`, `cenarios`, `casos`, `execucao` ou `fim` |
| `comando` **ou** `url` | sim (um dos dois) | Comando que lê JSON no stdin e escreve JSON no stdout, ou URL que recebe `POST` com JSON. Fora da máquina, `https://` |
| `papel` | não | Uma frase sobre o que ele faz |
| `quando` | não | Só para stories com uma destas labels, componentes ou palavras no título/descrição (basta uma; sem acento e sem caixa). Vazio = todas |
| `tempoLimiteS` | não | Padrão 120, até 3600. Passou, vira falha |
| `bloqueia` | não | `true`: se o agente der `falha`, o fluxo para na etapa dele (ex.: antes do Zephyr). Padrão `false`: o parecer só vai para o relatório |
| `tokenEnv` | não | O **nome** de uma variável do `.env` com o token, nunca o token. URL: vai como `Authorization: Bearer`. Comando: é a única variável do `.env` que ele recebe. Não pode ser uma credencial do projeto (`JIRA_TOKEN`, `JENKINS_TOKEN`, `GITHUB_TOKEN`, `IA_API_KEY`…) |
| `ligado` | não | `false` deixa o arquivo sem efeito |
| `cor` | não | Cor do personagem no painel (`#RRGGBB`) |
| `acaoNaFalha` | não | O que fazer quando ele bloquear o fluxo (aparece na terceira linha do erro) |

O comando roda com o ambiente mínimo do sistema (`PATH`, pastas, idioma, proxy) mais o `tokenEnv` dele: os tokens do Jira, Jenkins, GitHub e IA nunca chegam a um agente de fora ([ADR 0036](../adr/0036-ambiente-minimo-e-tetos.md)).

Arquivos de `registro/exemplos/` não entram. Arquivo inválido é ignorado com um aviso no terminal (o fluxo segue). Outra pasta: `REGISTRO_PASTA` no `.env`.

## Contrato

**Entrada** (stdin do comando ou corpo do POST):

```json
{
  "versao": 1,
  "agente": "Ares",
  "ponto": "cenarios",
  "dryRun": false,
  "pasta": "saida/PROJ-101",
  "story": { "key": "PROJ-101", "titulo": "...", "descricao": "...", "labels": [], "componentes": [] },
  "cenarios": [{ "id": "PROJ-101-CA01", "titulo": "...", "tipo": "positivo", "passos": ["Dado ...", "Quando ...", "Então ..."], "chave": null }]
}
```

Conforme o ponto, vêm também `casos` (cenário → chave no Zephyr), `execucoes` (job, número, resultado e testes de cada camada), `resultados` e `totais`. Título, descrição e erros saem com e-mails, tokens, números longos e URLs **mascarados**, como na IA.

**Saída** (a última linha com JSON do stdout, ou o corpo da resposta). Logs antes do JSON são aceitos:

```json
{ "status": "alerta", "resumo": "3 de 4 cenários de segurança faltando",
  "itens": [{ "nome": "bloqueio depois de várias tentativas", "status": "alerta", "detalhe": "nenhum cenário cobre" }] }
```

`status` é `ok`, `alerta` ou `falha`. Qualquer outra coisa (inclusive sem JSON, código de saída diferente de 0 ou tempo esgotado) vira `falha` com o motivo.

## Em outras linguagens

Python:

```python
import json, sys
entrada = json.load(sys.stdin)
negativos = [c for c in entrada.get("cenarios", []) if c["tipo"] == "negativo"]
print(json.dumps({"status": "ok" if negativos else "alerta", "resumo": f"{len(negativos)} cenário(s) negativo(s)"}))
```

```json
{ "nome": "Pitia", "ponto": "cenarios", "comando": "python registro/pitia.py" }
```

Um serviço (de outra equipe, outra máquina ou outra IA):

```json
{ "nome": "Hades", "ponto": "execucao", "url": "https://qa-tools.interno/hades/parecer", "tokenEnv": "HADES_TOKEN", "tempoLimiteS": 60 }
```

## No painel

O Jano tem mesa na **PORTARIA**. Quando um agente registrado entra, o Jano o chama pelo nome, o Hermes leva a demanda da mesa de quem acabou de trabalhar até a mesa dele (que aparece sozinha, com a `cor` do registro) e, no fim, leva o parecer ao Zeus. O feed mostra quem entrou e o parecer.

## Cuidados

- O comando roda na sua máquina com as permissões do seu usuário: registre só programas que você conhece.
- Contra Jira real, rode primeiro com `DRY_RUN=true`: o agente recebe `dryRun: true` e não deve gravar nada fora.
- A descrição da story vai mascarada; mesmo assim, confira a política da empresa antes de registrar uma URL de fora.
