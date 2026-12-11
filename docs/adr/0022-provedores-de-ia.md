# ADR 0022: provedores de IA mais usados, em três formatos

- Status: aceito
- Data: 2026-12-11

## Contexto

O cliente de IA só falava com Gemini e Claude, com modelos fixos. Quem usa OpenAI, Azure OpenAI, DeepSeek, Mistral, Groq, xAI, OpenRouter ou um modelo local (Ollama, LM Studio) não tinha como ligar a IA da Atena. Os modelos mudam rápido: em 2026 o Gemini 3.6+ deixou de aceitar `temperature`, e a OpenAI desligou gpt-5 e o3 em 11/12/2026.

## Decisão

- Um catálogo `PROVEDORES` em `src/integracoes/ia.js` descreve cada provedor: formato, URL e modelo padrão, cabeçalho da chave, nome do limite de saída, se aceita `temperature` e resposta JSON.
- Só três formatos de pedido: **Anthropic Messages**, **Gemini generateContent** e **OpenAI Chat Completions**. O terceiro cobre OpenAI, Azure (rota `/openai/v1`), DeepSeek, Mistral, Groq, xAI, OpenRouter, Ollama, LM Studio e o modo `compativel`. Sem SDK, sem dependência.
- Provedores locais (`ollama`, `lmstudio`) e qualquer `IA_URL` da própria máquina dispensam chave.
- Provedores sem modelo padrão (Azure, Groq, xAI, locais, compatível) exigem `IA_MODELO`; Azure e compatível exigem `IA_URL`. A Têmis aponta o que falta (`faltasDaIA`).
- `npm run temis -- conexoes` testa a IA só listando modelos (`listarModelos`): sem gerar texto nem enviar dados.
- `mascararDados` continua obrigatório para tudo o que sai para a IA.

## Consequências

- Trocar de provedor é mudar duas ou três linhas do `.env`.
- Um provedor novo compatível com OpenAI é uma linha no catálogo (ou `IA_PROVIDER=compativel` sem mudar código).
- Os modelos padrão envelhecem: revisar o catálogo quando um provedor anunciar desligamento.
