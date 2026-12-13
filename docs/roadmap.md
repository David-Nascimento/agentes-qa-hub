# Roadmap

O que já existe está no [README](../README.md) e no [CHANGELOG](../CHANGELOG.md). Aqui fica o que vem depois da 1.0, em ordem de prioridade dentro de cada bloco. Nada entra sem decisão do dono do projeto; cada item grande vira um ADR antes do código.

Situação de cada parte: ✅ pronto e testado · 🧪 pronto no mock, falta validar no ambiente real · 📋 planejado · 💡 ideia.

## 1. Validação no ambiente real (próximo passo)

A 1.0 roda de ponta a ponta no mock e já foi validada com um Jenkins real (job `karate-api-tests`, 4/4). Falta o resto do ambiente de uma empresa. A ordem abaixo vai do que só lê ao que escreve.

| # | Passo | Como | Situação |
| --- | --- | --- | --- |
| 1 | Política de uso de IA com dados do Jira | Conversa com segurança da informação; a IA fica desligada por padrão | 📋 |
| 2 | Conexões | `npm run temis -- conexoes --ambiente <nome>` diz a causa de cada falha (token, certificado, proxy, SSO) | 🧪 |
| 3 | Ler uma story real | `DRY_RUN=true npm run zeus -- <STORY>` | 🧪 |
| 4 | Primeiro caso real no Zephyr | Um projeto e um ciclo de teste, com o `.feature` revisado e a aprovação da Têmis | 🧪 |
| 5 | Primeiro bug real | `MNEMOSINE_BUGS=propor` primeiro; `abrir` depois de conferir os rascunhos | 🧪 |
| 6 | Avisos no canal do time | `npm run eco -- testar teams` | 🧪 |
| 7 | Quadro do time | `QUADRO_VIGIAR=true` com `QUADRO_PRIMEIRA=registrar` na primeira volta | 🧪 |
| 8 | Escritório de pé com o Jenkins real | `npm run docker:up` num servidor ([guia do Docker](guias/docker.md)) ou `npm run escritorio -- --quadro` numa máquina que fica ligada | 🧪 |
| 8b | Esteira no Jenkins da empresa | Job Pipeline com o `infra/jenkins/Jenkinsfile`, credenciais e `APROVADORES` ([guia](guias/esteira-jenkins.md)) | 🧪 |
| 9 | Argos com os sistemas reais | `npm run argos -- uma`, depois em laço | 🧪 |
| 10 | Conta de serviço | Pedir `svc-agentes-qa` para não usar o token pessoal no dia a dia | 📋 |

## 2. Próximas funcionalidades

| Item | O que resolve | Tamanho | Situação |
| --- | --- | --- | --- |
| **Playwright via GitHub Actions** | Ligar o `playwright-ts-framework` ao hub como executor (`EXECUTOR=github`), com a chave do caso em cada teste | Pequeno | 📋 |
| **Retomada do build no GitHub Actions** | Hoje a retomada acompanha o build em curso só no Jenkins (ADR 0033); no GitHub, dispara outro workflow | Pequeno | 📋 |
| **Contrato `versao: 2` do Jano** | Agentes de fora propondo cenários e anotando resultados, não só dando parecer | Médio | 📋 |
| **Relatório do dia pelo Eco** | O resumo da Têmis (`npm run temis -- relatorio`) chegando no Teams no fim do dia | Pequeno | 💡 |
| **Aprovação pelo Teams** | Responder no cartão do Eco em vez de rodar `npm run temis -- aprovar` (exige um endereço que o Teams alcance) | Médio | 💡 |
| **Webhook do Jira no lugar do polling** | O Cairós reage na hora, sem olhar o quadro a cada minuto (exige o escritório num endereço alcançável) | Médio | 💡 |

## 3. Agentes novos

Cada um segue a regra do projeto: nome, arquivo, guia, ADR, `npm run <agente>`, skill e personagem no painel.

| Agente | Papel | Valor para QA |
| --- | --- | --- |
| **Crivo** | Quality gate antes do merge: revisa o código de teste, a cobertura e segredos | Alto |
| **Trace** | Lê logs (Loki, Jenkins) e aponta a causa provável da falha | Alto |
| **Probe** | Explora a API e sugere testes de contrato e negativos | Alto |
| **Pulse** | Roda e interpreta testes de performance (k6) | Médio |
| **Lume** | Relatórios e resumos de execução para a squad | Médio |

## 4. Escala (degrau 2)

O degrau 1 (ADR 0026) é um escritório por banco, numa máquina. O degrau 2 é para várias equipes usarem o mesmo hub.

- Projetos separados por equipe, cada um com o seu quadro, ciclo e jobs.
- Login com SSO e papéis (quem pede, quem aprova).
- Aprovação da Têmis na tela, com trilha de auditoria.
- Credenciais num cofre (Vault, Azure Key Vault, credenciais do Jenkins) em vez do `.env`.
- Banco em Postgres atrás da mesma camada `src/dados/` (as regras não mudam).
- Trava entre processos para a memória da Mnemósine (hoje a mescla vale dentro de um processo; ADR 0033).

## 5. Painel

- 💡 Modo 3D opcional (`?3d=1`), com os mesmos eventos e regras; o 2.5D continua o padrão e o do telão. Primeiro passo: amostra de uma sala só para aprovar o visual.
- 💡 Ritmo das cenas quando muitas stories rodam juntas: hoje, com três em paralelo, a fila de cenas chega a 100 e o painel acelera até 4x; uma opção é resumir as cenas de log quando a fila passa de um limite.

## 6. Qualidade do próprio projeto

- 📋 Resolver a cobrança do GitHub para o CI voltar a rodar a cada push (hoje os testes rodam localmente e no Jenkinsfile).
- ✅ Talos: regressões entre execuções, com linha de base, no fluxo e no painel ([ADR 0037](adr/0037-talos-regressoes.md)).
- ✅ Revisão de segurança da 1.1.0: processos filhos sem tokens, chave de story validada, tetos de ZIP e JUnit, CI com timeout, concurrency e actions pinadas ([ADR 0036](adr/0036-ambiente-minimo-e-tetos.md)).
- 📋 Depois do billing: dar re-run no CI e conferir a matriz Linux/Windows × Node 22/24, o Gitleaks e o job Docker (agora sem `|| true`).
- 💡 Cobertura de testes com `--experimental-test-coverage` (primeiro só relatório) e lint no `npm run check`.
- 💡 Teste de longa duração: o escritório de pé por horas contra o mock, medindo memória e tamanho dos arquivos.

## Limites conhecidos

- O Zephyr Scale suportado é o Server/Data Center (`/rest/atm/1.0`); o Cloud tem outra API.
- O Hermes procura caso existente pela TQL `name = "..."`. Se a instância não aceitar a busca, ele avisa e cria (sem parar o fluxo).
- O escritório é um por banco e o painel só escuta `127.0.0.1`: é uma ferramenta local ou de uma máquina do time, não um serviço exposto.
