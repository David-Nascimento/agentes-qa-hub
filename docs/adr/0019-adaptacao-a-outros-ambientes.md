# ADR 0019: adaptação a outros ambientes

- **Status:** Aceito
- **Data:** 2026-12-10
- **Relacionados:** [ADR 0013](0013-erro-em-tres-linhas-e-argos-explica.md), [ADR 0018](0018-iris-escolhe-as-camadas.md)

## Contexto

Na primeira rodada no ambiente da empresa apareceram quatro problemas que não existiam na máquina local:

1. O Jenkins tem uma pasta de projetos com um componente de automação por pasta (`auten`, `gacc-gcli`), alguns multibranch. A leitura de jobs descia só três níveis, e o `JENKINS_JOB` fixo obrigava a trocar o `.env` a cada story.
2. Resultados casavam com o caso errado ou com nenhum: os nomes dos testes vêm em formatos diferentes do `.feature`.
3. Erros de conexão com orientação errada: certificado de CA interna aparecia como "sem conexão" e mandava conferir VPN; página de login do SSO quebrava a leitura do JSON.
4. Trocar entre a máquina local e a empresa exigia reescrever o `.env`.

## Decisão

1. **Perfis de ambiente.** `.env.<nome>` por cima do `.env`, escolhido com `--ambiente <nome>` ou `AMBIENTE`. A leitura do arquivo é pura (`lerArquivoEnv`); a CLI aplica antes de carregar a configuração e mostra só quantas variáveis trocou.
2. **Jenkins em qualquer profundidade.** `listarJobs` pede a árvore até 8 níveis; é pasta tudo que tem `jobs` (Folder, Organização, Multibranch).
3. **Job pelo componente da story** (Íris, função pura `resolverJobs`). `JENKINS_JOB` aceita um modelo com `{componente}` ou `auto`, que procura uma pasta com o nome do componente. Multibranch usa `JENKINS_BRANCH`; exceções em `JENKINS_JOBS_COMPONENTES`. Story com vários componentes roda vários jobs, reaproveitando a execução por camadas (cobertura e triagem por componente). Sem componente ou sem job, o fluxo para antes de disparar.
4. **Casamento tolerante e visível.** Chave do caso em qualquer caixa e com `_`, sem casar `T1` com `T10`; nomes limpos das formas do Karate, Playwright, Cypress, pytest e outlines. O `resumo.md` lista os testes do relatório que não casaram.
5. **Rede com a causa certa.** `tipoDeFalhaDeRede` separa certificado, endereço, recusa, tempo e proxy; HTML no lugar de JSON vira erro de acesso que fala do SSO. `npm run temis -- conexoes` faz um GET em cada sistema (Jira, Zephyr, Jenkins, lista de jobs, GitHub) e mostra a causa e o que fazer, sem tokens.

## Consequências

- Mudar de ambiente é trocar `--ambiente`; o `.env` local não muda.
- Um Jenkins organizado por componente funciona sem lista fixa de jobs.
- `JENKINS_JOB` fixo continua funcionando como antes.
- `NODE_EXTRA_CA_CERTS` e o proxy seguem no terminal, porque o Node os lê ao iniciar; o diagnóstico aponta o que pôr.

> Atualização (ADR 0038): os arquivos citados aqui mudaram para `infra/` (`infra/env/`, `infra/docker/`, `infra/jenkins/`). A decisão continua a mesma.
