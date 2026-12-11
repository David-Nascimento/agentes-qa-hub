# ADR 0027: pastas por responsabilidade e painel separado em back e front

- Status: aceito
- Data: 2026-12-11

## Contexto

O painel era um único `index.html` com 2.500 linhas: estilo, regras dos eventos, desenho, cenas e conexão no mesmo arquivo, com script embutido (a política de segurança precisava de `unsafe-inline`). Os testes extraíam o script do HTML. Com o banco, faltava também um lugar para a camada de dados.

## Decisão

- `src/dados/` para o banco (abaixo dos agentes, ao lado de `integracoes/`, acima do `core`).
- `src/painel/servidor.js` é o **back** do painel: entrega só arquivos de `web/` (lista fechada de extensões, sem `..`), repassa os eventos por SSE e não grava nada.
- `src/painel/web/` é o **front**: `index.html` só com a estrutura, `estilo.css` e oito scripts por assunto, carregados em ordem (`base`, `estado`, `interface`, `planta`, `cenas`, `desenho`, `personagens`, `principal`). Só o `principal` começa a rodar coisas. O `estado` não toca em tela (testado fora do navegador).
- Política de segurança sem script embutido: `script-src 'self'`.
- Tabela "quem decide o quê" na [arquitetura](../arquitetura.md): o back decide; o front mostra.

## Consequências

- Cada arquivo do front tem um assunto e um tamanho que dá para revisar.
- Os scripts continuam clássicos (sem módulos ES) para não mudar o comportamento; trocar por módulos é um passo à parte.
- O fechamento visual do incidente ainda é calculado no front; levar a regra para a Têmis gravar no banco é o próximo passo (ponto de atenção na arquitetura).
