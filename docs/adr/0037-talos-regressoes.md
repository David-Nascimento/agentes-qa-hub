# ADR 0037: Talos, o que mudou entre duas execuções

- Status: aceito
- Data: 2026-12-12

## Contexto

Os agentes já olham resultados de dois jeitos. A Mnemósine faz a triagem das falhas de uma story (nova, recorrente, conhecida, instável) e o Argos vigia jobs e cenários em laço (falhou, ficou lento, instável). Faltava a pergunta que o QA faz toda manhã: *"o que mudou desde ontem?"* ou *"desde a release?"*. Quem passava e parou, quem sumiu da suíte sem ninguém perceber, quem voltou a passar. Hoje isso é abrir dois builds no Jenkins e comparar no olho.

O roadmap chamava o agente de Sentinela. Os outros têm nome mitológico, e o nome escolhido foi **Talos**, o gigante de bronze que fazia a ronda de Creta.

## Decisão

1. **Um agente novo, só de leitura** (`src/agentes/talos.js`), com o pacote de sempre: `npm run talos`, guia, skill `talos-regressao` e personagem no painel. Lê o Jenkins (`ultimosBuilds`, `testReport`) ou arquivos JUnit; escreve só em `saida/talos/`.
2. **Comparação caso a caso, função pura** (`compararExecucoes`): regressões (pass → fail), pulados (pass → skip), sumiram, corrigidos (fail → pass), novos e mais lentos. A chave é classe + nome; o mesmo nome repetido na execução ganha `#2`, `#3`. "Mais lento" só entre execuções que passaram, acima de um fator (padrão 2x) **e** de um mínimo em segundos (padrão 1 s), para não acusar ruído. Veredito: `regressao`, `atencao` (a cobertura mudou sem regressão) ou `ok`.
3. **Linha de base** (`saida/talos/bases.json`): sem ela, o build é comparado com o anterior que terminou (abortado e não construído ficam de fora); com ela, com o build marcado pela pessoa (`npm run talos -- base JOB BUILD`). A escolha é pura (`escolherBuilds`).
4. **No fluxo do Zeus**, depois do build do Jenkins: comparação com a base do job, seção no `resumo.md`, campo `talos` no relatório e ponto de controle `talos` (a retomada não compara de novo). Nunca para o fluxo: se não der para comparar, vira log. `TALOS_NO_FLUXO=false` desliga.
5. **Avisos:** evento `comparacao` no barramento (painel) e, no Eco, o tipo `regressao`, fora do padrão de `AVISOS_EVENTOS` (quem quer, liga).
6. **CLI sai com 1 quando há regressão**, para a esteira poder usar como portão no futuro.

## Consequências

- Nenhuma rota nova: o Talos usa as mesmas leituras do Argos e do Hefesto, já presentes no mock.
- No fluxo, só builds do Jenkins são comparados. GitHub Actions e comando local entram pelo `comparar` com dois JUnit; a comparação automática deles fica para quando a retomada no GitHub existir (roadmap).
- O Talos não decide se a regressão é bug: quem sabe do histórico do erro é a Mnemósine. O relatório aponta para ela.
