// Esteira dos agentes de QA.
// Credenciais necessárias no Jenkins (Manage Jenkins > Credentials):
//   agentes-jira-token  -> "Secret text" com o PAT do Jira
//   agentes-jenkins     -> "Username with password" com usuário + API token do Jenkins
//   agentes-ia-key      -> "Secret text" com a chave do provedor de IA (só se IA_PROVIDER estiver preenchido)
pipeline {
  agent {
    docker {
      image 'node:22'
      // rede do host: "localhost:8080" dentro do container é o Jenkins da máquina
      args '--network host'
    }
  }

  options {
    timestamps()
    timeout(time: 30, unit: 'MINUTES')
    buildDiscarder(logRotator(numToKeepStr: '30'))
  }

  parameters {
    string(name: 'STORY', defaultValue: '', description: 'Chave da story (ex.: PROJ-101). Vazio = só testes do projeto.')
    string(name: 'FEATURE', defaultValue: '', description: '.feature revisado no repositório (ex.: features/PROJ-101.feature). Vazio = a Atena gera os cenários.')
    string(name: 'JIRA_CAMPO_CRITERIOS', defaultValue: '', description: 'Id do campo próprio dos critérios de aceite (ex.: customfield_10500)')
    booleanParam(name: 'DRY_RUN', defaultValue: true, description: 'Lê e simula: não cria casos, não dispara build, não grava resultado.')
    booleanParam(name: 'ATENA_BLOQUEAR_VAGOS', defaultValue: false, description: 'Para antes de criar casos se houver critério de aceite vago.')
    string(name: 'JIRA_URL', defaultValue: '', description: 'URL do Jira (https://...)')
    string(name: 'JIRA_PROJECT', defaultValue: 'PROJ', description: 'Projeto onde os casos são criados')
    string(name: 'ZEPHYR_CYCLE', defaultValue: '', description: 'Ciclo de teste que recebe os resultados')
    string(name: 'JENKINS_API_URL', defaultValue: 'http://localhost:8080', description: 'URL do Jenkins vista de dentro do container')
    string(name: 'JENKINS_JOB', defaultValue: 'karate-api-tests', description: 'Job que executa a suíte')
    string(name: 'JENKINS_PARAMS', defaultValue: 'AMBIENTE=des;TAGS=@smoke;THREADS=2', description: 'Parâmetros do job, separados por ;')
    choice(name: 'IA_PROVIDER', choices: ['', 'gemini', 'anthropic'], description: 'Vazio = Atena por regras (nada sai da rede)')
  }

  environment {
    DRY_RUN = "${params.DRY_RUN}"
    ATENA_BLOQUEAR_VAGOS = "${params.ATENA_BLOQUEAR_VAGOS}"
    JIRA_URL = "${params.JIRA_URL}"
    JIRA_PROJECT = "${params.JIRA_PROJECT}"
    ZEPHYR_CYCLE = "${params.ZEPHYR_CYCLE}"
    JIRA_CAMPO_CRITERIOS = "${params.JIRA_CAMPO_CRITERIOS}"
    JENKINS_URL = "${params.JENKINS_API_URL}"
    JENKINS_JOB = "${params.JENKINS_JOB}"
    JENKINS_PARAMS = "${params.JENKINS_PARAMS}"
    IA_PROVIDER = "${params.IA_PROVIDER}"
  }

  stages {
    stage('Testes do projeto') {
      steps {
        sh 'node --version'
        sh 'npm test'
        sh 'npm run check'
      }
    }

    stage('Fluxo da story') {
      when { expression { return params.STORY?.trim() } }
      steps {
        withCredentials([
          string(credentialsId: 'agentes-jira-token', variable: 'JIRA_TOKEN'),
          usernamePassword(credentialsId: 'agentes-jenkins', usernameVariable: 'JENKINS_USER', passwordVariable: 'JENKINS_TOKEN')
        ]) {
          script {
            if (params.IA_PROVIDER) {
              withCredentials([string(credentialsId: 'agentes-ia-key', variable: 'IA_API_KEY')]) {
                sh 'node src/cli/index.js zeus "$STORY" ${FEATURE:+--feature "$FEATURE"}'
              }
            } else {
              sh 'node src/cli/index.js zeus "$STORY" ${FEATURE:+--feature "$FEATURE"}'
            }
          }
        }
      }
    }
  }

  post {
    always {
      archiveArtifacts artifacts: 'saida/**', allowEmptyArchive: true
    }
  }
}
