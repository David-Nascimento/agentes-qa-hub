# Registros de decisão (ADR)

Cada decisão técnica relevante fica registrada aqui: o contexto, o que foi decidido e as consequências. Uma decisão nova que mude uma antiga cria um ADR novo e marca o antigo como "Substituído".

| ADR | Decisão | Status |
| --- | --- | --- |
| [0001](0001-zero-dependencias.md) | Node.js puro, sem dependências | Aceito |
| [0002](0002-integracao-via-api-rest.md) | Integração por API REST, sem webhooks | Aceito |
| [0003](0003-mock-local-como-base-dos-testes.md) | Mock local como base dos testes | Aceito |
| [0004](0004-ia-desligada-por-padrao.md) | IA opcional, desligada por padrão e com plano B | Aceito |
| [0005](0005-avaliar-criterios-antes-dos-cenarios.md) | Avaliar os critérios de aceite antes de gerar cenários | Aceito |
| [0006](0006-camadas-agentes-integracoes-core.md) | Camadas agentes / integrações / core | Aceito |
| [0007](0007-feature-revisado-como-fonte-da-verdade.md) | O `.feature` revisado é a fonte da verdade | Aceito |
| [0008](0008-painel-somente-leitura.md) | Painel somente leitura, alimentado por arquivo de eventos | Aceito |
| [0009](0009-coworking-com-andares.md) | Coworking em cenas, 10 agentes por andar | Aceito |
| [0010](0010-argos-monitor-somente-leitura.md) | Argos: monitor contínuo, somente leitura e sem IA | Aceito |
| [0011](0011-integracao-com-o-kit-por-arquivos.md) | Integração com o QA Automation Kit por arquivos | Aceito |
| [0012](0012-temis-supervisora.md) | Têmis: prazos, nova tentativa segura e portão antes de gravar | Aceito |
| [0013](0013-erro-em-tres-linhas-e-argos-explica.md) | Erro em três linhas e o Argos explica a falha | Aceito |
| [0014](0014-executores-e-junit.md) | Executores do Hefesto e JUnit como formato comum | Aceito |
| [0015](0015-triagem-das-falhas.md) | Triagem das falhas: nova, recorrente, conhecida e instável | Aceito |
| [0016](0016-iris-cobertura-por-camada.md) | Íris: a mesma story em API, web e app, com cobertura por camada | Aceito |
| [0017](0017-mnemosine-memoria-de-erros.md) | Mnemósine: memória de erros e busca de bug já aberto | Aceito |
| [0018](0018-iris-escolhe-as-camadas.md) | Íris escolhe as camadas de cada story pelos sinais dela | Aceito |
| [0019](0019-adaptacao-a-outros-ambientes.md) | Adaptação a outros ambientes: perfis de .env, job pelo componente, casamento tolerante e diagnóstico de conexão | Aceito |
| [0020](0020-coworking-2-5d.md) | Coworking em 2.5D, com vida no escritório e sala de incidente | Aceito (vida no escritório revista no 0023; desenho vetorial substituído pelo 0035) |
| [0021](0021-noite-no-escritorio.md) | Noite no escritório, com uma sala por agente e etiqueta de ocupação | Aceito |
| [0022](0022-provedores-de-ia.md) | Provedores de IA mais usados em três formatos (Anthropic, Gemini, OpenAI) | Aceito |
| [0023](0023-mensageiro-e-movimento-suave.md) | Um mensageiro (Hermes) leva as demandas; todos nas mesas; personagens arredondados e movimento suave | Aceito (personagens e poses substituídos pelo 0035; mensageiro e movimento continuam) |
| [0024](0024-varias-stories-e-incidente-ate-a-resolucao.md) | Várias stories ao mesmo tempo e incidente aberto até a resolução | Aceito |
| [0025](0025-jano-registro-de-agentes.md) | Jano: registro de agentes de fora no fluxo do Zeus, em qualquer linguagem | Aceito |
| [0026](0026-escritorio-fila-e-banco.md) | Escritório (Héstia): fila, retomada por etapa e banco SQLite do Node | Aceito |
| [0027](0027-pastas-e-back-front.md) | Pastas por responsabilidade e painel separado em back e front | Aceito |
| [0028](0028-incidentes-no-back-e-retomada-no-zephyr.md) | Incidentes decididos pela Têmis no back e retomada sem duplicar casos no Zephyr | Aceito |
| [0029](0029-esquema-do-cenario.md) | Esquema do Cenário no .feature revisado: um caso por esquema, resultado junta os exemplos | Aceito |
| [0030](0030-bug-de-falha-nova.md) | Bug no Jira para falha nova (Mnemósine): propor ou abrir, sem duplicar | Aceito |
| [0031](0031-eco-avisos.md) | Eco: avisos fora do terminal (Teams, webhook, e-mail) | Aceito |
| [0032](0032-cairos-quadro-do-jira.md) | Cairós: as colunas de teste do Jira (pt e en) alimentam a fila do escritório | Aceito |
| [0033](0033-estabilidade-para-uso-continuo.md) | Estabilidade para uso contínuo: sem caso nem build duplicado, laços que não morrem, limites de crescimento e gravação segura | Aceito |
| [0034](0034-esteira-jenkins-e-container.md) | Esteira no Jenkins (situação por story, UNSTABLE, aprovação da Têmis no Jenkins) e escritório em container (`PAINEL_HOST`, volume, compose) | Aceito |
| [0035](0035-painel-em-pixel-art.md) | Painel em pixel art (personagens chibi, mobília miúda, luz com pontilhado) e quadro da esteira fora da parede | Aceito |
| [0036](0036-ambiente-minimo-e-tetos.md) | Ambiente mínimo para processos filhos (tokens nunca descem), chave de story validada, tetos de ZIP e JUnit, CI endurecido | Aceito |
| [0037](0037-talos-regressoes.md) | Talos: o que mudou entre duas execuções (regressões, pulados, sumidos, corrigidos, novos, lentos) e linha de base | Aceito |
| [0038](0038-pasta-infra.md) | Pasta `infra/` para ambiente e infraestrutura (env, Docker, Jenkins) e `.env` enxuto com o completo por agente | Aceito |
| [0039](0039-subagentes.md) | Subagentes: peças leves dentro de um titular (Métis e Nice na Atena; Pã, Autólico e Eudoro no Hermes), lista à direita e andar das equipes no painel | Aceito |
| [0040](0040-validacao-na-empresa.md) | Fail-closed na aprovação (UNSTABLE e sem resultado não são "ok"), incidente em build UNSTABLE, ciclo do Zephyr (auto e ligado à story), BDD em inglês, pasta e parâmetros do Jenkins, Node 22.9 | Aceito |
| [0041](0041-evidencia-de-cada-cenario.md) | Cada cenário esperado precisa de evidência: cenário que não voltou no relatório (ou esquema com exemplo faltando) segura a aprovação | Aceito |
| [0042](0042-tempo-zero-suspeito.md) | Teste aprovado em tempo zero (menos de `EVIDENCIA_TEMPO_MINIMO_MS`, padrão 5 ms) não é evidência: segura a aprovação e avisa no Zephyr | Aceito |
| [0043](0043-relatorio-velho.md) | JUnit de outra execução não é evidência: o executor `local` compara com o início do comando e o `junit` com `EVIDENCIA_IDADE_MAXIMA_H` (padrão 24 h) | Aceito |
