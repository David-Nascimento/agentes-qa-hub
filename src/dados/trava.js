// Trava do escritório (ADR 0026): só um escritório por banco. Quem está de pé renova o sinal de vida;
// um sinal com mais de 30 s é de um escritório que caiu, e o próximo pode assumir.
export const SEM_SINAL_MS = 30000;

export function criarTrava(db, quando) {
  const q = {
    ler: db.prepare(`SELECT valor, em FROM escritorio WHERE chave = 'dono'`),
    pegar: db.prepare(`INSERT INTO escritorio (chave, valor, em) VALUES ('dono', ?, ?)
      ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor, em = excluded.em
      WHERE escritorio.valor = excluded.valor OR escritorio.em < ?`),
    soltar: db.prepare(`DELETE FROM escritorio WHERE chave = 'dono' AND valor = ?`),
    assumir: db.prepare(`UPDATE escritorio SET valor = ?, em = ? WHERE chave = 'dono' AND valor = ?`),
  };
  return {
    // devolve true se este processo ficou (ou continua) com o escritório
    pegar(dono, agora = Date.now()) {
      const limite = new Date(agora - SEM_SINAL_MS).toISOString();
      q.pegar.run(dono, quando(), limite);
      return q.ler.get()?.valor === dono;
    },
    soltar: dono => q.soltar.run(dono),
    // assume a trava de um dono que se sabe morto (mesma máquina, processo que não existe mais)
    assumir: (dono, antigo) => q.assumir.run(dono, quando(), antigo).changes === 1,
    // quem está com o escritório e se está vivo
    situacao(agora = Date.now()) {
      const r = q.ler.get();
      if (!r) return { aberto: false };
      const idade = agora - Date.parse(r.em);
      return { aberto: idade < SEM_SINAL_MS, dono: r.valor, ultimoSinal: r.em, idadeMs: idade };
    },
  };
}
