// Esteira dos agentes de QA (guia: docs/guias/esteira-jenkins.md · decisão: docs/adr/0034-esteira-jenkins-e-container.md).
//
// Credenciais (Manage Jenkins > Credentials). Os IDs abaixo são o padrão; troque nos parâmetros *_CRED se usar outros.
//   agentes-jira-token     "Secret text": PAT do Jira (bearer) ou API token (basic, com JIRA_USER)
//   agentes-jenkins        "Username with password": usuário + API token do Jenkins que roda a suíte (só com EXECUTOR=jenkins)
//   agentes-ia-key         "Secret text": chave do provedor de IA (só com IA_PROVIDER de nuvem)
//   agentes-github-token   "Secret text": token do GitHub (só com EXECUTOR=github)
//   agentes-teams-webhook  "Secret text": URL do webhook do Teams (só com AVISAR_TEAMS)
// Nenhum segredo vai para parâmetro, log ou artefato: tudo entra por withCredentials e os agentes mascaram o que escrevem.
//
// Como o build termina (cada story grava saida/<STORY>/situacao.json):
//   SUCCESS   todas as stories ok (ou paradas na tarefa pedida)
//   UNSTABLE  a esteira funcionou e algum teste reprovou, ou a Têmis bloqueou os cenários
//   FAILURE   a esteira não conseguiu terminar (acesso, configuração, sistema fora)
//   ABORTED   ninguém aprovou os cenários a tempo (ou alguém clicou em Abortar)
pipeline {
  agent {
    docker {
      image 'node:22'
      // rede do host: "localhost:8080" dentro do container é o Jenkins da própria máquina.
      // Jenkins em outra máquina ou agente Windows: troque por  agent { label 'linux' }  com Node 22.13+ instalado.
      args '--network host'
    }
  }

  options {
    timeout(time: 2, unit: 'HOURS') // inclui a espera pela aprovação
    buildDiscarder(logRotator(numToKeepStr: '30', artifactNumToKeepStr: '15'))
    disableConcurrentBuilds() // duas esteiras na mesma saida/ se atropelam
  }

  parameters {
    // ---- o que rodar
    string(name: 'STORIES', defaultValue: '', description: 'Uma ou mais stories (ex.: PROJ-101 PROJ-102). Vazio = só os testes do projeto.')
    choice(name: 'TAREFAS', choices: ['tudo', 'cenarios', 'casos', 'executar'], description: 'Até onde o fluxo vai: cenarios (só gera o .feature), casos (cria no Zephyr), executar (roda sem gravar no ciclo), tudo.')
    string(name: 'FEATURE', defaultValue: '', description: '.feature revisado no repositório (ex.: features/PROJ-101.feature). Só com uma story. Vazio = a Atena gera os cenários.')
    booleanParam(name: 'DRY_RUN', defaultValue: true, description: 'Lê e simula: não cria casos, não dispara build, não grava resultado. Desligue só depois de conferir uma rodada.')
    booleanParam(name: 'TESTES_DO_PROJETO', defaultValue: true, description: 'Roda npm test e npm run check antes do fluxo (cerca de 2 minutos).')

    // ---- Jira e Zephyr
    string(name: 'JIRA_URL', defaultValue: '', description: 'URL do Jira (https://...)')
    choice(name: 'JIRA_AUTH', choices: ['bearer', 'basic'], description: 'bearer = PAT do Jira Data Center · basic = usuário + token (preencha JIRA_USER)')
    string(name: 'JIRA_USER', defaultValue: '', description: 'Usuário do Jira, só com JIRA_AUTH=basic')
    string(name: 'JIRA_PROJECT', defaultValue: 'PROJ', description: 'Projeto onde os casos são criados')
    string(name: 'JIRA_CAMPO_CRITERIOS', defaultValue: '', description: 'Id do campo próprio dos critérios de aceite (ex.: customfield_10500). Vazio = seção da descrição.')
    string(name: 'ZEPHYR_CYCLE', defaultValue: '', description: 'Ciclo de teste que recebe os resultados')
    string(name: 'JIRA_CRED', defaultValue: 'agentes-jira-token', description: 'ID da credencial do token do Jira')

    // ---- onde os testes rodam
    choice(name: 'EXECUTOR', choices: ['jenkins', 'github', 'junit'], description: 'jenkins = dispara o job · github = dispara o workflow · junit = só lê o resultado de um arquivo')
    string(name: 'JENKINS_API_URL', defaultValue: 'http://localhost:8080', description: 'URL do Jenkins que roda a suíte, vista de dentro do container')
    string(name: 'JENKINS_JOB', defaultValue: 'karate-api-tests', description: 'Job da suíte: fixo, modelo com {componente} ou auto')
    string(name: 'JENKINS_PARAMS', defaultValue: 'AMBIENTE=des;TAGS=@smoke;THREADS=2', description: 'Parâmetros do job, separados por ;')
    string(name: 'JENKINS_CRED', defaultValue: 'agentes-jenkins', description: 'ID da credencial usuário + API token do Jenkins')
    string(name: 'EXECUTOR_GITHUB_REPO', defaultValue: '', description: 'EXECUTOR=github: dono/repositório')
    string(name: 'EXECUTOR_GITHUB_WORKFLOW', defaultValue: '', description: 'EXECUTOR=github: arquivo do workflow (ex.: testes.yml)')
    string(name: 'EXECUTOR_GITHUB_REF', defaultValue: 'main', description: 'EXECUTOR=github: branch')
    string(name: 'EXECUTOR_JUNIT', defaultValue: '', description: 'EXECUTOR=junit: arquivo .xml ou pasta com os resultados')

    // ---- IA da Atena (opcional; confira a política da empresa antes de ligar)
    choice(name: 'IA_PROVIDER', choices: ['', 'anthropic', 'gemini', 'openai', 'azure', 'deepseek', 'mistral', 'groq', 'xai', 'openrouter', 'ollama', 'lmstudio', 'compativel'], description: 'Vazio = cenários por regras, nada sai da rede. Lista completa em docs/guias/ia.md.')
    string(name: 'IA_MODELO', defaultValue: '', description: 'Modelo (obrigatório para azure, groq, xai, ollama, lmstudio e compativel; nos outros, vazio = o padrão)')
    string(name: 'IA_URL', defaultValue: '', description: 'Base da API (obrigatória para azure e compativel; https fora da máquina)')

    // ---- depois da execução
    choice(name: 'MNEMOSINE_BUGS', choices: ['off', 'propor', 'abrir'], description: 'Falha nova: off · propor (rascunho em saida/) · abrir (cria o bug no Jira, sem duplicar)')
    booleanParam(name: 'AVISAR_TEAMS', defaultValue: false, description: 'O Eco avisa no Teams (credencial agentes-teams-webhook)')
    booleanParam(name: 'APROVAR_CENARIOS', defaultValue: false, description: 'Aprovo os cenários da Têmis ao disparar: a esteira roda direto, sem parar no botão. Seu usuário fica registrado como aprovador. Só vale para build iniciado por uma pessoa e listada em APROVADORES (se preenchido). Cenários com bloqueio continuam parados.')
    string(name: 'APROVADORES', defaultValue: '', description: 'Quem pode aprovar os cenários (usuários ou grupos do Jenkins, separados por vírgula). Vazio = quem tiver permissão no job.')
    string(name: 'HORAS_PARA_APROVAR', defaultValue: '1', description: 'Por quanto tempo o build espera a aprovação da Têmis')
  }

  environment {
    DRY_RUN = "${params.DRY_RUN}"
    JIRA_URL = "${params.JIRA_URL}"
    JIRA_AUTH = "${params.JIRA_AUTH}"
    JIRA_USER = "${params.JIRA_USER}"
    JIRA_PROJECT = "${params.JIRA_PROJECT}"
    JIRA_CAMPO_CRITERIOS = "${params.JIRA_CAMPO_CRITERIOS}"
    ZEPHYR_CYCLE = "${params.ZEPHYR_CYCLE}"
    EXECUTOR = "${params.EXECUTOR}"
    JENKINS_URL = "${params.JENKINS_API_URL}"
    JENKINS_JOB = "${params.JENKINS_JOB}"
    JENKINS_PARAMS = "${params.JENKINS_PARAMS}"
    EXECUTOR_GITHUB_REPO = "${params.EXECUTOR_GITHUB_REPO}"
    EXECUTOR_GITHUB_WORKFLOW = "${params.EXECUTOR_GITHUB_WORKFLOW}"
    EXECUTOR_GITHUB_REF = "${params.EXECUTOR_GITHUB_REF}"
    EXECUTOR_JUNIT = "${params.EXECUTOR_JUNIT}"
    IA_PROVIDER = "${params.IA_PROVIDER}"
    IA_MODELO = "${params.IA_MODELO}"
    IA_URL = "${params.IA_URL}"
    MNEMOSINE_BUGS = "${params.MNEMOSINE_BUGS}"
    // a esteira não abre escritório nem painel: só o fluxo da story
    ESCRITORIO_ARGOS = 'false'
    NODE_OPTIONS = '--disable-warning=ExperimentalWarning'
    NO_COLOR = '1'
  }

  stages {
    stage('Ambiente') {
      steps {
        sh 'node --version'
        script {
          if (params.FEATURE?.trim()) {
            if (params.STORIES.trim().split(/[\s,;]+/).size() > 1) error('FEATURE vale para uma story só: rode a story do .feature sozinha.')
            // o caminho vai para a linha de comando: só letras, números, ponto, barra, hífen e sublinhado
            if (!(params.FEATURE.trim() ==~ /[\w.\/-]+\.feature/) || params.FEATURE.contains('..')) error("FEATURE inválido: ${params.FEATURE} (ex.: features/PROJ-101.feature)")
          }
        }
      }
    }

    stage('Testes do projeto') {
      when { expression { return params.TESTES_DO_PROJETO } }
      steps {
        sh 'npm test'
        sh 'npm run check'
      }
    }

    stage('Fluxo das stories') {
      when { expression { return params.STORIES?.trim() as boolean } }
      steps {
        script {
          comCredenciais {
            // conexões primeiro: token, certificado, proxy ou SSO aparecem aqui, antes de qualquer escrita
            if (sh(returnStatus: true, script: 'node src/cli/index.js temis conexoes') != 0) {
              error('Conexões com problema: a causa de cada uma está no log acima. Nada foi lido nem escrito.')
            }
            rodarZeus(stories())
            def s = lerSituacao(stories())

            // aprovação da Têmis na tela do Jenkins: quem clica fica registrado no aprovacao-temis.json
            if (s.AGUARDANDO) {
              archiveArtifacts artifacts: 'saida/**/revisao-temis.md', allowEmptyArchive: true
              // quem aprova é sempre uma pessoa: quem marcou APROVAR_CENARIOS ao clicar em Build, ou quem clicar no botão
              def aprovador = aprovadoNoDisparo()
              if (!aprovador) {
                timeout(time: params.HORAS_PARA_APROVAR.toInteger(), unit: 'HOURS') {
                  def pedido = [
                    message: "A Têmis revisou os cenários de ${s.AGUARDANDO}. Confira revisao-temis.md nos artefatos deste build. Gravar no Zephyr?",
                    ok: 'Aprovar e gravar',
                    submitterParameter: 'APROVADOR',
                  ]
                  if (params.APROVADORES?.trim()) pedido.submitter = params.APROVADORES.trim()
                  aprovador = input(pedido)
                }
              }
              // story com bloqueio da Têmis não é aprovada (nem com o check): segue bloqueada e o build fica amarelo
              def aprovadas = []
              withEnv(["TEMIS_APROVADO_POR=${aprovador}"]) {
                for (st in s.AGUARDANDO.split(' ')) {
                  if (sh(returnStatus: true, script: "node src/cli/index.js temis aprovar ${st}") == 0) aprovadas << st
                }
              }
              if (aprovadas) rodarZeus(aprovadas)
              s = lerSituacao(stories())
              if (params.APROVAR_CENARIOS && aprovador?.contains('APROVAR_CENARIOS')) s.RESUMO = "aprovado no disparo por ${aprovador.tokenize(' ')[0]} · ${s.RESUMO}"
            }

            currentBuild.description = s.RESUMO.take(250)
            if (s.PIOR == 'erro') error("A esteira não terminou: ${s.RESUMO}")
            if (s.PIOR in ['falhas', 'bloqueada']) unstable("Precisa de atenção: ${s.RESUMO}")
            if (s.PIOR == 'aguardando_aprovacao') unstable("Ainda esperando aprovação: ${s.RESUMO}")
          }
        }
      }
    }
  }

  post {
    always {
      archiveArtifacts artifacts: 'saida/**', excludes: 'saida/**/*.db*', allowEmptyArchive: true
    }
  }
}

