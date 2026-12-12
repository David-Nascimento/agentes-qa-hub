# ADR 0034: Esteira no Jenkins e escritório em container

- Status: aceito
- Data: 2026-12-12

## Contexto

O `Jenkinsfile` e o `Dockerfile` ficaram para trás enquanto o projeto crescia:

- O Jenkinsfile rodava **uma** story, oferecia só dois provedores de IA (o projeto tem doze), não tinha `IA_MODELO`, `IA_URL`, `JIRA_AUTH`, tarefas, executor nem avisos, e pedia todas as credenciais mesmo quando não eram usadas.
- O build não sabia como a story tinha terminado. O Zeus sai com código diferente de zero tanto para "um teste reprovou" (a esteira funcionou) quanto para "o Jira está fora" (a esteira quebrou). Tudo virava FAILURE.
- A aprovação da Têmis só existia na linha de comando: na esteira, a story parava esperando alguém rodar `temis aprovar` numa máquina.
- A imagem servia para comandos avulsos, mas não para deixar o escritório de pé: o painel escutava só no loopback (o Docker não consegue publicar essa porta), `saida/` não era volume, sinais não chegavam ao Node e não havia compose nem verificação de saúde.

## Decisão

1. **Cada story anota como terminou** em `saida/<STORY>/situacao.json`: `ok`, `parcial`, `falhas`, `aguardando_aprovacao`, `bloqueada` ou `erro`, com totais, etapa e uma linha pronta. A regra é uma função pura do Zeus (`situacaoDoFluxo`); o CLI só grava e nunca deixa a gravação derrubar o fluxo.
2. **A esteira decide pela situação, não pelo código de saída.** `scripts/situacao-esteira.mjs` lê as situações e devolve `CHAVE=valor` (pior situação, stories esperando aprovação, resumo). Assim o Jenkinsfile não precisa de plugin nem de aprovação de script no sandbox. Falha de teste vira UNSTABLE; a esteira quebrada vira FAILURE.
3. **Aprovação da Têmis no Jenkins**, com o `input` do próprio Jenkins. Quem clica é registrado no `aprovacao-temis.json` pela variável `TEMIS_APROVADO_POR`. A esteira só leva o clique da pessoa até a Têmis: nunca aprova sozinha, e sem clique no prazo o build é abortado. `APROVADORES` limita quem pode aprovar.
4. **Conexões antes de tudo** (`temis conexoes`): a esteira para antes de qualquer escrita se um token, certificado ou proxy falhar. O teste do Jenkins só entra quando ele é o executor.
5. **Segredos só por credencial**, pedidos conforme o uso: Jira sempre; Jenkins com `EXECUTOR=jenkins`; IA só para provedor de nuvem; GitHub e Teams só quando ligados. Nenhum segredo vira parâmetro.
6. **Painel em container: `PAINEL_HOST`.** Padrão `127.0.0.1`; a imagem usa `0.0.0.0` e o compose publica só em `127.0.0.1:4848`. A checagem do Host continua, e qualquer valor fora de `127.0.0.1`, `localhost`, `::1`, `0.0.0.0` e `::` é recusado, para o painel nunca ir para a rede por engano.
7. **Imagem para uso contínuo**: `saida/` como volume, `HEALTHCHECK` no painel, aviso experimental do `node:sqlite` desligado, `init: true` no compose (sinais chegam ao Node; a Héstia fecha direito) e `restart: unless-stopped`. Um perfil `demo` sobe o escritório com o mock na mesma rede, sem tocar em nada real. O CI sobe essa demonstração e roda uma story de ponta a ponta.

## Consequências

- O status do build passa a dizer o que aconteceu: verde, amarelo (defeito achado ou cenário bloqueado) ou vermelho (a esteira não terminou).
- A aprovação fica auditável no Jenkins e no artefato, com o nome de quem aprovou.
- O escritório roda num servidor com `docker compose up -d` e sobrevive a reinícios e a novas versões da imagem.
- Com a IA ligada, a rodada depois da aprovação gera os cenários de novo e pode pedir outra aprovação. O guia recomenda o `.feature` revisado nesse caso.
- `situacao.json` é um contrato novo: mudar os nomes das situações exige mudar o script e o Jenkinsfile juntos (há teste para isso).
