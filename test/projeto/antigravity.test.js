// Pacote do Antigravity: skills e rules no formato que ele carrega.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const frontmatter = texto => {
  const m = texto.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (!m) return null;
  return Object.fromEntries(
    m[1].split(/\r?\n/).map(l => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim().replace(/^"|"$/g, '')])
  );
};

const scripts = JSON.parse(await readFile('package.json', 'utf8')).scripts;

test('cada skill tem SKILL.md com name igual à pasta e description', async () => {
  const pastas = await readdir('.agents/skills');
  assert.deepEqual(pastas.sort(), ['argos-monitor', 'atena-cenarios', 'cairos-quadro', 'eco-avisos', 'hefesto-jenkins', 'hermes-jira', 'hestia-escritorio', 'iris-cobertura', 'jano-registro', 'kit-automacao', 'mnemosine-memoria', 'story-revisada', 'talos-regressao', 'temis-supervisora', 'zeus-fluxo']);
  for (const p of pastas) {
    const texto = await readFile(join('.agents/skills', p, 'SKILL.md'), 'utf8');
    const fm = frontmatter(texto);
    assert.ok(fm, `${p}: sem frontmatter`);
    assert.equal(fm.name, p);
    assert.ok(fm.description?.length > 40, `${p}: description curta demais`);
    // todo "npm run X" citado na skill existe no package.json
    for (const [, s] of texto.matchAll(/npm run (\w+)/g)) assert.ok(scripts[s], `${p}: script inexistente ${s}`);
  }
});

test('rules têm trigger válido e os campos que ele exige', async () => {
  for (const f of await readdir('.agents/rules')) {
    const fm = frontmatter(await readFile(join('.agents/rules', f), 'utf8'));
    assert.ok(['always_on', 'model_decision', 'glob', 'manual'].includes(fm?.trigger), `${f}: trigger inválido`);
    if (fm.trigger === 'model_decision') assert.ok(fm.description, `${f}: model_decision exige description`);
    if (fm.trigger === 'glob') assert.ok(fm.globs, `${f}: glob exige globs`);
  }
});

test('nenhum segredo no pacote', async () => {
  for (const dir of [...(await readdir('.agents/skills')).map(s => join('.agents/skills', s)), '.agents/rules']) {
    for (const f of await readdir(dir)) {
      const t = await readFile(join(dir, f), 'utf8');
      assert.ok(!/(TOKEN|KEY)=\S{6,}/.test(t), `${dir}/${f}: parece conter um segredo`);
    }
  }
});

test('perfis de ambiente (.env.empresa etc.) nunca vão para o Git; o exemplo vai', async () => {
  const { readFile } = await import('node:fs/promises');
  const g = (await readFile('.gitignore', 'utf8')).split(/\r?\n/);
  for (const linha of ['**/.env', '**/.env.*', '!**/.env.example', '!**/.env.*.example']) assert.ok(g.includes(linha), linha);
});
