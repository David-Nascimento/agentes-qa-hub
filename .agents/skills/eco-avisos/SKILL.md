---
name: eco-avisos
description: Configura e testa os avisos do Eco (Teams, webhook, e-mail) para escaladas, aprovações e bugs. Use quando o usuário pedir "me avisa no Teams", "quero e-mail quando travar" ou "o aviso não chegou".
---

# Eco: avisos fora do terminal

Guia: `docs/guias/eco.md`. O Eco só repete o que precisa da pessoa; não decide nem aprova.

## Configurar

- Os endereços (`TEAMS_WEBHOOK_URL`, `AVISOS_WEBHOOK_URL`) e a `SMTP_SENHA` são segredos: peça ao usuário para pôr no `.env` ele mesmo. Nunca escreva, leia em voz alta ou cole esses valores.
- Ligue com `AVISOS_CANAIS` (`teams`, `webhook`, `email`) e escolha o que avisa com `AVISOS_EVENTOS` (padrão `escalada,aprovacao,bug,resolvido`).

## Conferir

- `npm run eco`: canais ligados (endereço mascarado) e o que falta configurar.
- `npm run eco -- testar [canal]`: envia um aviso de teste. Só rode quando o usuário pedir, porque chega de verdade no canal.
- Aviso que não chegou: veja o motivo no log (`[Eco] não consegui avisar pelo …`). Com `DRY_RUN=true` o Eco só simula, a não ser com `AVISOS_EM_DRY_RUN=true`.
