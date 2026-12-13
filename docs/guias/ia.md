# IA: provedores e configuração

A IA é **opcional** e fica desligada por padrão (`IA_PROVIDER` vazio). Sem ela, a Atena gera os cenários por regras e nada sai da sua máquina. Com ela, a Atena pede os cenários a um modelo, com e-mails, tokens, números longos e URLs **mascarados** (`mascararDados`), valida a resposta e volta para as regras em qualquer falha.

Decisão: [ADR 0022](../adr/0022-provedores-de-ia.md).

## Provedores aceitos

| `IA_PROVIDER` | Provedor | Formato | Modelo padrão | Chave | `IA_URL` padrão |
| --- | --- | --- | --- | --- | --- |
| `anthropic` (ou `claude`) | Claude | Messages | `claude-sonnet-5-5` | `x-api-key` | `https://api.anthropic.com` |
| `gemini` (ou `google`) | Gemini | generateContent | `gemini-3.7-flash` | `x-goog-api-key` | `https://generativelanguage.googleapis.com` |
| `openai` | OpenAI | Chat Completions | `gpt-6.2-sol` | Bearer | `https://api.openai.com/v1` |
| `azure` | Azure OpenAI | Chat Completions | **nome da implantação** | `api-key` | **obrigatória**: `https://<recurso>.openai.azure.com/openai/v1` |
| `deepseek` | DeepSeek | Chat Completions | `deepseek-flash` | Bearer | `https://api.deepseek.com` |
| `mistral` | Mistral | Chat Completions | `mistral-large-latest` | Bearer | `https://api.mistral.ai/v1` |
| `groq` | Groq | Chat Completions | **obrigatório** | Bearer | `https://api.groq.com/openai/v1` |
| `xai` (ou `grok`) | xAI | Chat Completions | **obrigatório** | Bearer | `https://api.x.ai/v1` |
| `openrouter` | OpenRouter (centenas de modelos) | Chat Completions | `openrouter/auto` | Bearer | `https://openrouter.ai/api/v1` |
| `ollama` | Ollama, na sua máquina | Chat Completions | **obrigatório** (`ollama list`) | **nenhuma** | `http://localhost:11434/v1` |
| `lmstudio` | LM Studio, na sua máquina | Chat Completions | **obrigatório** | **nenhuma** | `http://localhost:1234/v1` |
| `compativel` | Qualquer serviço compatível com OpenAI (vLLM, LiteLLM, gateway interno) | Chat Completions | **obrigatório** | Bearer | **obrigatória** |

Diferenças que o cliente já trata:

- OpenAI, Azure e Gemini 3.6+ recusam ou ignoram `temperature`; o pedido sai sem ela. Nos outros vai `temperature: 0.2`.
- OpenAI e Azure usam `max_completion_tokens`; os demais, `max_tokens`.
- Onde existe, o pedido sai com resposta em JSON (`response_format` ou `responseMimeType`). Sem isso, o `extrairJSON` acha o JSON no texto ou num bloco `` ```json ``.
- O raciocínio que alguns modelos devolvem junto (Gemini `thought`, Claude `thinking`) é descartado.

## Exemplos de `.env`

```dotenv
# Claude
IA_PROVIDER=anthropic
IA_API_KEY=<sua chave>

# OpenAI
IA_PROVIDER=openai
IA_API_KEY=<sua chave>

# Azure OpenAI (o modelo é o nome da sua implantação)
IA_PROVIDER=azure
IA_URL=https://<recurso>.openai.azure.com/openai/v1
IA_MODELO=<implantação>
IA_API_KEY=<sua chave>

# Modelo local, nada sai da máquina
IA_PROVIDER=ollama
IA_MODELO=llama3.3
```

Perfis por ambiente (`infra/env/.env.<nome>`, [guia](ambientes.md)) também valem para a IA: dá para usar Ollama num ambiente e Claude em outro.

## Testar a conexão

```bash
npm run temis -- conexoes
```

Para a IA, a Têmis só **lista os modelos** que a chave enxerga: não gera texto, não gasta tokens e não envia nada da story. Ela avisa se a chave foi recusada, se o endereço não responde e se o `IA_MODELO` não aparece na lista da conta.

## Cuidados

- A chave fica só no `.env` (fora do Git). Nunca no código, em log ou no chat.
- Com IA na nuvem, o título e os critérios da story (mascarados) vão para o provedor. **Confira a política da empresa antes de usar com o Jira real.** Ollama e LM Studio rodam na sua máquina.
- Fora da própria máquina, `IA_URL` precisa ser `https://`.
