// Transação curta: BEGIN IMMEDIATE pega a vez de gravar logo no começo (sem impasse entre processos).
export function emTransacao(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

