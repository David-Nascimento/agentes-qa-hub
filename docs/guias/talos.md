# Talos: o que mudou entre duas execuções

![O Talos, no Laboratório, anuncia a regressão entre o build #11 e o #12](../img/talos.png)

O **Talos** é o gigante de bronze que fazia a ronda de Creta. Aqui ele compara duas execuções da mesma suíte, caso a caso, e responde *"o que mudou desde a base?"*. Decisão: [ADR 0037](../adr/0037-talos-regressoes.md).

Ele completa os outros dois agentes que olham resultados:

| Agente | Pergunta que responde |
| --- | --- |
| **Mnemósine** | Esta falha é nova, recorrente, conhecida ou instável? (dentro da story) |
| **Argos** | Algum job ou cenário falhou, ficou lento ou instável? (vigia em laço) |
| **Talos** | O que mudou entre esta execução e a linha de base? |

## Comandos

```bash
npm run talos -- comparar                          # último build do JENKINS_JOB contra a base (ou o anterior)
npm run talos -- comparar karate-api-tests 120 125 # dois builds escolhidos
npm run talos -- comparar base.xml atual.xml       # dois JUnit de qualquer executor (arquivo ou pasta)
npm run talos -- base karate-api-tests 120         # marca o build 120 como linha de base
npm run talos                                      # linhas de base marcadas
```

```
$ npm run talos -- comparar karate-api-tests
✗ #5 → #6: 1 regressão(ões) · 1 corrigido(s) · 1 mais lento(s) (4 → 4 testes) · comparado com o build anterior
  ✗ PROJ-T902 Senha inválida: status code was: 500, expected: 200
Relatório: saida/talos/karate-api-tests-5-6.md
```

O comando sai com **código 1** quando há regressão, para a esteira poder usar.

## O que ele aponta

| Categoria | Quando | O que fazer |
| --- | --- | --- |
| **Regressões** | Passava na base e falha agora | Olhar primeiro. A Mnemósine diz se o erro já tem bug |
| **Pulados** | Passava e agora foi pulado | Cobertura perdida sem falha: foi de propósito? |
| **Sumiram** | Existia na base e não rodou | Teste apagado, renomeado ou filtrado por tag |
| **Corrigidos** | Falhava e agora passa | Confirmar a correção e fechar o bug |
| **Novos** | Não existia na base | Conferir se entrou no Zephyr |
| **Mais lentos** | Tempo ≥ `TALOS_FATOR_LENTO` × o da base, e ≥ `TALOS_MINIMO_S` | Só entre execuções que passaram, para um erro rápido não esconder lentidão |

Cada caso é reconhecido pela classe + nome. O mesmo nome repetido na mesma execução (Esquema do Cenário, teste parametrizado) ganha `#2`, `#3` pela ordem, para não se anularem.

## Linha de base

Sem linha de base, cada build é comparado com o **anterior que terminou** (abortados ficam de fora). Com ela, por exemplo o build da última release, a pergunta vira *"o que mudou desde a release?"*:

```bash
npm run talos -- base karate-api-tests 120
```

Fica em `saida/talos/bases.json`, com quem marcou e quando.

## No fluxo do Zeus

Depois do build do Jenkins (etapa 4), o Zeus pede ao Talos a comparação com a base do job. O `resumo.md` da story ganha a seção **Regressões · Talos**, e o `relatorio.json`, o campo `talos`. Se não der para comparar (primeiro build do job, build sem relatório), vira um log e o fluxo segue. `TALOS_NO_FLUXO=false` desliga. Por enquanto o fluxo compara só builds do Jenkins; para GitHub Actions ou comando local, use `comparar` com dois JUnit.

## Aviso no Teams

Ponha `regressao` em `AVISOS_EVENTOS` (fora do padrão) e o Eco avisa: *"1 regressão(ões) no karate-api-tests · Passavam no #5 e falham no #6: PROJ-T902 Senha inválida"*, com o comando para ver o relatório.

## Configuração

| Variável | Padrão | O que faz |
| --- | --- | --- |
| `TALOS_NO_FLUXO` | `true` | O Zeus compara o build da story com a base |
| `TALOS_FATOR_LENTO` | `2` | Quantas vezes o tempo da base conta como "mais lento" |
| `TALOS_MINIMO_S` | `1` | Abaixo disso, a diferença de tempo é ruído |

## No painel

O Talos fica no **1º andar · Laboratório** (sala **REGRESSÕES**): careca de bronze, aro rebitado e, de costas, a veia única do mito. Quando compara, anuncia *"#5 → #6: 1 regressão(ões)!"* e fica preocupado; sem mudança, *"Nada quebrou desde a base"*.
