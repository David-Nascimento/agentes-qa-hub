# Segurança e privacidade

## Segredos

- Tokens e chaves ficam **só no `infra/env/.env`** e nos perfis `infra/env/.env.<nome>`, que estão no `.gitignore`. Os exemplos (`.env.example` e `.env.completo.example`) trazem apenas valores fictícios.
- `npm run check` e o CI rodam uma varredura de segredos (`scripts/verificar-segredos.mjs`) em todos os arquivos versionados. O CI também roda o Gitleaks.
- Tokens nunca aparecem em log, erro ou relatório: o `core/` troca o valor por `***` antes de imprimir. Testes garantem isso.
- Na esteira (Jenkinsfile), os segredos vêm das **credenciais do Jenkins**, nunca de arquivo.
- **Processos filhos não herdam os tokens** ([ADR 0036](adr/0036-ambiente-minimo-e-tetos.md)). O comando de um agente do Jano recebe só o ambiente mínimo do sistema e o `tokenEnv` dele; o comando local do Hefesto, só o mínimo e o que estiver em `EXECUTOR_LOCAL_VARIAVEIS`. `JIRA_*`, `JENKINS_*`, `GITHUB_TOKEN`, `IA_API_KEY`, `SMTP_SENHA` e os webhooks nunca passam, nem declarados.
- **Entradas com teto:** a chave da story precisa ter o formato do Jira (vira pasta em `saida/`); o ZIP do artefato e o JUnit têm limite de quantidade e de tamanho, e estourar vira erro claro em vez de encher a memória.

## Transporte

- Fora de `localhost`, o token só trafega por **HTTPS**: a configuração recusa `http://` para Jira, Jenkins e IA.

## Escrita em sistemas reais

- `DRY_RUN=true` lê tudo e simula o resto: nenhum caso criado, nenhum build disparado, nenhum resultado gravado.
- `ATENA_BLOQUEAR_VAGOS=true` impede criar casos a partir de critérios vagos.
- Recomendado: PAT e API token com **permissão mínima**, num projeto e ciclo de testes.

## IA

- A IA vem **desligada** (`IA_PROVIDER` vazio). Sem ela, nada da story sai da máquina.
- Com `IA_PROVIDER=ollama` ou `lmstudio`, o modelo roda na sua máquina e a story também não sai dela. Os demais provedores são na nuvem ([guia de IA](guias/ia.md)).
- Ligada, a Atena envia ao provedor o título, um resumo da descrição e os critérios de aceite, depois de **mascarar** e-mails, tokens (Bearer, Basic, JWT), números longos (CPF, conta, telefone) e URLs. Um teste confirma que esses dados não chegam ao provedor.
- Mesmo mascarada, a story é informação da empresa. **Confira a política interna** antes de ligar a IA com o Jira corporativo.
- A resposta da IA é tratada como sugestão: validada, completada pelas regras quando falta cobertura e marcada para revisão no `.feature`.

## Antigravity (IA da IDE)

- No fluxo `story-revisada`, o modelo do Antigravity lê a story, a avaliação e o `.feature`. Ele também é IA na nuvem: os dados da story saem da máquina como com `IA_PROVIDER`. Confira a política da empresa antes de usar com o Jira corporativo.
- As skills e rules proíbem mostrar tokens ou o conteúdo do `.env` e exigem aprovação do QA antes de qualquer escrita real.

## Credenciais pessoais e conta de serviço

- Com o PAT ou o API token do seu usuário, tudo o que o agente fizer aparece como feito por você, com as suas permissões. Prefira tokens com validade.
- Para uso contínuo, peça uma **conta de serviço** com permissão mínima (ex.: `svc-agentes-qa`).
- Nunca desligue a verificação de certificado (`NODE_TLS_REJECT_UNAUTHORIZED=0`). Com CA interna, use `NODE_EXTRA_CA_CERTS` ([guia](guias/jira-zephyr.md#rede-corporativa)).

## Argos

Só leitura (só `GET`), sem IA. O `GITHUB_TOKEN` deve ser fine-grained, limitado aos repositórios vigiados, com *Actions: Read-only* e validade. Ele é mascarado como os outros tokens.

## Painel

Somente leitura: só `GET`, só `127.0.0.1`, verificação do `Host` e CSP sem script embutido. Lê os eventos do banco do escritório, aberto só para leitura (ou `saida/eventos.jsonl`), que já saem sem segredos.

## Avisos (Eco)

`TEAMS_WEBHOOK_URL`, `AVISOS_WEBHOOK_URL` e `SMTP_SENHA` são segredos: só no `.env`, mascarados em logs e eventos e procurados pela varredura (`npm run check`). Webhook só por HTTPS e e-mail só com TLS, fora do servidor local. O aviso nasce de eventos já mascarados.

## Banco do escritório

`saida/agentes.db` fica na sua máquina e fora do Git. Guarda a fila, os pontos de controle e os eventos, todos já mascarados (nenhum token). Não guarde cópias dele em lugar público: a fila e os eventos têm títulos de stories. Detalhes no [guia do painel](guias/painel.md).

## Docker

- A imagem roda com usuário sem privilégios (`node`), sem o `.env` e sem a pasta `saida/` (veja `infra/docker/Dockerfile.dockerignore`, que também deixa a pasta `infra/env/` fora do build).
- No container o painel escuta em `0.0.0.0` só para o Docker publicar a porta; o compose publica em `127.0.0.1`, e a checagem do Host e o somente leitura continuam. `PAINEL_HOST` aceita só endereços locais ou `0.0.0.0`.
- Na esteira, cada credencial só é pedida quando o parâmetro usa aquele sistema, e só dentro da etapa do fluxo. A aprovação da Têmis exige o clique de uma pessoa (limitável em `APROVADORES`); sem clique, o build é abortado.

## Como reportar uma vulnerabilidade

Veja [`SECURITY.md`](../SECURITY.md).
