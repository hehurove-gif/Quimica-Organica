// @ts-check
/**
 * Práctica en el lienzo, en las dos direcciones: «dibuja este nombre» y «nombra este dibujo».
 * Las comparaciones son por grafo (clave canónica), nunca por el aspecto del dibujo.
 */
import { analyze } from './analyze.js';
import { compareName } from './construct.js';
import { evaluate, fromAnalysis } from './sketch.js';

/** Nombres que se pueden pedir; las pruebas comprueban que todos se pueden dibujar. */
export const EJERCICIOS = [
  'propano', '2-metilbutano', '2,2-dimetilpropano', '3-etilpentano', '1-buteno', '2-buteno',
  '2-metil-1,3-butadieno', '3-hexino', 'etanol', '2-propanol', '2-metil-2-propanol', '1,2-etanodiol',
  '2-cloropropano', '1-bromo-3-metilbutano', 'etil metil éter', 'propanal', '3-metilbutanal',
  'butanona', '3-pentanona', 'ácido etanoico', 'ácido 2-metilpropanoico', 'ácido 2-hidroxipropanoico',
  'etanoato de metilo', 'propanoato de etilo', '1-propanamina', 'N-metiletanamina', 'butanamida',
];

/**
 * Elige un ejercicio distinto del actual. @param {string} actual @param {() => number} [azar]
 */
export function otroEjercicio(actual, azar = Math.random) {
  const opciones = EJERCICIOS.filter((n) => n !== actual && analyze(n).names?.sistematico !== actual);
  return opciones[Math.floor(azar() * opciones.length) % opciones.length];
}

/**
 * ¿Se puede pedir al alumno que dibuje este nombre?
 * @param {string} text
 * @returns {{ ok: true, analysis: import('./analyze.js').Analysis } | { ok: false, reason: string }}
 */
export function leerObjetivo(text) {
  if (!text.trim()) return { ok: false, reason: 'Escribe un nombre o pide uno.' };
  const a = analyze(text);
  if (a.status !== 'valido' || !a.molecule) {
    return { ok: false, reason: a.errors.map((e) => e.message).join(' ') || 'No entiendo ese nombre.' };
  }
  const r = fromAnalysis(a);
  return r.ok ? { ok: true, analysis: a } : { ok: false, reason: r.reason };
}

/**
 * @typedef {{ verdict: 'vacio' | 'incompleto' | 'sin_objetivo' | 'correcta' | 'isomero' | 'distinta', message: string }} DrawVerdict
 */

/**
 * «Dibuja este nombre». El mensaje nunca revela la estructura pedida; sí dice qué es lo que
 * el alumno dibujó.
 * @param {import('./sketch.js').Sketch} s @param {string} target
 * @returns {DrawVerdict}
 */
export function verificarDibujo(s, target) {
  const t = leerObjetivo(target);
  if (!t.ok) return { verdict: 'sin_objetivo', message: t.reason };
  const ev = evaluate(s);
  if (ev.estado === 'vacio') return { verdict: 'vacio', message: 'Todavía no has dibujado nada.' };
  if (ev.estado === 'incompleta') return { verdict: 'incompleto', message: ev.mensaje };
  const pedida = /** @type {import('./molecule.js').Molecule} */ (t.analysis.molecule);
  const key = pedida.canonicalKey();
  if (key !== null && s.mol.canonicalKey() === key) {
    return { verdict: 'correcta', message: '¡Correcto! Tu dibujo corresponde a ese nombre.' };
  }
  const tuyo = ev.nombre ? ` Lo que dibujaste es «${ev.nombre}».` : '';
  return s.mol.formula() === pedida.formula()
    ? { verdict: 'isomero', message: `Tienes los átomos correctos, pero unidos de otra forma (es un isómero).${tuyo}` }
    : { verdict: 'distinta', message: `No coincide: tu dibujo es ${s.mol.formula()}. Revisa cuántos carbonos y qué grupos pide el nombre.${tuyo}` };
}

/**
 * «Nombra este dibujo».
 * @param {import('./sketch.js').Sketch} s @param {string} text
 * @returns {import('./construct.js').Verdict}
 */
export function verificarNombreDelDibujo(s, text) {
  const ev = evaluate(s);
  if (text.trim() && (ev.estado === 'vacio' || ev.estado === 'incompleta')) {
    return {
      verdict: 'sin_estructura', message: ev.mensaje || 'Primero dibuja una molécula.',
      student: null, notes: [], expected: null,
    };
  }
  return compareName(
    ev.estado === 'vacio' ? null : { molecule: s.mol, formula: s.mol.formula(), canonicalName: ev.nombre },
    text,
    undefined,
    true,
  );
}

const EL = /** @type {Record<string, [string, string]>} */ ({
  O: ['oxígeno', 'oxígenos'], N: ['nitrógeno', 'nitrógenos'], F: ['flúor', 'flúores'],
  Cl: ['cloro', 'cloros'], Br: ['bromo', 'bromos'], I: ['yodo', 'yodos'],
});

/**
 * Pista para «dibuja este nombre»: dice qué diferencia hay en cantidades (carbonos, otros átomos,
 * enlaces dobles y triples), sin decir la estructura ni dónde va cada cosa.
 * @param {import('./sketch.js').Sketch} s @param {string} target
 * @returns {string}
 */
export function pistaDibujo(s, target) {
  const t = leerObjetivo(target);
  if (!t.ok) return t.reason;
  const want = /** @type {import('./molecule.js').Molecule} */ (t.analysis.molecule);
  const have = s.mol;
  if (!have.atoms.length) return 'Empieza por la cadena más larga: el nombre dice cuántos carbonos tiene.';
  if (have.components().length > 1) return 'Tu dibujo tiene piezas sueltas: únelas arrastrando de un átomo a otro.';
  /** @type {string[]} */
  const faltas = [];
  /** @param {number} diff @param {string} uno @param {string} varios */
  const dif = (diff, uno, varios) => {
    if (diff > 0) faltas.push(`te ${diff === 1 ? 'falta' : 'faltan'} ${diff} ${diff === 1 ? uno : varios}`);
    if (diff < 0) faltas.push(`te ${-diff === 1 ? 'sobra' : 'sobran'} ${-diff} ${-diff === 1 ? uno : varios}`);
  };
  const count = (/** @type {import('./molecule.js').Molecule} */ m, /** @type {string} */ el) => m.atoms.filter((a) => a.el === el).length;
  dif(count(want, 'C') - count(have, 'C'), 'carbono', 'carbonos');
  for (const [el, [uno, varios]] of Object.entries(EL)) dif(count(want, el) - count(have, el), uno, varios);
  const orden = (/** @type {import('./molecule.js').Molecule} */ m, /** @type {number} */ o) => m.bonds.filter((b) => b.order === o).length;
  dif(orden(want, 2) - orden(have, 2), 'enlace doble', 'enlaces dobles');
  dif(orden(want, 3) - orden(have, 3), 'enlace triple', 'enlaces triples');
  if (faltas.length) return `${faltas.join('; ')}.`.replace(/^t/, 'T');
  const key = want.canonicalKey();
  if (key !== null && have.canonicalKey() === key) return '¡Ya coincide! Pulsa «Comprobar respuesta».';
  return 'Tienes los átomos y los enlaces correctos, pero unidos de otra forma: revisa cuál es la cadena más larga y dónde va cada rama o grupo.';
}
