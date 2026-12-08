# Política de segurança

## Versões com suporte

Só a versão mais recente da branch `main` recebe correções de segurança.

## Como reportar uma vulnerabilidade

**Não abra uma issue pública.** Use o reporte privado do GitHub: aba **Security** → **Report a vulnerability** neste repositório.

Inclua:
- o que foi encontrado e onde (arquivo, função, comando);
- como reproduzir;
- o impacto esperado (ex.: vazamento de token, escrita indevida no Jira).

Você recebe uma resposta em até 5 dias úteis.

## Se um segredo vazar

1. **Revogue** a credencial no sistema de origem (Jira, Jenkins, provedor de IA). Apagar o arquivo não basta: o histórico do Git guarda o valor.
2. Gere uma credencial nova e atualize o `.env` ou as credenciais do Jenkins.
3. Avise pelo canal acima.

As práticas de segurança do projeto estão em [`docs/seguranca.md`](docs/seguranca.md).
