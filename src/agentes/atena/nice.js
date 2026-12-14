// Nice, subagente da Atena (ADR 0039): escreve os cenários da story, por regras ou com IA.
// As regras ficam em cenarios.js; a Atena decide quando gerar (retomada, aprovação, .feature revisado).
import { logDoSubagente } from '../subagentes.js';
import { gerarCenarios, gerarCenariosComIA } from './cenarios.js';

export function criarNice(cfg) {
  const log = logDoSubagente('Nice', cfg);

  async function gerar(story, ia = null) {
    const gerado = ia ? await gerarCenariosComIA(story, ia, { max: cfg.ia?.max, log }) : gerarCenarios(story);
    if (gerado.cenarios.length) log(`${gerado.cenarios.length} cenário(s) escritos por ${gerado.origem}`);
    return gerado;
  }

  return { gerar };
}
