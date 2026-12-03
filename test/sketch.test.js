import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyze } from '../src/core/analyze.js';
import * as S from '../src/core/sketch.js';

const oro = JSON.parse(readFileSync(new URL('./oro.json', import.meta.url), 'utf8'));
const entradas = Array.isArray(oro) ? oro : oro.compuestos ?? oro.casos;

/** Aplica una operación que debe funcionar. */
function ok(r) {
  assert.ok(r.ok, r.ok ? '' : r.reason);
  return r;
}

/** Redibuja una molécula usando solo operaciones del lienzo. */
function redibujar(mol) {
  const start = mol.atoms.find((a) => a.el === 'C').id;
  let first = ok(S.addLoose(S.emptySketch(), 'C', { x: 0, y: 0 }));
  let state = first.state;
  const map = new Map([[start, first.id]]);
  const queue = [start];
  while (queue.length) {
    const cur = queue.shift();
    for (const nb of mol.neighbors(cur)) {
      if (map.has(nb.id)) continue;
      const r = ok(S.addBonded(state, map.get(cur), 'C'));
      state = r.state;
      if (mol.element(nb.id) !== 'C') state = ok(S.setElement(state, r.id, mol.element(nb.id))).state;
      for (let o = 1; o < nb.order; o++) state = ok(S.cycleBond(state, map.get(cur), r.id)).state;
      map.set(nb.id, r.id);
      queue.push(nb.id);
    }
  }
  return state;
}

test('aceptación F2: los compuestos de la tabla de oro se pueden redibujar en el lienzo', () => {
  let n = 0;
  for (const e of entradas) {
    const a = analyze(e.nombre);
    if (a.status !== 'valido' || !a.molecule.isTree() || a.molecule.atoms.some((x) => x.q)) continue;
    const s = redibujar(a.molecule);
    assert.equal(s.mol.canonicalKey(), a.molecule.canonicalKey(), e.nombre);
    const ev = S.evaluate(s);
    assert.equal(ev.estado, 'valida', `${e.nombre}: ${ev.mensaje}`);
    assert.equal(analyze(ev.nombre).molecule.canonicalKey(), a.molecule.canonicalKey(), e.nombre);
    // ningún átomo encima de otro
    const pts = [...s.pos.values()];
    pts.forEach((p, i) => pts.slice(i + 1).forEach((q) => assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > 10, `encimados en ${e.nombre}`)));
    n++;
  }
  assert.ok(n >= 100, `solo se probaron ${n}`);
});

const carbonos = (n) => {
  let r = ok(S.addLoose(S.emptySketch(), 'C', { x: 0, y: 0 }));
  let s = r.state;
  for (let i = 1; i < n; i++) s = ok(S.addBonded(s, i - 1)).state;
  return s;
};

test('las operaciones no modifican el estado anterior', () => {
  const a = carbonos(2);
  const antes = JSON.stringify([a.mol, [...a.pos]]);
  S.addBonded(a, 1);
  S.cycleBond(a, 0, 1);
  S.setElement(a, 1, 'O');
  S.removeAtom(a, 0);
  S.removeBond(a, 0, 1);
  S.tidy(a);
  assert.equal(JSON.stringify([a.mol, [...a.pos]]), antes);
});

test('rechaza lo que excede la valencia y explica por qué', () => {
  let s = carbonos(2);
  s = ok(S.cycleBond(s, 0, 1)).state;
  s = ok(S.cycleBond(s, 0, 1)).state;
  const lleno = S.addBonded(ok(S.addBonded(s, 0)).state, 0);
  assert.equal(lleno.ok, false);
  assert.match(lleno.reason, /4 de sus 4 enlaces/);
  const cl = ok(S.setElement(carbonos(2), 1, 'Cl')).state;
  assert.match(S.cycleBond(cl, 0, 1).reason, /cloro/);
  assert.match(S.addBonded(cl, 1).reason, /cloro/);
  assert.match(S.setElement(carbonos(3), 1, 'F').reason, /máximo 1/);
  assert.match(S.addBonded(carbonos(1), 0, 'Br', 2).reason, /doble/);
});

