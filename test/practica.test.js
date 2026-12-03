import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/core/analyze.js';
import { fromAnalysis, emptySketch, removeBond, evaluate } from '../src/core/sketch.js';
import { EJERCICIOS, otroEjercicio, leerObjetivo, verificarDibujo, verificarNombreDelDibujo } from '../src/core/practica.js';

const dibujo = (n) => {
  const r = fromAnalysis(analyze(n));
  assert.ok(r.ok, n);
  return r.state;
};

test('todos los ejercicios se pueden pedir, dibujar y nombrar de vuelta', () => {
  for (const n of EJERCICIOS) {
    assert.equal(leerObjetivo(n).ok, true, n);
    const s = dibujo(n);
    assert.equal(verificarDibujo(s, n).verdict, 'correcta', n);
    const ev = evaluate(s);
    assert.equal(ev.estado, 'valida', n);
    assert.ok(['correcta', 'correcta_con_avisos'].includes(verificarNombreDelDibujo(s, ev.nombre).verdict), n);
    assert.equal(analyze(ev.nombre).molecule.canonicalKey(), s.mol.canonicalKey(), n);
  }
});

test('otroEjercicio no repite el actual ni se sale de la lista', () => {
  for (const x of [0, 0.5, 0.999999]) {
    const n = otroEjercicio('propano', () => x);
    assert.ok(EJERCICIOS.includes(n) && n !== 'propano');
  }
});

test('dibuja este nombre: correcto, isómero, distinta, incompleto y vacío', () => {
  assert.equal(verificarDibujo(dibujo('2-propanol'), 'propan-2-ol').verdict, 'correcta');
  const iso = verificarDibujo(dibujo('1-propanol'), '2-propanol');
  assert.equal(iso.verdict, 'isomero');
  assert.match(iso.message, /1-propanol/);
  assert.doesNotMatch(iso.message, /2-propanol/);
  const otra = verificarDibujo(dibujo('etanol'), '2-propanol');
  assert.equal(otra.verdict, 'distinta');
  assert.doesNotMatch(otra.message, /C₃H₈O/);
  assert.equal(verificarDibujo(removeBond(dibujo('propano'), 0, 1).state, 'propano').verdict, 'incompleto');
  assert.equal(verificarDibujo(emptySketch(), 'propano').verdict, 'vacio');
});

test('no se puede pedir lo que no se puede dibujar', () => {
  for (const n of ['', 'abc', 'acetato de sodio', 'polietileno']) {
    assert.equal(leerObjetivo(n).ok, false, n);
    assert.equal(verificarDibujo(emptySketch(), n).verdict, 'sin_objetivo', n);
  }
});

test('nombra este dibujo', () => {
  const s = dibujo('2-propanol');
  assert.equal(verificarNombreDelDibujo(s, '2-propanol').verdict, 'correcta');
  assert.equal(verificarNombreDelDibujo(s, '1-propanol').verdict, 'isomero');
  assert.equal(verificarNombreDelDibujo(s, 'etanol').verdict, 'distinta');
  assert.equal(verificarNombreDelDibujo(s, 'zzz').verdict, 'no_se_entiende');
  assert.equal(verificarNombreDelDibujo(s, '').verdict, 'vacio');
  assert.equal(verificarNombreDelDibujo(emptySketch(), 'etanol').verdict, 'sin_estructura');
  assert.equal(verificarNombreDelDibujo(removeBond(s, 0, 1).state, 'etanol').verdict, 'sin_estructura');
});

test('modo práctica no revela la fórmula del dibujo ni repite ejercicio por nombre equivalente', () => {
  const v = verificarNombreDelDibujo(dibujo('2-metilbutano'), 'butano');
  assert.doesNotMatch(v.message, /C₅H₁₂/);
  for (let i = 0; i < 20; i++) assert.notEqual(otroEjercicio('metoxietano', () => i / 20), 'etil metil éter');
});

test('pista: dice qué cantidad falla sin revelar la estructura', async () => {
  const { pistaDibujo } = await import('../src/core/practica.js');
  assert.match(pistaDibujo(emptySketch(), '2-metilbutano'), /cadena más larga/);
  assert.match(pistaDibujo(dibujo('propano'), '2-metilbutano'), /faltan 2 carbonos/);
  assert.match(pistaDibujo(dibujo('2-metilbutano'), 'propano'), /sobran 2 carbonos/);
  assert.match(pistaDibujo(dibujo('propano'), '1-propanol'), /falta 1 oxígeno/);
  assert.match(pistaDibujo(dibujo('propano'), 'propeno'), /falta 1 enlace doble/);
  assert.match(pistaDibujo(dibujo('1-propanol'), '2-propanol'), /unidos de otra forma/);
  assert.match(pistaDibujo(dibujo('2-propanol'), 'propan-2-ol'), /Ya coincide/);
  assert.match(pistaDibujo(removeBond(dibujo('propano'), 0, 1).state, 'propano'), /piezas sueltas/);
  for (const n of ['2-metilbutano', 'etanol']) assert.doesNotMatch(pistaDibujo(dibujo('propano'), n), /metil|butano|etanol/);
});
