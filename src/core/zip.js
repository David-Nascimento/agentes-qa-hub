// Leitor de ZIP sem dependências, para os artefatos do GitHub Actions (o JUnit vem zipado).
// Lê o diretório central e descompacta "armazenado" (0) e "deflate" (8), que é o que o GitHub usa.
// ZIP64 e arquivos criptografados ficam de fora: um JUnit não chega perto de 4 GB.
import { crc32 as crc32Nativo, deflateRawSync, inflateRawSync } from 'node:zlib';

const FIM_DIRETORIO = 0x06054b50;
const ENTRADA_CENTRAL = 0x02014b50;
const CABECALHO_LOCAL = 0x04034b50;

export function lerZip(dados) {
  const buf = Buffer.from(dados);
  let fim = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (buf.readUInt32LE(i) === FIM_DIRETORIO) { fim = i; break; }
  }
  if (fim < 0) throw Object.assign(new Error('O artefato não é um ZIP válido'), { categoria: 'dados', acao: 'Confira o nome do artefato em EXECUTOR_GITHUB_ARTEFATO.' });
  const total = buf.readUInt16LE(fim + 10);
  let p = buf.readUInt32LE(fim + 16);
  const arquivos = [];
  for (let n = 0; n < total; n++) {
    if (buf.readUInt32LE(p) !== ENTRADA_CENTRAL) throw new Error('ZIP: diretório central corrompido');
    const flags = buf.readUInt16LE(p + 8);
    const metodo = buf.readUInt16LE(p + 10);
    const tamanho = buf.readUInt32LE(p + 20);
    const tamNome = buf.readUInt16LE(p + 28);
    const tamExtra = buf.readUInt16LE(p + 30);
    const tamComentario = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const nome = buf.toString(flags & 0x800 ? 'utf8' : 'latin1', p + 46, p + 46 + tamNome);
    p += 46 + tamNome + tamExtra + tamComentario;
    if (nome.endsWith('/')) continue; // pasta
    if (tamanho === 0xffffffff || local === 0xffffffff) throw new Error(`ZIP: ${nome} usa ZIP64, que não é suportado`);
    if (flags & 0x1) throw new Error(`ZIP: ${nome} está criptografado`);
    if (buf.readUInt32LE(local) !== CABECALHO_LOCAL) throw new Error(`ZIP: cabeçalho de ${nome} corrompido`);
    const inicio = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const bruto = buf.subarray(inicio, inicio + tamanho);
    if (metodo === 0) arquivos.push({ nome, dados: Buffer.from(bruto) });
    else if (metodo === 8) arquivos.push({ nome, dados: inflateRawSync(bruto) });
    else throw new Error(`ZIP: ${nome} usa compressão ${metodo}, que não é suportada`);
  }
  return arquivos;
}

// Monta um ZIP (deflate). Usado pelo mock do GitHub e pelos testes; o projeto só lê ZIPs de verdade.
function crc32(dados) {
  if (crc32Nativo) return crc32Nativo(dados);
  let c = ~0;
  for (const b of dados) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

export function criarZip(arquivos) {
  const locais = [];
  const centrais = [];
  let offset = 0;
  for (const { nome, dados } of arquivos) {
    const bruto = Buffer.from(dados);
    const comprimido = deflateRawSync(bruto);
    const nomeBuf = Buffer.from(nome, 'utf8');
    const crc = crc32(bruto);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(CABECALHO_LOCAL, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x800, 6); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(comprimido.length, 18); local.writeUInt32LE(bruto.length, 22); local.writeUInt16LE(nomeBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(ENTRADA_CENTRAL, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x800, 8); central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16); central.writeUInt32LE(comprimido.length, 20); central.writeUInt32LE(bruto.length, 24); central.writeUInt16LE(nomeBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locais.push(local, nomeBuf, comprimido);
    centrais.push(central, nomeBuf);
    offset += 30 + nomeBuf.length + comprimido.length;
  }
  const tamCentral = centrais.reduce((a, b) => a + b.length, 0);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(FIM_DIRETORIO, 0); fim.writeUInt16LE(arquivos.length, 8); fim.writeUInt16LE(arquivos.length, 10);
  fim.writeUInt32LE(tamCentral, 12); fim.writeUInt32LE(offset, 16);
  return Buffer.concat([...locais, ...centrais, fim]);
}
