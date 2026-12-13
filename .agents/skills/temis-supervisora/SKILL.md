---
name: temis-supervisora
description: Explica por que um fluxo parou antes de gravar no Zephyr, o que falta para aprovar, quais etapas estouraram o prazo e o que fazer com um erro escalado, a partir da Têmis (supervisora). Use quando o usuário perguntar "por que a PROJ-101 parou?", "o que falta aprovar?", "como foi o dia?" ou "o que faço com esse erro?".
---

# Têmis: supervisora dos agentes

A Têmis não faz o trabalho dos outros agentes: ela confere prazos, decide quando é seguro tentar de novo, revisa os cenários antes de o Hermes gravar no Zephyr e escala o erro que precisa de uma pessoa.

## Passo a passo

1. **Fluxo parado antes do Zephyr:** leia `saida/<STORY>/revisao-temis.md`.
   - Seção "O que impede a gravação": explique cada item em português simples e sugira a correção (ajustar a story, revisar o `.feature`, juntar cenários duplicados).
   - Se só falta aprovação, mostre os cenários de `saida/<STORY>/<STORY>.feature` para o usuário conferir. **Quem aprova é a pessoa**, rodando:
     ```powershell
     npm run temis -- aprovar <STORY>
     ```
     Depois, `npm run zeus -- <STORY>` (ou com `--feature`).
2. **Erro escalado:** leia `saida/temis/incidentes.md` (ou `npm run temis -- incidentes`). Cada linha tem etapa, agente, categoria (`acesso`, `configuracao`, `dados`, `instabilidade`, `fluxo`) e o que fazer.
3. **Não conecta / erro de acesso / outro ambiente:** rode `npm run temis -- conexoes` (com `--ambiente <nome>` se o usuário usa um `infra/env/.env.<nome>`) e explique cada ✗ com o "→" que ele mostra (a linha da IA só lista modelos; ✗ nela é chave, endereço ou `IA_MODELO` errado): token, permissão, certificado (`NODE_EXTRA_CA_CERTS`), proxy, endereço ou página de login (SSO). Guia: `docs/guias/ambientes.md`.
4. **Como foi o dia:** rode `npm run temis -- relatorio` e resuma stories, gargalo, novas tentativas, prazos estourados e escaladas.

## Regras

- Nunca rode `npm run temis -- aprovar` sem o usuário pedir: a aprovação é humana por definição.
- Não edite `revisao-temis.json` nem `aprovacao-temis.json` para destravar um fluxo.
- Não leia nem mostre o `infra/env/.env` nem os `infra/env/.env.<ambiente>`. Erro de `acesso` se resolve renovando o token no `.env`, pelo próprio usuário.
- Para mudar prazos e regras, indique as variáveis `TEMIS_*` (docs/configuracao.md), sem editá-las você mesmo.

## Incidente aberto até a resolução

Para saber o que está aberto, rode `npm run temis -- incidentes` (só lê). No painel, a sala de incidente fica em uso até o problema ser resolvido (quem decide é a Têmis, no back): outra story passar da etapa que falhou (erro de ambiente), a própria story passar (erro de dados), o Argos ver o job voltar a passar, ou o usuário rodar `npm run temis -- resolver <STORY> <nota>`. Esse comando é do usuário: só sugira, nunca rode por conta própria para "limpar" o painel, porque ele declara que o problema foi resolvido.