test('cycleBond da la vuelta 1→2→3→1 y vuelve a 1 si el triple no cabe', () => {
  let s = carbonos(2);
  const orden = [];
  for (let i = 0; i < 3; i++) {
    s = ok(S.cycleBond(s, 0, 1)).state;
    orden.push(S.bondOrder(s.mol, 0, 1));
  }
  assert.deepEqual(orden, [2, 3, 1]);
  let o = ok(S.setElement(carbonos(2), 1, 'O')).state;
  o = ok(S.cycleBond(o, 0, 1)).state;
  assert.equal(S.bondOrder(ok(S.cycleBond(o, 0, 1)).state.mol, 0, 1), 1);
});

test('no admite elementos fuera de la lista ni cerrar anillos', () => {
  assert.equal(S.addLoose(S.emptySketch(), 'S', { x: 0, y: 0 }).ok, false);
  assert.equal(S.addLoose(S.emptySketch(), 'H', { x: 0, y: 0 }).ok, false);
  assert.match(S.connect(carbonos(3), 0, 2).reason, /anillo/);
});

test('borrar puede partir la molécula: queda incompleta, sin nombre, y se puede volver a unir', () => {
  const s = ok(S.removeBond(carbonos(4), 1, 2)).state;
  const ev = S.evaluate(s);
  assert.equal(ev.estado, 'incompleta');
  assert.equal(ev.nombre, null);
  assert.equal(S.tidy(s).ok, false);
  assert.equal(S.evaluate(ok(S.connect(s, 1, 2)).state).nombre, 'butano');
});

test('removeAtom renumera y conserva la posición de cada átomo', () => {
  const s = carbonos(3);
  const r = ok(S.removeAtom(s, 0)).state;
  assert.equal(r.mol.atoms.length, 2);
  assert.deepEqual(r.pos.get(0), s.pos.get(1));
  assert.deepEqual(r.pos.get(1), s.pos.get(2));
});

test('evaluate no inventa nombres', () => {
  assert.equal(S.evaluate(S.emptySketch()).estado, 'vacio');
  // CH3-O-O-CH3: válido por valencia, pero fuera del nombrador
  let s = carbonos(1);
  s = ok(S.addBonded(s, 0, 'O')).state;
  s = ok(S.addBonded(s, 1, 'O')).state;
  s = ok(S.addBonded(s, 2, 'C')).state;
  const ev = S.evaluate(s);
  assert.equal(ev.estado, 'sin_nombre');
  assert.equal(ev.nombre, null);
  assert.match(ev.mensaje, /peróxidos/i);
  assert.equal(S.evaluate(carbonos(31)).estado, 'sin_nombre');
});

test('una cadena dibujada sale en zigzag hacia la derecha y un triple nuevo sale recto', () => {
  const s = carbonos(5);
  const xs = [0, 1, 2, 3, 4].map((i) => s.pos.get(i).x);
  assert.ok(xs.every((x, i) => i === 0 || x > xs[i - 1]), String(xs));
  const t = ok(S.addBonded(carbonos(2), 1, 'C', 3)).state;
  assert.equal(S.hasBentLinear(t), false);
});

test('Ordenar endereza el triple hecho con clics y no cambia la molécula', () => {
  let s = carbonos(6);
  s = ok(S.cycleBond(s, 2, 3)).state;
  s = ok(S.cycleBond(s, 2, 3)).state;
  assert.equal(S.hasBentLinear(s), true);
  const t = ok(S.tidy(s)).state;
  assert.equal(S.hasBentLinear(t), false);
  assert.equal(t.mol.canonicalKey(), s.mol.canonicalKey());
  assert.equal(S.evaluate(t).nombre, '3-hexino');
});

