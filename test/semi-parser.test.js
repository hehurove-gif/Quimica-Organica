import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyze } from '../src/core/analyze.js';
import { semidesarrollada } from '../src/core/render.js';
import { parseSemi } from '../src/core/semi-parser.js';
import { nameMolecule } from '../src/core/namer.js';
import { Molecule } from '../src/core/molecule.js';
import { fromSmiles } from '../src/core/smiles.js';

const oro = JSON.parse(readFileSync(new URL('./oro.json', import.meta.url), 'utf8'));

function mismaMolecula(texto, mol, contexto = texto) {
  const r = parseSemi(texto);
  assert.ok(r.ok, `${contexto}: «${texto}» → ${r.ok ? '' : r.reason}`);
  assert.equal(r.molecule.canonicalKey(), mol.canonicalKey(), `${contexto}: «${texto}»`);
}

test('aceptación F5: lee lo que escribe semidesarrollada() para toda la tabla de oro', () => {
  let n = 0;
  for (const e of oro) {
    const a = analyze(e.nombre);
    if (a.status !== 'valido' || a.aromatic || a.molecule.atoms.some((x) => x.q) || a.notes.some((x) => x.type === 'polimero')) continue;
    for (const compress of [false, true]) mismaMolecula(semidesarrollada(a.molecule, a.chain, { compress }), a.molecule, e.nombre);
    n++;
  }
  assert.ok(n >= 100, `solo ${n}`);
});

test('propiedad: moléculas al azar con nombre → texto → la misma molécula', () => {
  let seed = 7;
  const azar = (k) => {
    seed = (seed * 48271) % 2147483647;
    return seed % k;
  };
  const els = ['C', 'C', 'C', 'C', 'C', 'C', 'O', 'O', 'N', 'Cl', 'Br', 'F'];
  let probadas = 0;
  for (let t = 0; t < 60000 && probadas < 1500; t++) {
    const m = new Molecule();
    m.addAtom('C');
    const size = 2 + azar(11);
    for (let k = 0; k < 40 && m.atoms.length < size; k++) {
      const from = azar(m.atoms.length);
      const el = els[azar(els.length)];
      const order = azar(6) === 0 ? 2 : azar(14) === 0 ? 3 : 1;
      const cap = { C: 4, O: 2, N: 3 }[el] ?? 1;
      if (m.implicitH(from) < order || cap < order) continue;
      m.addBond(from, m.addAtom(el), order);
    }
    const r = nameMolecule(m);
    if (!r.ok || !r.systematic || analyze(r.systematic).molecule?.canonicalKey() !== m.canonicalKey()) continue;
    for (const compress of [false, true]) mismaMolecula(semidesarrollada(m, r.chain, { compress }), m, r.systematic);
    probadas++;
  }
  assert.ok(probadas >= 500, `solo ${probadas}`);
});

test('formas habituales escritas a mano', () => {
  const casos = {
    'CH3-CH(CH3)-CH2-OH': 'CC(C)CO',
    'CH3CH2OH': 'CCO',
    'HO-CH2-CH2-OH': 'OCCO',
    'OHCH2CH3': 'CCO',
    'CH3CHOHCH3': 'CC(O)C',
    '(CH3)2CH-CH3': 'CC(C)C',
    '(CH3)3C-OH': 'CC(C)(C)O',
    'CH3-C(CH3)2-CH3': 'CC(C)(C)C',
    'CH2=CH2': 'C=C',
    'CH≡C-CH3': 'C#CC',
    'CH#CH': 'C#C',
    'CH3COOH': 'CC(=O)O',
    'CH3CO2H': 'CC(=O)O',
    'HCOOH': 'C(=O)O',
    'HCHO': 'C=O',
    'CH3-CHO': 'CC=O',
    'CH3CHO': 'CC=O',
    'CH2=O': 'C=O',
    'CH3COCH3': 'CC(=O)C',
    'CH3-C(=O)-CH3': 'CC(=O)C',
    'CH3COOCH2CH3': 'CC(=O)OCC',
    'HCOOCH3': 'C(=O)OC',
    'CH3OCH2CH3': 'COCC',
    'CH3NHCH3': 'CNC',
    'CH3-N(CH3)2': 'CN(C)C',
    'CH3CONH2': 'CC(=O)N',
    'CH3CONHCH3': 'CC(=O)NC',
    'CH3(CH2)4CH3': 'CCCCCC',
    'CH2Cl-CHBr2': 'ClCC(Br)Br',
    'HOCH2(CHOH)2CHO': 'OCC(O)C(O)C=O',
    'CF3-CH3': 'FC(F)(F)C',
    'CH4': 'C',
  };
  for (const [texto, smiles] of Object.entries(casos)) mismaMolecula(texto, fromSmiles(smiles));
});

test('rechaza lo que no cuadra y explica por qué, sin corregirlo', () => {
  const casos = [
    ['CH2-CH3', /escribiste 2 H.*corresponden 3 H/],
    ['CH3-CH3-CH3', /escribiste 3 H/],
    ['CH3=CH2', /5 enlaces|4 enlaces|como máximo|escribiste/],
    ['C2H6O', /fórmula molecular/],
    ['C6H5-CH3', /anillos|fórmula molecular/],
    ['CH3-', /falta un átomo/],
    ['CH3-CH(CH3-CH3', /paréntesis/],
    ['CH3)', /paréntesis/],
    ['CH3-Xx', /No reconozco/],
    ['CH3CHOCH3', /dos formas|escribiste/],
    ['⁻OOC–CH₃ Na⁺', /cargas/],
    ['–[CH₂–CH₂]ₙ–', /corchetes/],
    ['', /Escribe/],
    ['CH3COH', /se escribe CHO/],
    ['CH3-CH2-O-O-H', /H suelto/],
    ['(CH2)999', /subíndice/],
  ];
  for (const [texto, patron] of casos) {
    const r = parseSemi(texto);
    assert.equal(r.ok, false, `debió rechazar «${texto}»`);
    assert.match(r.reason, patron, texto);
  }
});

test('entradas basura no lanzan excepciones', () => {
  const alfabeto = ['C', 'H', 'O', 'N', 'l', 'B', 'r', '2', '3', '(', ')', '-', '=', '#', 'F', 'I', '0', 'x'];
  let seed = 3;
  for (let t = 0; t < 4000; t++) {
    let s = '';
    for (let k = 0; k < 1 + (t % 14); k++) {
      seed = (seed * 48271) % 2147483647;
      s += alfabeto[seed % alfabeto.length];
    }
    const r = parseSemi(s);
    if (r.ok) assert.deepEqual(r.molecule.validate(), [], s);
  }
});

test('amida N,N-disustituida escrita como la dibuja la app', () => {
  const a = analyze('N,N-dimetilmetanamida');
  mismaMolecula(semidesarrollada(a.molecule, a.chain), a.molecule);
  mismaMolecula('HCON(CH3)2', a.molecule);
});
