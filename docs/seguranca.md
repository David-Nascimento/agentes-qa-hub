# Segurança e privacidade

## Segredos

- Tokens e chaves ficam **só no `.env`**, que está no `.gitignore`. O `.env.example` traz apenas valores fictícios.
- `npm run check` e o CI rodam uma varredura de segredos (`scripts/verificar-segredos.mjs`) em todos os arquivos versionados. O CI também roda o Gitleaks.
- Tokens nunca aparecem em log, erro ou relatório: o `core/` troca o valor por `***` antes de imprimir. Testes garantem isso.
- Na esteira (Jenkinsfile), os segredos vêm das **credenciais do Jenkins**, nunca de arquivo.

## Transporte

- Fora de `localhost`, o token só trafega por **HTTPS**: a configuração recusa `http://` para Jira, Jenkins e IA.

## Escrita em sistemas reais

- `DRY_RUN=true` lê tudo e simula o resto: nenhum caso criado, nenhum build disparado, nenhum resultado gravado.
- `ATENA_BLOQUEAR_VAGOS=true` impede criar casos a partir de critérios vagos.
- Recomendado: PAT e API token com **permissão mínima**, num projeto e ciclo de testes.

## IA

- A IA vem **desligada** (`IA_PROVIDER` vazio). Sem ela, nada da story sai da máquina.
- Ligada, a Atena envia ao provedor o título, um resumo da descrição e os critérios de aceite, depois de **mascarar** e-mails, tokens (Bearer, Basic, JWT), números longos (CPF, conta, telefone) e URLs. Um teste confirma que esses dados não chegam ao provedor.
- Mesmo mascarada, a story é informação da empresa. **Confira a política interna** antes de ligar a IA com o Jira corporativo.
- A resposta da IA é tratada como sugestão: validada, completada pelas regras quando falta cobertura e marcada para revisão no `.feature`.

## Docker

- A imagem roda com usuário sem privilégios (`node`), sem o `.env` e sem a pasta `saida/` (veja `.dockerignore`).

## Como reportar uma vulnerabilidade

Veja [`SECURITY.md`](../SECURITY.md).
