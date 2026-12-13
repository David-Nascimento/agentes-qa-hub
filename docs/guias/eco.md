# Eco: avisos fora do terminal

O **Eco** repete no Teams, num webhook ou por e-mail o que precisa de você: a Têmis escalou um erro, uma story espera a sua aprovação, a Mnemósine abriu um bug, um incidente foi resolvido. Cada aviso diz o que fazer. Ele não decide nem aprova nada. Decisão: [ADR 0031](../adr/0031-eco-avisos.md).

## Configurar (no `.env`)

```dotenv
AVISOS_CANAIS=teams,email
# Teams: crie um fluxo "Postar em um chat ou canal quando uma solicitação de webhook for recebida" (Workflows)
TEAMS_WEBHOOK_URL=
# webhook genérico (Slack, Google Chat…): recebe {"text": "...", "aviso": {...}}
AVISOS_WEBHOOK_URL=
# e-mail (TLS: porta 465 direta ou 587 com STARTTLS)
SMTP_HOST=
SMTP_PORTA=587
SMTP_USUARIO=
SMTP_SENHA=
AVISOS_EMAIL_DE=Agentes de QA <agentes-qa@suaempresa.com>
AVISOS_EMAIL_PARA=voce@suaempresa.com
```

As URLs dos webhooks e a senha são segredos: só no `.env`. O endereço do webhook já dá acesso ao canal; não cole em chat nem em issue.

```bash
npm run eco                  # canais ligados (endereços mascarados) e o que o Eco avisa
npm run eco -- testar        # envia um aviso de teste por todos os canais (mesmo com DRY_RUN)
npm run eco -- testar teams  # só um canal
```

## O que vira aviso

| `AVISOS_EVENTOS` | Quando | O que fazer, no aviso |
| --- | --- | --- |
| `escalada` | A Têmis escalou um erro | A orientação da Têmis |
| `aprovacao` | A story espera aprovação antes de gravar no Zephyr | `npm run temis -- aprovar <STORY>` |
| `bug` | A Mnemósine abriu um bug ([ADR 0030](../adr/0030-bug-de-falha-nova.md)) | — |
| `resolvido` | A Têmis fechou um incidente | — |
| `falha` | A story terminou com falha (não vem por padrão) | `saida/<STORY>/resumo.md` |
| `pedido` | Um pedido da fila do escritório parou (não vem por padrão) | `npm run pedir -- retomar <ID>` |

Padrão: `escalada,aprovacao,bug,resolvido`. O mesmo aviso da mesma story não repete dentro de `AVISOS_SILENCIO_MIN` minutos (padrão 30).

| Variável | Padrão | O que é |
| --- | --- | --- |
| `AVISOS_CANAIS` | vazio (desligado) | `teams`, `webhook`, `email` |
| `AVISOS_EVENTOS` | `escalada,aprovacao,bug,resolvido` | O que vira aviso. Fora do padrão: `falha`, `pedido` e `regressao` (o Talos achou regressão; [guia](talos.md)) |
| `AVISOS_SILENCIO_MIN` | `30` | Minutos sem repetir o mesmo aviso |
| `AVISOS_EM_DRY_RUN` | `false` | Com `DRY_RUN=true`, o Eco só simula; `true` envia mesmo assim |

## Onde aparece

No painel, o Eco tem a mesa **AVISOS** com um megafone, no andar de cima (é o 11º agente). Cada aviso aparece na atividade: "Avisei (teams, email): PROJ-106 espera a sua aprovação". Se um canal falhar, a linha fica vermelha e o motivo vai para o log, sem parar o fluxo.

## Limites

- E-mail: SMTP com usuário e senha (AUTH LOGIN). Se o seu servidor só aceitar OAuth (alguns Microsoft 365), use o canal `teams`.
- Sem TLS, só para servidor local. Webhook só por HTTPS (fora do `localhost`).
