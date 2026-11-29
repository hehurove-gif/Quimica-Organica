// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { analyze } from '../src/core/analyze.js';
import { layout } from '../src/core/render.js';
import { fromSmiles } from '../src/core/smiles.js';
import { nameMolecule } from '../src/core/namer.js';

const L = 40;

/** Átomos que deben dibujarse en línea recta: sp (un triple enlace o dos dobles). */
function lineales(/** @type {import('../src/core/molecule.js').Molecule} */ mol) {
  return mol.atoms.filter((a) => {
    const n = mol.neighbors(a.id);
    return n.length === 2 && (n.some((x) => x.order === 3) || n.every((x) => x.order === 2));
  });
}

/** @param {{x:number,y:number}} v @param {{x:number,y:number}} a @param {{x:number,y:number}} b */
function angulo(v, a, b) {
  const u = [a.x - v.x, a.y - v.y];
  const w = [b.x - v.x, b.y - v.y];
  const cos = (u[0] * w[0] + u[1] * w[1]) / Math.hypot(u[0], u[1]) / Math.hypot(w[0], w[1]);
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

/** @param {import('../src/core/molecule.js').Molecule} mol @param {number[]} chain @param {string} etiqueta */
function revisaRectos(mol, chain, etiqueta) {
  const pos = layout(mol, chain, L);
  for (const a of lineales(mol)) {
    const [x, y] = mol.neighbors(a.id).map((n) => /** @type {{x:number,y:number}} */ (pos.get(n.id)));
    const g = angulo(/** @type {{x:number,y:number}} */ (pos.get(a.id)), x, y);
    assert.ok(Math.abs(g - 180) < 0.5, `${etiqueta}: átomo ${a.id} a ${g.toFixed(0)}°`);
  }
}

for (const nombre of [
  '3-hexino', '1-propino', '2-butino', '1-bromo-1-propino', '1,3-butadiino', '1,2-butadieno', '2,3-pentadieno',
  '2-butin-1-ol', '4-metil-2-pentino', '5,5-dimetil-2-hexino', '1-bromo-2-butino',
]) {
  test(`enlaces lineales a 180°: ${nombre}`, (t) => {
    const r = analyze(nombre);
    if (r.status !== 'valido') return t.skip(`el núcleo no lee ${nombre}`);
    assert.ok(r.molecule && r.chain);
    revisaRectos(r.molecule, r.chain, nombre);
  });
}

test('tabla de oro: enlaces lineales a 180° y sin átomos encimados', () => {
  const oro = JSON.parse(fs.readFileSync(new URL('./oro.json', import.meta.url), 'utf8'));
  const lista = Array.isArray(oro) ? oro : /** @type {any[]} */ (Object.values(oro).find(Array.isArray));
  for (const e of lista) {
    const mol = fromSmiles(e.smiles);
    const r = nameMolecule(mol);
    assert.ok(r.ok && r.chain, e.nombre);
    revisaRectos(mol, r.chain, e.nombre);
    const pts = [...layout(mol, r.chain, L).values()];
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        assert.ok(Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) >= 0.55 * L, `${e.nombre}: átomos encimados`);
      }
    }
  }
});