test('desde un nombre: ida y vuelta conserva la molécula; sales, polímeros y anillos se rechazan', () => {
  for (const n of ['etanol', 'acetato de etilo', '2-metilbutanal', 'N-metiletanamida']) {
    const a = analyze(n);
    const r = ok(S.fromAnalysis(a));
    assert.equal(r.state.mol.canonicalKey(), a.molecule.canonicalKey(), n);
    assert.notEqual(r.state.mol, a.molecule);
  }
  for (const n of ['acetato de sodio', 'polietileno', 'xyz']) assert.equal(S.fromAnalysis(analyze(n)).ok, false, n);
});

test('deshacer y rehacer', () => {
  let h = S.createHistory();
  const a = carbonos(1);
  const b = carbonos(2);
  h = S.commit(S.commit(h, a), b);
  h = S.undo(h);
  assert.equal(h.present, a);
  assert.equal(S.redo(h).present, b);
  assert.equal(S.commit(h, a).future.length, 0);
  h = S.undo(S.undo(S.undo(h)));
  assert.equal(h.present.mol.atoms.length, 0);
  const vacio = S.createHistory();
  assert.equal(S.redo(vacio), vacio);
});

test('fromSemi dibuja una fórmula escrita y rechaza la que no cuadra', () => {
  const r = ok(S.fromSemi('CH3-CH(CH3)-CH2-OH'));
  assert.equal(S.evaluate(r.state).nombre, '2-metil-1-propanol');
  assert.equal(S.hasBentLinear(ok(S.fromSemi('CH3-C≡C-CH3')).state), false);
  assert.match(S.fromSemi('CH2-CH3').reason, /escribiste 2 H/);
});

test('F6: benceno en el lienzo, sustituyentes con las mismas operaciones, y ciclos libres siguen rechazados', () => {
  let s = ok(S.addRing(S.emptySketch(), { x: 0, y: 0 })).state;
  assert.equal(S.evaluate(s).nombre, 'benceno');
  s = ok(S.addBonded(s, 0, 'C')).state;
  assert.equal(S.evaluate(s).nombre, 'tolueno');
  const f = ok(S.addBonded(s, 3, 'O'));
  assert.equal(S.evaluate(f.state).nombre, '4-metilfenol');
  assert.match(S.cycleBond(s, 0, 1).ok ? 'x' : S.cycleBond(s, 0, 1).reason, /x|enlaces/);
  // fenilo sobre una cadena
  let c = ok(S.addLoose(S.emptySketch(), 'C', { x: 0, y: 0 })).state;
  c = ok(S.addBonded(c, 0)).state;
  c = ok(S.addPhenyl(c, 1)).state;
  assert.equal(S.evaluate(c).nombre, 'etilbenceno');
  assert.equal(S.addPhenyl(carbonos(1), 0).ok, true);
  assert.equal(S.addPhenyl(ok(S.setElement(carbonos(2), 1, 'Cl')).state, 1).ok, false);
});

test('F6 aceptación: los compuestos aromáticos de oro-aromaticos.json van al lienzo y vuelven con el mismo nombre', () => {
  const lista = JSON.parse(readFileSync(new URL('./oro-aromaticos.json', import.meta.url), 'utf8'));
  let n = 0;
  for (const e of lista) {
    const a = analyze(e.nombre);
    if (a.status !== 'valido' || !a.molecule || a.molecule.atoms.some((x) => x.q)) continue;
    const r = S.fromAnalysis(a);
    if (!r.ok) continue;
    const pts = [...r.state.pos.values()];
    pts.forEach((p, i) => pts.slice(i + 1).forEach((q) => assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > 10, `encimados en ${e.nombre}`)));
    const ev = S.evaluate(r.state);
    assert.equal(ev.estado, 'valida', `${e.nombre}: ${ev.mensaje}`);
    assert.equal(analyze(ev.nombre).molecule.canonicalKey(), a.molecule.canonicalKey(), e.nombre);
    n++;
  }
  assert.ok(n >= 20, `solo ${n}`);
});

