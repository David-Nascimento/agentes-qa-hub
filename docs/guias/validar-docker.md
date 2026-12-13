# Passo a passo: validar o Docker

Roteiro para conferir, na sua máquina, tudo o que a imagem e o compose prometem ([guia do Docker](docker.md), [ADR 0034](../adr/0034-esteira-jenkins-e-container.md)). Cada passo tem o comando, o que deve aparecer e o que fazer se não aparecer. Os passos 1 a 8 usam só o mock: nada real é tocado.

Os comandos são do **PowerShell**, na pasta do projeto (ex.: `E:\Projetos\qa\agentes`). No Linux/macOS, troque `curl.exe` por `curl` e `NUL` por `/dev/null`.

| # | O que confere | Tempo |
| --- | --- | --- |
| 0 | Docker pronto e portas livres | 1 min |
| 1 | A imagem é construída | 1–3 min |
| 2 | Sem root, sem `.env` dentro | 1 min |
| 3 | Compose válido | 1 min |
| 4 | Escritório de demonstração sobe saudável | 1–2 min |
| 5 | Painel: abre, só para localhost, só leitura | 2 min |
| 6 | Uma story de ponta a ponta + situação da esteira | 2 min |
| 7 | Fila do escritório | 2 min |
| 8 | Fecha direito e a memória sobrevive | 2 min |
| 9 | (Opcional) escritório com o seu `.env`, em `DRY_RUN` | 5 min |
| 10 | Limpeza | 1 min |

## 0. Docker pronto

Os arquivos do Docker ficam em `infra/docker/` (ADR 0038). Rode tudo **da pasta do projeto** e, uma vez por terminal, diga ao compose onde está o arquivo; assim os comandos abaixo ficam curtos:

```powershell
cd E:\Projetos\qa\agentes
$env:COMPOSE_FILE = "infra/docker/docker-compose.yml"
docker version
docker compose version
Get-NetTCPConnection -LocalPort 4848,4849 -State Listen -ErrorAction SilentlyContinue
```

**Esperado:** as duas versões aparecem (Client e Server); a última linha não mostra nada.

**Se não:** abra o Docker Desktop e espere "Engine running". Porta ocupada: feche o `npm run painel`/`npm run escritorio` que estiver aberto.

## 1. Construir a imagem

```powershell
docker build -f infra/docker/Dockerfile -t agentes-qa-hub .
```

**Esperado:** termina com `naming to docker.io/library/agentes-qa-hub` sem `ERROR`.

**Se não:** erro ao baixar `node:22-alpine` é rede ou proxy da máquina (teste `docker pull node:22-alpine`). Qualquer outro erro: copie as últimas 20 linhas.

## 2. Segurança da imagem

```powershell
docker run --rm agentes-qa-hub --help
docker run --rm --entrypoint whoami agentes-qa-hub
docker run --rm --entrypoint sh agentes-qa-hub -c "test ! -f /app/.env && echo sem-env"
docker run --rm --entrypoint sh agentes-qa-hub -c "ls /app"
```

**Esperado:**
1. A ajuda dos comandos (`npm run zeus -- <STORY> ...`), sem aviso `ExperimentalWarning`.
2. `node`.
3. `sem-env`.
4. Só `mock  package.json  registro  saida  scripts  src` (nada de `test`, `docs`, `.git`).

**Se não:** `root` no passo 2 ou `.env` dentro da imagem é bloqueante: não use a imagem e me mande a saída.

## 3. Compose válido

O compose lê o seu `infra/env/.env` (o serviço `escritorio`). Se ainda não tem um, crie a partir do exemplo; **se já tem, não sobrescreva**.

```powershell
if (-not (Test-Path infra/env/.env)) { Copy-Item infra/env/.env.example infra/env/.env }
docker compose config -q; if ($?) { "compose ok" }
```

**Esperado:** `compose ok`.

## 4. Escritório de demonstração

```powershell
docker compose --profile demo up -d --build demo mock
Start-Sleep 45
docker compose --profile demo ps
```

**Esperado:** `demo` com `Up ... (healthy)` e `mock` com `Up`. Se ainda aparecer `(health: starting)`, espere mais 30 s e rode o `ps` de novo.

```powershell
docker compose --profile demo logs demo
```