// stories pedidas, sem repetição, só com letras, números e hífen (o nome vai para a linha de comando)
def stories() {
  def lista = params.STORIES.trim().split(/[\s,;]+/).findAll { it } as List
  def ruins = lista.findAll { !(it ==~ /[A-Za-z][A-Za-z0-9_]*-\d+/) }
  if (ruins) error("Story com nome inválido: ${ruins.join(', ')} (ex.: PROJ-101)")
  return lista.unique()
}

// as credenciais entram só nesta janela; as opcionais, só quando o parâmetro pede
def comCredenciais(Closure corpo) {
  def creds = [string(credentialsId: params.JIRA_CRED, variable: 'JIRA_TOKEN')]
  if (params.EXECUTOR == 'jenkins') creds << usernamePassword(credentialsId: params.JENKINS_CRED, usernameVariable: 'JENKINS_USER', passwordVariable: 'JENKINS_TOKEN')
  def extras = []
  // a chave só é pedida a provedor de nuvem: ollama, lmstudio e qualquer IA_URL da própria máquina rodam sem ela
  def iaLocal = params.IA_PROVIDER in ['ollama', 'lmstudio'] || (params.IA_URL ==~ /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/.*)?$/)
  if (params.IA_PROVIDER && !iaLocal) creds << string(credentialsId: 'agentes-ia-key', variable: 'IA_API_KEY')
  if (params.EXECUTOR == 'github') creds << string(credentialsId: 'agentes-github-token', variable: 'GITHUB_TOKEN')
  if (params.AVISAR_TEAMS) {
    creds << string(credentialsId: 'agentes-teams-webhook', variable: 'TEAMS_WEBHOOK_URL')
    extras << 'AVISOS_CANAIS=teams'
  }
  withEnv(extras) { withCredentials(creds) { corpo() } }
}

