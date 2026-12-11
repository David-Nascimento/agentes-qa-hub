// Banco do escritório (ADR 0026): SQLite que já vem no Node (node:sqlite), sem dependência.
// Um arquivo (saida/agentes.db) guarda a fila de pedidos, os pontos de controle de cada etapa,
// os eventos (o barramento que o painel lê), os incidentes e a trava do escritório. Vários processos podem abrir
// o mesmo arquivo: WAL e espera de até 5 s quando outro estiver gravando.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { emTransacao } from './transacao.js';
import { criarFila } from './fila.js';
import { criarPontos } from './pontos.js';
import { criarEventos } from './eventos.js';
import { criarTrava } from './trava.js';
import { criarIncidentes } from './incidentes.js';
import { criarQuadro } from './quadro.js';

// Cada migração roda uma vez, em ordem; PRAGMA user_version guarda até onde o arquivo já foi.
// Nunca edite uma migração publicada: crie a próxima.
export const MIGRACOES = [
  `CREATE TABLE pedidos (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     story TEXT NOT NULL,
     tarefas TEXT NOT NULL DEFAULT 'tudo',
     opcoes TEXT NOT NULL DEFAULT '{}',
     prioridade INTEGER NOT NULL DEFAULT 0,
     estado TEXT NOT NULL DEFAULT 'aguardando' CHECK (estado IN ('aguardando', 'rodando', 'feito', 'erro', 'cancelado')),
     por TEXT,
     criado_em TEXT NOT NULL,
     iniciado_em TEXT,
     terminado_em TEXT,
     trabalhador TEXT,
     tentativas INTEGER NOT NULL DEFAULT 0,
     resumo TEXT,
     erro TEXT
   );
   CREATE INDEX pedidos_fila ON pedidos (estado, prioridade DESC, id);
   CREATE INDEX pedidos_story ON pedidos (story, estado);
   CREATE TABLE pontos_de_controle (
     pedido_id INTEGER NOT NULL REFERENCES pedidos (id) ON DELETE CASCADE,
     nome TEXT NOT NULL,
     dados TEXT NOT NULL,
     em TEXT NOT NULL,
     PRIMARY KEY (pedido_id, nome)
   );
   CREATE TABLE eventos (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     ts TEXT NOT NULL,
     story TEXT,
     agente TEXT,
     tipo TEXT NOT NULL,
     dados TEXT NOT NULL
   );
   CREATE INDEX eventos_story ON eventos (story, id);
   CREATE INDEX eventos_ts ON eventos (ts);
   CREATE TABLE escritorio (
     chave TEXT PRIMARY KEY,
     valor TEXT NOT NULL,
     em TEXT NOT NULL
   );`,
  // 2 · incidentes decididos pela Têmis (ADR 0028)
  `CREATE TABLE incidentes (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     story TEXT,
     etapa INTEGER,
     agente TEXT NOT NULL,
     categoria TEXT NOT NULL DEFAULT '',
     ambiente INTEGER NOT NULL DEFAULT 1,
     job TEXT,
     msg TEXT NOT NULL DEFAULT '',
     acao TEXT NOT NULL DEFAULT '',
     aberto_em TEXT NOT NULL,
     resolvido_em TEXT,
     via TEXT,
     por TEXT
   );
   CREATE INDEX incidentes_abertos ON incidentes (resolvido_em, story);`,
  // 3 · quadro do Jira: a última coluna em que o Cairós viu cada story (ADR 0032)
  `CREATE TABLE quadro (
     story TEXT PRIMARY KEY,
     coluna TEXT NOT NULL,
     status TEXT NOT NULL,
     visto_em TEXT NOT NULL
   );`,
];

export { emTransacao };

export function migrar(db) {
  const versao = db.prepare('PRAGMA user_version').get().user_version;
  if (versao > MIGRACOES.length) throw new Error(`O banco está na versão ${versao}, mais nova que este código (${MIGRACOES.length}). Atualize o projeto.`);
  for (let v = versao; v < MIGRACOES.length; v++) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(MIGRACOES[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  return MIGRACOES.length;
}

export function abrirBanco(arquivo = 'saida/agentes.db', { agora = () => new Date() } = {}) {
  if (arquivo !== ':memory:') mkdirSync(dirname(arquivo), { recursive: true });
  const db = new DatabaseSync(arquivo);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON; PRAGMA synchronous = NORMAL;');
  migrar(db);
  const quando = () => agora().toISOString();
  return {
    arquivo,
    db,
    fila: criarFila(db, quando),
    pontos: criarPontos(db, quando),
    eventos: criarEventos(db),
    trava: criarTrava(db, quando),
    incidentes: criarIncidentes(db, quando),
    quadro: criarQuadro(db, quando),
    fechar: () => db.close(),
  };
}
