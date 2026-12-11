# ADR 0031: Eco, avisos fora do terminal

- Status: aceito
- Data: 2026-12-11

## Contexto

Quando a Têmis escala um erro ou uma story espera aprovação, só quem olha o terminal ou o painel fica sabendo. Com o escritório rodando o dia todo, isso precisa chegar à pessoa.

## Decisão

- Novo agente **Eco** (`src/agentes/eco.js`): repete fora do terminal o que precisa da pessoa. Não decide nada e não aprova nada.
- **Como recebe:** destino do barramento de eventos, registrado pelo CLI (como a Têmis dos incidentes). Envia em segundo plano; falha de canal vira log e evento `aviso` com o canal que falhou, nunca derruba o fluxo.
- **O que avisa** (`AVISOS_EVENTOS`, padrão `escalada,aprovacao,bug,resolvido`; também `falha` e `pedido`): escalada da Têmis, story esperando aprovação, bug aberto pela Mnemósine, incidente resolvido pela Têmis, story com falha e pedido da fila que parou. Cada aviso diz o que fazer (o comando).
- **Canais** (`AVISOS_CANAIS`): `teams` (cartão adaptável num webhook de fluxo do Teams), `webhook` (JSON com `text`, serve para Slack, Google Chat e afins) e `email` (SMTP sem dependência: TLS direto na 465 ou STARTTLS na 587; sem TLS só para servidor local).
- **Silêncio:** o mesmo aviso da mesma story não repete dentro de `AVISOS_SILENCIO_MIN` (padrão 30).
- **DRY_RUN** só simula; `AVISOS_EM_DRY_RUN=true` envia mesmo assim. `npm run eco -- testar [canal]` envia um teste sempre (é um pedido da pessoa).
- **Segredos:** a URL do webhook e a senha do SMTP ficam só no `.env`, entram na máscara de segredos e na varredura de segredos; `npm run eco` mostra só o domínio. O aviso nasce de eventos já mascarados.
- **No painel:** mesa "AVISOS" com o megafone. É o 11º agente: fica no andar de cima (ADR 0020), e o Hermes sobe de elevador quando precisa.

## Consequências

- Nada de biblioteca de e-mail: o SMTP mínimo cobre envio com usuário e senha (AUTH LOGIN). Servidores que só aceitam OAuth (alguns Microsoft 365) ficam de fora: use o canal `teams` ou um webhook.
- Avisar é por processo: dois processos com o mesmo evento (raro) podem avisar duas vezes; o silêncio é por processo.
