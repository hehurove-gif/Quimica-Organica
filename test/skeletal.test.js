// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { analyze } from '../src/core/analyze.js';
import { fromSmiles } from '../src/core/smiles.js';
import { nameMolecule } from '../src/core/namer.js';
import { renderSkeletal, supportsSkeletal } from '../src/core/skeletal.js';

/** @param {string} nombre */
function dibuja(nombre, opts = {}) {
  const r = analyze(nombre);
  assert.equal(r.status, 'valido', nombre);
  assert.ok(r.molecule && r.chain);
  return renderSkeletal(r.molecule, r.chain, opts);
}
const textos = (/** @type {string} */ svg) =>
  [...svg.matchAll(/<text x=[^>]*>(.*?)<\/text>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
const lineas = (/** @type {string} */ svg) => (svg.match(/<line /g) || []).length;

test('un alcano no lleva ninguna letra: solo líneas', () => {
  const svg = dibuja('2-metilbutano');
  assert.deepEqual(textos(svg), []);
  assert.equal(lineas(svg), 4);
});

test('enlaces dobles y triples son dos y tres líneas', () => {
  assert.equal(lineas(dibuja('2-buteno')), 4);
  assert.equal(lineas(dibuja('2-butino')), 5);
});

test('los heteroátomos se escriben con sus hidrógenos', () => {
  assert.deepEqual(textos(dibuja('2-propanol')), ['OH']);
  assert.deepEqual(textos(dibuja('etilamina')), ['H2N']);
  assert.deepEqual(textos(dibuja('2-propanamina')), ['NH2']);
  assert.deepEqual(textos(dibuja('2-bromopropano')), ['Br']);
  assert.deepEqual(textos(dibuja('propanona')), ['O']);
});

test('el oxígeno a la izquierda se escribe HO', () => {
  assert.deepEqual(textos(dibuja('1-propanol')), ['HO']);
});

test('metano: un carbono solo se escribe CH4 para que el dibujo no quede vacío', () => {
  assert.deepEqual(textos(dibuja('metano')), ['CH4']);
});

test('la numeración es opcional', () => {
  assert.ok(!dibuja('butano').includes('class="locant"'));
  assert.equal((dibuja('butano', { locants: true }).match(/class="locant"/g) || []).length, 4);
});

test('tabla de oro: un grupo por átomo, líneas según el orden de enlace, sin NaN', () => {
  const oro = JSON.parse(fs.readFileSync(new URL('./oro.json', import.meta.url), 'utf8'));
  const lista = Array.isArray(oro) ? oro : /** @type {any[]} */ (Object.values(oro).find(Array.isArray));
  assert.ok(lista.length >= 118);
  for (const e of lista) {
    const mol = fromSmiles(e.smiles);
    const r = nameMolecule(mol);
    assert.ok(r.ok && r.chain, e.nombre);
    const svg = renderSkeletal(mol, r.chain, { locants: true });
    assert.equal((svg.match(/data-atom=/g) || []).length, mol.atoms.length, e.nombre);
    assert.equal(lineas(svg), mol.bonds.reduce((s, b) => s + b.order, 0), e.nombre);
    assert.ok(!/NaN|Infinity|undefined/.test(svg), e.nombre);
    const letras = mol.atoms.length === 1 ? 1 : mol.atoms.filter((a) => a.el !== 'C').length;
    assert.equal(textos(svg).length, letras, e.nombre);
  }
});

test('la vista esquelética se niega donde perdería información', () => {
  for (const [nombre, esperado] of /** @type {[string, boolean][]} */ ([
    ['2-propanol', true], ['etanoato de metilo', true], ['acetato de sodio', false], ['tolueno', false],
    ['polietileno', false], ['poliestireno', false], ['politetrafluoroeteno', false],
  ])) {
    const r = analyze(nombre);
    assert.equal(r.status, 'valido', nombre);
    assert.equal(supportsSkeletal(r), esperado, nombre);
  }
});
