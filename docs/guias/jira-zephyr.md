# Guia do Jira e do Zephyr Scale (Server/Data Center)

## Conectar com segurança

1. Gere um **PAT** (Personal Access Token) no Jira: avatar → **Perfil** → **Tokens de acesso pessoal**. Se puder, defina uma **validade** (90 dias, por exemplo).
2. No `.env`:
   ```
   JIRA_URL=https://<jira-da-empresa>
   JIRA_AUTH=bearer
   JIRA_TOKEN=<PAT>
   JIRA_PROJECT=<projeto>
   ZEPHYR_CYCLE=<ciclo de teste>
   DRY_RUN=true
   ```
   Com usuário + token em vez de PAT: `JIRA_AUTH=basic` e `JIRA_USER`.
3. Valide **só lendo**:
   ```powershell
   npm run hermes -- story <STORY>
   npm run atena -- avaliar <STORY>
   ```
4. Se os critérios não estão na descrição: `npm run hermes -- campos <STORY>` e `JIRA_CAMPO_CRITERIOS`.
5. Primeira escrita: crie **um** caso num **projeto e ciclo de testes**, nunca no ciclo de uma release em andamento.
6. Só então `DRY_RUN=false` no fluxo completo, de preferência com o `.feature` revisado ([guia da Atena](atena.md#3-revisão-o-feature-revisado-é-a-fonte-da-verdade)).

## O token age em seu nome

Tudo o que o agente fizer aparece no histórico como feito por você, com todas as suas permissões. Para uso contínuo, peça à empresa uma **conta de serviço** (ex.: `svc-agentes-qa`) com permissão mínima: o histórico passa a mostrar o agente, e o acesso pode ser revogado sem afetar ninguém.

## Endpoints usados

Ficam em `src/integracoes/jira-zephyr.js`:

| Uso | Endpoint |
| --- | --- |
| Ler a story | `GET /rest/api/2/issue/{key}?fields=…` |
| Listar campos | `GET /rest/api/2/issue/{key}?expand=names` |
| Criar caso | `POST {ZEPHYR_API_PATH}/testcase` |
| Gravar resultado | `POST {ZEPHYR_API_PATH}/testrun/{ciclo}/testcase/{caso}/testresult` |
| Ligar o ciclo à story | `GET` e `PUT {ZEPHYR_API_PATH}/testrun/{ciclo}` (o `PUT` leva `projectKey`, `name` e `issueKey`) |

`ZEPHYR_API_PATH` é `/rest/atm/1.0` por padrão. Confirme na documentação da versão do Zephyr Scale da empresa.

## Pontos de atenção na primeira escrita

- **Rodar de novo não duplica casos.** Antes de criar cada caso, o Hermes procura no Zephyr (`testcase/search`, TQL `projectKey = "…" AND name = "…"`) um caso com o mesmo nome e o rótulo do cenário ou a story ligada, e reaproveita. Vale quando a story volta para "Em teste" ou roda sem o `.feature` revisado. Se a busca falhar na sua instância, ele avisa e cria; `HERMES_CONFERIR=false` desliga a busca.

- O Zephyr da empresa pode exigir **campos obrigatórios próprios** (pasta, plataforma, "automatizado"). Declare em `ZEPHYR_CUSTOM_FIELDS` (ex.: `Automatizado=true;Plataforma=Web`). Se a criação do caso falhar com HTTP 400, a mensagem diz qual campo falta: o caso é montado pelo Autólico, em `src/agentes/hermes/autolico.js`.
- **BDD só em inglês:** se o Zephyr responder HTTP 400 "Invalid BDD Script", o Autólico repete uma vez com Given/When/Then/And/But; o texto dos passos continua em português.
- **Ciclo criado pelo job:** com `ZEPHYR_CYCLE=auto`, o job imprime `[TEST_CYCLE] [CHAVE]` no console e o Hermes grava nesse ciclo. Com todos os builds SUCCESS, o Eudoro liga o ciclo à story (`ZEPHYR_VINCULAR_CICLO=false` desliga).
- Os testes que já existem no projeto de automação **não têm a chave do caso no nome**. Para o resultado voltar ao caso certo, o nome precisa ser igual ou conter `PROJ-T…`.

## Rede corporativa

| Erro | Causa | Solução (no PowerShell, antes de rodar) |
| --- | --- | --- |
| `unable to verify the first certificate` / `self-signed certificate` | Jira ou Jenkins com certificado de uma CA interna | `$env:NODE_EXTRA_CA_CERTS="C:\caminho\ca-da-empresa.pem"` |
| Timeout ou `ECONNREFUSED` com a VPN ligada | Proxy corporativo | `$env:NODE_USE_ENV_PROXY="1"` e `$env:HTTPS_PROXY="http://proxy:porta"` (Node 24) |

Essas variáveis são lidas quando o Node inicia, por isso vão no terminal (ou nas variáveis de ambiente do Windows) e não no `.env`. Nunca use `NODE_TLS_REJECT_UNAUTHORIZED=0`: desliga a verificação do certificado e expõe o token.
