// Hermes: agente do Jira e do Zephyr Scale. Lê a story, cria os casos de teste e grava o resultado de cada caso.
// É o titular de três subagentes (ADR 0039), cada um no seu arquivo em src/agentes/hermes/:
//   Pã lê a story · Autólico cria os casos sem duplicar · Eudoro grava os resultados no ciclo.
// O Hermes monta os três com o mesmo cliente do Jira e responde por eles: a interface é a de sempre.
// As chamadas à API ficam em src/integracoes/jira-zephyr.js.
import { criarClienteJira } from '../integracoes/jira-zephyr.js';
import { criarAutolico } from './hermes/autolico.js';
import { criarEudoro } from './hermes/eudoro.js';
import { criarPa } from './hermes/pa.js';

export function criarHermes(cfg) {
  const jira = criarClienteJira(cfg);
  const pa = criarPa(cfg, jira);
  const autolico = criarAutolico(cfg, jira);
  const eudoro = criarEudoro(cfg, jira);
  return {
    lerStory: pa.lerStory,
    listarCampos: pa.listarCampos,
    criarCasos: autolico.criarCasos,
    buscarCasoExistente: autolico.buscarCasoExistente,
    gravarResultado: eudoro.gravarResultado,
    vincularCiclo: eudoro.vincularCiclo,
  };
}

export { valoresDoCampo } from './hermes/pa.js';
