// Painel · base: utilitários usados por todos os arquivos (carregado primeiro).
'use strict';

const $ = id => document.getElementById(id);
const agora = () => Date.now();
const hora = ts => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const curto = (s, n = 34) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
// visão escolhida por quem olha (não muda nada nos agentes): noite ou dia
let temaClaro = false;
const hash = s => { let h = 7; for (const c of s) h = (h * 31 + c.codePointAt(0)) >>> 0; return h; };
