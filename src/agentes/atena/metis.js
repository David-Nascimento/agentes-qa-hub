// Métis, subagente da Atena (ADR 0039): avalia os critérios de aceite da story (nota de 0 a 100,
// itens ok, de atenção e vagos) e conta o resultado. As regras ficam em criterios.js.
import { logDoSubagente } from '../subagentes.js';
import { criteriosDaStory } from './cenarios.js';
import { avaliarCriterios } from './criterios.js';

export function criarMetis(cfg) {
  const log = logDoSubagente('Métis', cfg);

  function avaliar(story) {
    const avaliacao = avaliarCriterios(criteriosDaStory(story));
    if (!avaliacao.semCriterios) {
      log(`Critérios: ${avaliacao.pontos}/100 · ${avaliacao.ok} ok · ${avaliacao.atencao} atenção · ${avaliacao.vagos} vago(s)`);
      avaliacao.itens.forEach((it, i) => {
        if (it.nota === 'vago') log(`  ${i + 1}. vago: ${it.problemas.filter(p => p.gravidade === 'alta').map(p => p.detalhe).join('; ')}`);
      });
    }
    return avaliacao;
  }

  return { avaliar };
}