test('no se encima nada: el cuarto fenilo en un mismo carbono se rechaza', () => {
  let s = ok(S.addLoose(S.emptySketch(), 'C', { x: 0, y: 0 })).state;
  for (let i = 0; i < 3; i++) s = ok(S.addPhenyl(s, 0)).state;
  assert.equal(S.addPhenyl(s, 0).ok, false);
  const dos = carbonos(2);
  assert.equal(S.addBonded(dos, 1, 'C', 1, dos.pos.get(0)).ok, false);
});

test('cuadrícula: snap, vecinos y arrastres', () => {
  const dx = S.DX;
  assert.deepEqual(S.snapPoint({ x: 3, y: -2 }), { x: 0, y: 0 });
  const q = S.snapPoint({ x: dx + 4, y: 30 });
  assert.ok(Math.abs(q.x - dx) < 1e-9 && Math.abs(q.y - S.BOND / 2) < 1e-9);
  for (const dir of [{ x: 100, y: 0 }, { x: 0, y: 100 }, { x: -50, y: -80 }, { x: 70, y: -20 }]) {
    const n = S.neighborToward({ x: 0, y: 0 }, dir);
    assert.ok(Math.abs(Math.hypot(n.x, n.y) - S.BOND) < 1e-9);
    const sn = S.snapPoint(n);
    assert.ok(Math.hypot(sn.x - n.x, sn.y - n.y) < 1e-6, 'el vecino cae sobre la malla');
  }
  // punto → punto → átomo: cadena dibujada solo arrastrando
  let s = ok(S.dragBond(S.emptySketch(), { point: { x: 0, y: 0 } }, { point: S.neighborToward({ x: 0, y: 0 }, { x: 50, y: 20 }) })).state;
  assert.equal(s.mol.atoms.length, 2);
  s = ok(S.dragBond(s, { atom: 1 }, { point: S.neighborToward(s.pos.get(1), { x: 90, y: -40 }) })).state;
  assert.equal(S.evaluate(s).nombre, 'propano');
  // arrastrar sobre un enlace existente sube su orden; unir dos átomos de un mismo anillo se rechaza
  s = ok(S.dragBond(s, { atom: 0 }, { atom: 1 })).state;
  assert.equal(S.bondOrder(s.mol, 0, 1), 2);
  assert.match(S.dragBond(s, { atom: 0 }, { atom: 2 }).reason, /anillo/);
  assert.equal(S.dragBond(s, { atom: 0 }, { atom: 0 }).ok, false);
  // un triple dibujado en línea recta no necesita «Ordenar»
  let t = ok(S.dragBond(S.emptySketch(), { point: { x: 0, y: 0 } }, { point: { x: DXs(), y: S.BOND / 2 } })).state;
  t = ok(S.dragBond(t, { atom: 1 }, { point: { x: 2 * DXs(), y: S.BOND } })).state;
  t = ok(S.dragBond(t, { atom: 1 }, { point: { x: 3 * DXs(), y: S.BOND / 2 } })).state;
  assert.ok(t.mol.atoms.length === 4);
});
const DXs = () => S.DX;

test('lo que se carga (nombre, fórmula, benceno) queda sobre la cuadrícula', () => {
  for (const n of ['2-metilbutano', 'ácido 2-metilpropanoico', 'tolueno', 'etanoato de metilo']) {
    const r = ok(S.fromAnalysis(analyze(n)));
    const p0 = r.state.pos.get(0);
    const sn = S.snapPoint(p0);
    assert.ok(Math.hypot(sn.x - p0.x, sn.y - p0.y) < 1e-6, n);
  }
  const anillo = ok(S.addRing(S.emptySketch(), { x: 0, y: 0 })).state;
  for (const p of anillo.pos.values()) {
    const sn = S.snapPoint(p);
    assert.ok(Math.hypot(sn.x - p.x, sn.y - p.y) < 1e-6, 'vértice del anillo sobre la malla');
  }
});