// APROVAR_CENARIOS: a aprovação é de quem clicou em Build. Agendamento, webhook ou outro job não aprovam:
// nesses casos (e se a pessoa não estiver em APROVADORES) a esteira volta a pedir o clique.
def aprovadoNoDisparo() {
  if (!params.APROVAR_CENARIOS) return null
  def causa = currentBuild.getBuildCauses('hudson.model.Cause$UserIdCause')
  def quem = causa ? (causa[0].userId ?: causa[0].userName) : null
  if (!quem) {
    echo 'APROVAR_CENARIOS vale só para build iniciado por uma pessoa (não por agendamento ou webhook): a esteira vai pedir a aprovação.'
    return null
  }
  def lista = params.APROVADORES?.trim() ? params.APROVADORES.split(/\s*,\s*/) as List : []
  if (lista && !(quem in lista)) {
    echo "${quem} não está em APROVADORES: a esteira vai pedir a aprovação a quem está."
    return null
  }
  echo "Cenários aprovados no disparo por ${quem} (APROVAR_CENARIOS)."
  return "${quem} (APROVAR_CENARIOS no build #${env.BUILD_NUMBER})"
}

// o código de saída não decide o build: quem decide é a situação de cada story (situacao.json)
def rodarZeus(List lista) {
  def feature = params.FEATURE?.trim() ? "--feature '${params.FEATURE.trim()}'" : ''
  sh(returnStatus: true, script: "node src/cli/index.js zeus ${lista.join(' ')} --tarefas ${params.TAREFAS} ${feature}")
}

def lerSituacao(List lista) {
  def mapa = [:]
  sh(returnStdout: true, script: "node scripts/situacao-esteira.mjs ${lista.join(' ')}").trim().split('\n').each { linha ->
    def i = linha.indexOf('=')
    if (i > 0) mapa[linha.substring(0, i)] = linha.substring(i + 1)
  }
  return mapa
}