**Esperado:** `Héstia: painel em http://localhost:4848` (a porta de dentro do container; de fora, a demonstração fica na 4849) e `Héstia: peça stories em outro terminal...`.

**Se não:** `(unhealthy)` → mande o `logs demo`. `mock` reiniciando → mande `docker compose --profile demo logs mock`.

## 5. Painel

Abra **http://localhost:4849** no navegador: o coworking aparece (noite, salas, placar vazio).

```powershell
curl.exe -s -o NUL -w "%{http_code}`n" http://127.0.0.1:4849/
curl.exe -s -o NUL -w "%{http_code}`n" -H "Host: exemplo.com" http://127.0.0.1:4849/
curl.exe -s -o NUL -w "%{http_code}`n" -X POST http://127.0.0.1:4849/
```

**Esperado:** `200`, `403` (outro site não lê o painel) e `405` (somente leitura).

Na rede: de outro computador ou do celular, `http://<ip-da-sua-máquina>:4849` **não** deve abrir (a porta só existe em `127.0.0.1`).

## 6. Story de ponta a ponta

Deixe o painel aberto no navegador e rode:

```powershell
docker compose --profile demo exec demo node src/cli/index.js zeus PROJ-101
docker compose --profile demo exec demo node scripts/situacao-esteira.mjs PROJ-101
docker compose --profile demo exec demo cat saida/PROJ-101/situacao.json
```

**Esperado:**
1. As 5 etapas e, no fim, `✗ PROJ-101: 3 ok · 1 falha` (a falha é proposital no mock). No painel, o Hermes leva a story pelo fluxo.
2. `PIOR=falhas`, `AGUARDANDO=` vazio e o `RESUMO`. É isso que deixa o build do Jenkins amarelo.
3. O JSON com `"situacao": "falhas"` e os totais.

## 7. Fila do escritório

```powershell
docker compose --profile demo exec demo node src/cli/index.js pedir PROJ-102 PROJ-103
Start-Sleep 30
docker compose --profile demo exec demo node src/cli/index.js hestia
```

**Esperado:** os dois pedidos entram na fila, o escritório pega sozinho (o painel mostra os dois fluxos) e o `hestia` mostra `escritório aberto`, a contagem da fila e os dois pedidos concluídos. Se algum ainda aparecer em andamento, espere mais 30 s.

## 8. Fecha direito e a memória sobrevive

```powershell
docker compose --profile demo stop demo mock
docker compose --profile demo logs --tail 5 demo
docker compose --profile demo up -d demo mock
Start-Sleep 10
docker compose --profile demo exec demo ls saida/PROJ-101
```

**Esperado:**
1. O `stop` termina em poucos segundos (não espera os 10 s do Docker para matar o processo).
2. O log mostra `Héstia: fechando o escritório (SIGTERM)`, sem erro.
3. Depois de subir de novo, a pasta `saida/PROJ-101` continua lá (volume `saida-demo`) e o escritório abre sem esperar a trava.

## 9. (Opcional) Escritório com o seu `.env`

Só depois dos passos 1 a 8. Use **`DRY_RUN=true`** no `infra/env/.env` antes.

- Jira/Jenkins na própria máquina: no `infra/env/.env`, troque `localhost` por `host.docker.internal` (ex.: `JENKINS_URL=http://host.docker.internal:8080`). Dentro do container, `localhost` é o próprio container.
- Jira da empresa com certificado interno: monte a CA e aponte `NODE_EXTRA_CA_CERTS` (guia de ambientes).

```powershell
docker compose run --rm escritorio temis conexoes
docker compose up -d escritorio
docker compose run --rm escritorio pedir <STORY> --tarefas cenarios
docker compose logs -f escritorio
```

**Esperado:** `conexoes` com ✓ em cada sistema; o pedido gera os cenários e aparece em http://localhost:4848.

## 10. Limpeza

```powershell
docker compose --profile demo down -v     # demonstração (apaga a memória da demo)
docker compose down                       # escritório real (mantém a memória no volume "saida")
```

## Resultado

Marque cada passo. Algo diferente do esperado: copie o comando e a saída e me mande; o ajuste entra no projeto com teste.

- [ ] 0 · [ ] 1 · [ ] 2 · [ ] 3 · [ ] 4 · [ ] 5 · [ ] 6 · [ ] 7 · [ ] 8 · [ ] 9 · [ ] 10
