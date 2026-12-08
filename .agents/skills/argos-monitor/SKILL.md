---
name: argos-monitor
description: Mostra como estão as pipelines do Jenkins e do GitHub Actions e os cenários do Zephyr (falhas, lentidão, instabilidade) a partir do monitoramento contínuo do Argos. Use quando o usuário perguntar "como estão as pipelines?", "algum build quebrou?", "quais cenários estão lentos ou instáveis?".
---

# Argos: monitoramento contínuo (só leitura)

O Argos é um agente fixo: roda sozinho (`npm run argos`) e consulta Jenkins, GitHub Actions e Zephyr a cada `ARGOS_INTERVALO_MIN` minutos. Ele **só lê**: nunca dispara build, nunca grava no Jira.

## Passo a passo

1. Leia `saida/argos/resumo.md`. Ele tem as pipelines (último build, resultado, duração, média, % de sucesso), os cenários mais lentos e os alertas da última rodada.
2. Veja a data em "Última rodada". Se estiver velha (mais que 2 intervalos) ou o arquivo não existir, rode uma consulta agora:
   ```powershell
   npm run argos -- uma
   ```
3. Responda em português, direto ao ponto:
   - o que está quebrado agora (pipeline e build), com o link quando houver;
   - o que ficou mais lento que o normal (duração atual × média);
   - cenários instáveis (alternam entre passar e falhar): sugira investigar antes de culpar o código;
   - fontes sem resposta (token vencido, VPN, URL errada).
4. Para detalhes de uma falha do Jenkins, use a skill `hefesto-jenkins`. Para um cenário instável, sugira revisar o `.feature` com a skill `atena-cenarios`.

## Regras

- Não rode `npm run hefesto` nem `npm run zeus` para "conferir" uma pipeline: isso dispara builds. O Argos já tem a informação.
- Não leia nem mostre o `.env`. Se uma fonte falhar por autenticação, peça ao usuário para renovar o token no `.env`.
- `saida/argos/estado.json` é o histórico interno do Argos: não edite.
