// @ts-check
/**
 * Lienzo de dibujo: estado puro (molécula + posiciones) y operaciones de edición, sin DOM.
 * Cada operación devuelve un estado nuevo (nunca modifica el recibido) o el motivo por el que
 * no se puede hacer. La química vive en `Molecule`; las posiciones solo sirven para dibujar.
 *
 * Se trabaja directo con el grafo (no se pasa por SMILES).
 */
import { Molecule, VALENCE } from './molecule.js';
import { layout, isLinear, semidesarrollada } from './render.js';
import { nameMolecule } from './namer.js';
import { analyze } from './analyze.js';
import { parseSemi } from './semi-parser.js';
import { nameAromatic } from './aromatic.js';

/**
 * @typedef {{ x: number, y: number }} Pt
 * @typedef {{ mol: Molecule, pos: Map<number, Pt> }} Sketch
 * @typedef {{ ok: true, state: Sketch, id?: number } | { ok: false, reason: string }} Result
 */

/** Largo de enlace del lienzo (mismo que la fórmula esquelética). */
export const BOND = 56;
/** Elementos que se pueden dibujar. El hidrógeno es implícito. */
export const ELEMENTS = ['C', 'O', 'N', 'F', 'Cl', 'Br', 'I'];
/** A partir de aquí no se nombra: el tiempo del nombrador crece muy rápido (53 átomos ≈ 2 s). */
export const MAX_ATOMS_NAME = 30;
/** Tope de átomos en el lienzo. */
export const MAX_ATOMS = 60;

const NOMBRES_EL = /** @type {Record<string, string>} */ ({
  C: 'carbono', O: 'oxígeno', N: 'nitrógeno', F: 'flúor', Cl: 'cloro', Br: 'bromo', I: 'yodo',
});
const ENLACE = ['', 'sencillo', 'doble', 'triple'];

/** @returns {Sketch} */
export function emptySketch() {
  return { mol: new Molecule(), pos: new Map() };
}

/** @param {Sketch} s @returns {Sketch} */
function copy(s) {
  return { mol: s.mol.clone(), pos: new Map([...s.pos].map(([k, v]) => [k, { ...v }])) };
}

/** @param {string} reason @returns {Result} */
const no = (reason) => ({ ok: false, reason });
/** @param {Sketch} state @param {number} [id] @returns {Result} */
const yes = (state, id) => (id === undefined ? { ok: true, state } : { ok: true, state, id });

/** @param {Sketch} s @param {number} id */
const exists = (s, id) => Number.isInteger(id) && id >= 0 && id < s.mol.atoms.length;

/** @param {string} el */
const elementError = (el) => (ELEMENTS.includes(el) ? null : `El elemento «${el}» no se puede dibujar en el lienzo.`);

/** @param {Molecule} mol @param {number} id */
function fullReason(mol, id) {
  const el = mol.element(id);
  const v = /** @type {number} */ (mol.valenceOf(id));
  return `El ${NOMBRES_EL[el] ?? el} ya usa ${mol.bondSum(id)} de sus ${v} enlaces: no le cabe otro.`;
}

/** @param {number} a @param {number} b */
const angDist = (a, b) => {
  const d = Math.abs(a - b) % (Math.PI * 2);
  return d > Math.PI ? Math.PI * 2 - d : d;
};

/** @param {Sketch} s @param {Pt} p distancia al átomo más cercano */
function clearance(s, p) {
  let d = Infinity;
  for (const q of s.pos.values()) d = Math.min(d, Math.hypot(p.x - q.x, p.y - q.y));
  return d;
}

/**
 * Posición libre para un átomo nuevo unido a `from`: zigzag a 120°, en línea recta si el
 * carbono queda lineal (triple o dos dobles) y, con varios vecinos, en el hueco más grande.
 * @param {Sketch} s @param {number} from @param {number} order
 * @returns {Pt}
 */
export function freePosition(s, from, order = 1) {
  const o = /** @type {Pt} */ (s.pos.get(from));
  const nbs = s.mol.neighbors(from).filter((n) => s.pos.has(n.id));
  const taken = nbs.map((n) => {
    const q = /** @type {Pt} */ (s.pos.get(n.id));
    return Math.atan2(q.y - o.y, q.x - o.x);
  });
  const deg = Math.PI / 180;
  /** @type {number} */
  let base;
  const at = (/** @type {number} */ a, len = BOND) => ({ x: o.x + Math.cos(a) * len, y: o.y + Math.sin(a) * len });
  if (taken.length === 0) {
    base = -30 * deg;
  } else if (taken.length === 1) {
    const linear = order === 3 || nbs[0].order === 3 || (order === 2 && nbs[0].order === 2);
    if (linear) base = taken[0] + Math.PI;
    else {
      // de las dos opciones a 120°, la más despejada; si empatan, la que va hacia la derecha
      const [p, q] = [taken[0] + 120 * deg, taken[0] - 120 * deg];
      const score = (/** @type {number} */ a) => Math.min(clearance(s, at(a)), BOND) + Math.cos(a) * 0.5;
      base = score(p) >= score(q) ? p : q;
    }
  } else {
    const sorted = [...taken].sort((a, b) => a - b);
    let gap = -1;
    base = 0;
    sorted.forEach((a, i) => {
      const next = i + 1 < sorted.length ? sorted[i + 1] : sorted[0] + Math.PI * 2;
      if (next - a > gap + 1e-6) {
        gap = next - a;
        base = a + (next - a) / 2;
      }
    });
  }
  for (const len of [BOND, BOND * 1.5, BOND * 2]) {
    for (const turn of [0, 30, -30, 60, -60, 90, -90]) {
      const a = base + turn * deg;
      const p = at(a, len);
      if (clearance(s, p) > BOND * 0.6 && taken.every((t) => angDist(a, t) > 20 * deg)) return p;
    }
  }
  return at(base, BOND * 2.5);
}

/**
 * Átomo suelto (el primero de un dibujo, o el comienzo de otro fragmento).
 * @param {Sketch} s @param {string} el @param {Pt} point
 * @returns {Result}
 */
export function addLoose(s, el, point) {
  const bad = elementError(el);
  if (bad) return no(bad);
  if (s.mol.atoms.length >= MAX_ATOMS) return no(`El lienzo admite como máximo ${MAX_ATOMS} átomos.`);
  const out = copy(s);
  const id = out.mol.addAtom(el);
  out.pos.set(id, { x: point.x, y: point.y });
  return yes(out, id);
}

/**
 * Átomo nuevo unido a `from`.
 * @param {Sketch} s @param {number} from @param {string} [el] @param {1 | 2 | 3} [order] @param {Pt} [point]
 * @returns {Result}
 */
export function addBonded(s, from, el = 'C', order = 1, point) {
  const bad = elementError(el);
  if (bad) return no(bad);
  if (!exists(s, from)) return no('Ese átomo ya no existe.');
  if (s.mol.atoms.length >= MAX_ATOMS) return no(`El lienzo admite como máximo ${MAX_ATOMS} átomos.`);
  if (s.mol.implicitH(from) < order) return no(fullReason(s.mol, from));
  if (VALENCE[el] < order) return no(`El ${NOMBRES_EL[el]} no puede formar un enlace ${ENLACE[order]}.`);
  const p = point ?? freePosition(s, from, order);
  if (clearance(s, p) < BOND * 0.5) return no('No hay sitio libre alrededor de ese átomo: usa «Ordenar» o borra algo.');
  const out = copy(s);
  const id = out.mol.addAtom(el);
  out.pos.set(id, { x: p.x, y: p.y });
  out.mol.addBond(from, id, order);
  return yes(out, id);
}

/** Seis carbonos en hexágono, con dobles enlaces alternos (Kekulé). Devuelve los ids del anillo. @param {Sketch} out @param {Pt} c @param {number} [rot] @returns {number[]} */
function putRing(out, c, rot = Math.PI / 6) {
  const ids = [];
  for (let i = 0; i < 6; i++) {
    const a = rot + (Math.PI / 3) * i;
    const id = out.mol.addAtom('C');
    out.pos.set(id, { x: c.x + Math.cos(a) * BOND, y: c.y + Math.sin(a) * BOND });
    ids.push(id);
  }
  for (let i = 0; i < 6; i++) out.mol.addBond(ids[i], ids[(i + 1) % 6], i % 2 === 0 ? 2 : 1);
  return ids;
}

/**
 * Anillo de benceno suelto centrado en `point`.
 * @param {Sketch} s @param {Pt} point @returns {Result}
 */
export function addRing(s, point) {
  if (s.mol.atoms.length + 6 > MAX_ATOMS) return no(`El lienzo admite como máximo ${MAX_ATOMS} átomos.`);
  const out = copy(s);
  const ids = putRing(out, point);
  return yes(out, ids[0]);
}

/**
 * Fenilo (anillo de benceno) unido por un enlace sencillo a `from`.
 * @param {Sketch} s @param {number} from @returns {Result}
 */
export function addPhenyl(s, from) {
  if (!exists(s, from)) return no('Ese átomo ya no existe.');
  if (s.mol.atoms.length + 6 > MAX_ATOMS) return no(`El lienzo admite como máximo ${MAX_ATOMS} átomos.`);
  if (s.mol.implicitH(from) < 1) return no(fullReason(s.mol, from));
  const p = freePosition(s, from, 1);
  const o = /** @type {Pt} */ (s.pos.get(from));
  const ang = Math.atan2(p.y - o.y, p.x - o.x);
  const centre = { x: o.x + Math.cos(ang) * BOND * 2, y: o.y + Math.sin(ang) * BOND * 2 };
  if (clearance(s, centre) < BOND * 1.4) return no('No hay sitio libre alrededor de ese átomo para el anillo.');
  const out = copy(s);
  // el vértice más cercano al átomo de origen va primero
  const ids = putRing(out, centre, ang + Math.PI);
  out.mol.addBond(from, ids[0], 1);
  return yes(out, ids[0]);
}

/* ───────────── Cuadrícula (los enlaces se dibujan sobre una malla triangular) ───────────── */

/** Separación horizontal entre columnas de la cuadrícula. */
export const DX = BOND * Math.cos(Math.PI / 6);
/** Direcciones de enlace: 30°, 90°, 150°… (los zigzag y los enlaces verticales). */
const DIRECCIONES = [30, 90, 150, 210, 270, 330].map((g) => (g * Math.PI) / 180);

/** Punto de la cuadrícula más cercano. @param {Pt} p @returns {Pt} */
export function snapPoint(p) {
  const i0 = Math.round(p.x / DX);
  /** @type {Pt} */
  let best = { x: i0 * DX, y: 0 };
  let bestD = Infinity;
  for (let i = i0 - 1; i <= i0 + 1; i++) {
    const off = Math.abs(i % 2) === 1 ? BOND / 2 : 0;
    const j = Math.round((p.y - off) / BOND);
    const q = { x: i * DX, y: j * BOND + off };
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d < bestD) {
      bestD = d;
      best = q;
    }
  }
  return best;
}

/**
 * Hacia dónde apunta un arrastre que sale de `from`: uno de los seis vecinos de la malla.
 * @param {Pt} from @param {Pt} p @returns {Pt}
 */
export function neighborToward(from, p) {
  const a = Math.atan2(p.y - from.y, p.x - from.x);
  const dir = DIRECCIONES.reduce((m, d) => (angDist(d, a) < angDist(m, a) ? d : m));
  return { x: from.x + Math.cos(dir) * BOND, y: from.y + Math.sin(dir) * BOND };
}

/** @typedef {{ atom: number } | { point: Pt }} Ref */

/** @param {Pt} a @param {Pt} b */
const same = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < 1;

/**
 * Arrastre de un punto o átomo a otro. Hace lo que el alumno espera:
 *  átomo → punto libre: carbono nuevo unido; átomo → átomo: enlaza o sube el orden del enlace;
 *  punto → punto: dos carbonos unidos; punto → átomo: carbono nuevo unido a ese átomo.
 * @param {Sketch} s @param {Ref} start @param {Ref} end
 * @returns {Result}
 */
export function dragBond(s, start, end) {
  if ('atom' in start) {
    if ('atom' in end) {
      if (start.atom === end.atom) return no('Arrastra hasta otro punto para dibujar un enlace.');
      return bondOrder(s.mol, start.atom, end.atom) ? cycleBond(s, start.atom, end.atom) : connect(s, start.atom, end.atom);
    }
    return addBonded(s, start.atom, 'C', 1, end.point);
  }
  if ('atom' in end) return addBonded(s, end.atom, 'C', 1, start.point);
  if (same(start.point, end.point)) return no('Arrastra hasta otro punto para dibujar un enlace.');
  const first = addLoose(s, 'C', start.point);
  if (!first.ok) return first;
  return addBonded(first.state, /** @type {number} */ (first.id), 'C', 1, end.point);
}

/** Orden actual del enlace a–b (0 si no hay). @param {Molecule} mol @param {number} a @param {number} b */
export function bondOrder(mol, a, b) {
  return mol.neighbors(a).find((n) => n.id === b)?.order ?? 0;
}

/**
 * Cambia el orden de un enlace que ya existe.
 * @param {Sketch} s @param {number} a @param {number} b @param {1 | 2 | 3} order
 * @returns {Result}
 */
export function setOrder(s, a, b, order) {
  if (!exists(s, a) || !exists(s, b)) return no('Ese enlace ya no existe.');
  const now = bondOrder(s.mol, a, b);
  if (!now) return no('Esos átomos no están enlazados.');
  for (const id of [a, b]) {
    if (s.mol.implicitH(id) < order - now) return no(fullReason(s.mol, id));
  }
  const out = copy(s);
  out.mol.setBond(a, b, order);
  return yes(out);
}

/**
 * Sencillo → doble → triple → sencillo. Si el siguiente no cabe, vuelve a sencillo; si ya era
 * sencillo y no cabe un doble, explica por qué.
 * @param {Sketch} s @param {number} a @param {number} b
 * @returns {Result}
 */
export function cycleBond(s, a, b) {
  const now = bondOrder(s.mol, a, b);
  if (!now) return no('Esos átomos no están enlazados.');
  if (now < 3) {
    const up = setOrder(s, a, b, /** @type {2 | 3} */ (now + 1));
    if (up.ok || now === 1) return up;
  }
  return setOrder(s, a, b, 1);
}

/**
 * Une dos átomos que ya existen. Solo para juntar piezas separadas: cerrar un ciclo no se
 * admite (el nombrador no trabaja con anillos libres).
 * @param {Sketch} s @param {number} a @param {number} b
 * @returns {Result}
 */
export function connect(s, a, b) {
  if (!exists(s, a) || !exists(s, b) || a === b) return no('Elige dos átomos distintos.');
  if (bondOrder(s.mol, a, b)) return no('Esos átomos ya están enlazados.');
  if (s.mol.components().some((c) => c.includes(a) && c.includes(b))) {
    return no('Eso cerraría un anillo, y los anillos libres todavía no están soportados.');
  }
  for (const id of [a, b]) if (s.mol.implicitH(id) < 1) return no(fullReason(s.mol, id));
  const out = copy(s);
  out.mol.addBond(a, b, 1);
  return yes(out);
}

/**
 * @param {Sketch} s @param {number} id @param {string} el
 * @returns {Result}
 */
export function setElement(s, id, el) {
  const bad = elementError(el);
  if (bad) return no(bad);
  if (!exists(s, id)) return no('Ese átomo ya no existe.');
  if (s.mol.element(id) === el) return no(`Ese átomo ya es ${NOMBRES_EL[el]}.`);
  const used = s.mol.bondSum(id);
  if (used > VALENCE[el]) {
    return no(`Ese átomo tiene ${used} enlaces y el ${NOMBRES_EL[el]} admite como máximo ${VALENCE[el]}.`);
  }
  const out = copy(s);
  out.mol.atoms[id] = { id, el };
  return yes(out, id);
}

/**
 * Quita un átomo con sus enlaces. Los ids se renumeran. Puede partir la molécula en piezas.
 * @param {Sketch} s @param {number} id
 * @returns {Result}
 */
export function removeAtom(s, id) {
  if (!exists(s, id)) return no('Ese átomo ya no existe.');
  const { mol, map } = s.mol.without([id]);
  /** @type {Map<number, Pt>} */
  const pos = new Map();
  for (const [old, nu] of map) pos.set(nu, { .../** @type {Pt} */ (s.pos.get(old)) });
  return yes({ mol, pos });
}

/**
 * @param {Sketch} s @param {number} a @param {number} b
 * @returns {Result}
 */
export function removeBond(s, a, b) {
  if (!bondOrder(s.mol, a, b)) return no('Ese enlace ya no existe.');
  const out = copy(s);
  out.mol.setBond(a, b, 0);
  return yes(out);
}

/** Camino de carbonos más largo (para ordenar cuando no hay nombre). @param {Molecule} mol */
function longestPath(mol) {
  /** @returns {number[]} @param {number} id @param {number} parent */
  const walk = (id, parent) => {
    /** @type {number[]} */
    let best = [];
    for (const n of mol.neighbors(id)) {
      if (n.id === parent || mol.element(n.id) !== 'C') continue;
      const p = walk(n.id, id);
      if (p.length > best.length) best = p;
    }
    return [id, ...best];
  };
  let best = [0];
  for (const a of mol.atoms) {
    if (a.el !== 'C') continue;
    const p = walk(a.id, -1);
    if (p.length > best.length || mol.element(best[0]) !== 'C') best = p;
  }
  return best;
}

/**
 * Botón «Ordenar»: acomodo automático en zigzag. Solo con una pieza sin ciclos.
 * @param {Sketch} s
 * @returns {Result}
 */
export function tidy(s) {
  if (s.mol.atoms.length < 2) return no('No hay nada que ordenar.');
  if (!s.mol.isTree()) return no('Todavía no reordeno dibujos con anillo.');
  if (s.mol.components().length > 1) return no('Une las piezas sueltas (o bórralas) antes de ordenar.');
  if (!s.mol.isTree()) return no('Todavía no reordeno dibujos con anillo.');
  const named = s.mol.atoms.length <= MAX_ATOMS_NAME ? nameMolecule(s.mol) : null;
  const chain = named?.ok && named.chain ? named.chain : longestPath(s.mol);
  return yes({ mol: s.mol.clone(), pos: layout(s.mol, chain, BOND) });
}

/**
 * Lleva al lienzo una molécula ya construida (por ejemplo, la de un nombre).
 * @param {Molecule} mol @param {number[]} chain
 * @returns {Result}
 */
export function fromMolecule(mol, chain) {
  const ring = mol.isTree() ? null : mol.benzeneRing();
  if (!mol.isTree() && !ring) return no('El lienzo solo admite cadenas y anillos de benceno.');
  if (mol.atoms.some((a) => a.q)) return no('El lienzo no maneja átomos con carga.');
  if (mol.atoms.some((a) => !ELEMENTS.includes(a.el))) return no('El compuesto tiene un elemento que el lienzo no maneja.');
  if (mol.atoms.length > MAX_ATOMS) return no(`El lienzo admite como máximo ${MAX_ATOMS} átomos.`);
  const own = mol.clone();
  return yes({ mol: own, pos: alinear(ring ? layoutRing(own, ring.ring) : layout(own, chain, BOND)) });
}

/** Desplaza el dibujo para que su primer átomo quede en un punto de la cuadrícula. @param {Map<number, Pt>} pos */
function alinear(pos) {
  const first = pos.values().next().value;
  if (!first) return pos;
  const to = snapPoint(first);
  const dx = to.x - first.x;
  const dy = to.y - first.y;
  return new Map([...pos].map(([k, v]) => [k, { x: v.x + dx, y: v.y + dy }]));
}

/**
 * Posiciones de un benceno con sustituyentes: hexágono y, desde él, cada rama con el mismo
 * criterio de ángulo libre que usa el lienzo.
 * @param {Molecule} mol @param {number[]} ring @returns {Map<number, Pt>}
 */
function layoutRing(mol, ring) {
  const s = { mol, pos: new Map() };
  ring.forEach((id, i) => {
    const a = (Math.PI / 3) * i;
    s.pos.set(id, { x: Math.cos(a) * BOND, y: Math.sin(a) * BOND });
  });
  const queue = [...ring];
  while (queue.length) {
    const cur = /** @type {number} */ (queue.shift());
    for (const nb of mol.neighbors(cur)) {
      if (s.pos.has(nb.id)) continue;
      s.pos.set(nb.id, freePosition(s, cur, nb.order));
      queue.push(nb.id);
    }
  }
  return s.pos;
}

/**
 * Lleva al lienzo una fórmula semidesarrollada escrita a mano. Si el texto no cuadra, dice por qué.
 * @param {string} text
 * @returns {Result}
 */
export function fromSemi(text) {
  const r = parseSemi(text);
  if (!r.ok) return no(r.reason);
  const mol = r.molecule;
  const named = mol.atoms.length <= MAX_ATOMS_NAME ? nameMolecule(mol) : null;
  return fromMolecule(mol, named?.ok && named.chain ? named.chain : longestPath(mol));
}

/**
 * @param {import('./analyze.js').Analysis} a
 * @returns {Result}
 */
export function fromAnalysis(a) {
  if (a.status !== 'valido' || !a.molecule) return no('Ese nombre todavía no produce una estructura.');
  if (a.notes.some((n) => n.type === 'polimero')) return no('Un polímero no se puede pasar al lienzo: solo vería el monómero.');
  if (a.notes.some((n) => n.type === 'sal')) return no('Una sal no se puede pasar al lienzo: se perderían la carga y el catión.');
  return fromMolecule(a.molecule, a.chain);
}

/**
 * Lo que se puede decir del dibujo actual.
 *  - `vacio`: no hay átomos.
 *  - `incompleta`: hay piezas sueltas; no se nombra hasta unirlas.
 *  - `sin_nombre`: la estructura es válida pero el nombre está fuera de alcance.
 *  - `valida`: con nombre verificado (el nombre vuelve a producir la misma molécula).
 * @typedef {{
 *   estado: 'vacio' | 'incompleta' | 'sin_nombre' | 'valida',
 *   mensaje: string,
 *   formula: string,
 *   nombre: string | null,
 *   radicofuncional: string | null,
 *   iupac2013: string | null,
 *   semidesarrollada: string | null,
 *   chain: number[],
 * }} Evaluation
 */

/**
 * @param {Sketch} s
 * @returns {Evaluation}
 */
export function evaluate(s) {
  const mol = s.mol;
  /** @type {Evaluation} */
  const base = {
    estado: 'vacio', mensaje: '', formula: mol.atoms.length ? mol.formula() : '', nombre: null,
    radicofuncional: null, iupac2013: null, semidesarrollada: null, chain: [],
  };
  if (mol.atoms.length === 0) return base;
  const pieces = mol.components().length;
  if (pieces > 1) {
    return { ...base, estado: 'incompleta', formula: '', mensaje: `Hay ${pieces} piezas sueltas: únelas o borra las que sobren.` };
  }
  /** @param {string} why @returns {Evaluation} */
  const unnamed = (why) => ({ ...base, estado: 'sin_nombre', mensaje: why });
  if (mol.atoms.length > MAX_ATOMS_NAME) return unnamed(`Por ahora solo nombro dibujos de hasta ${MAX_ATOMS_NAME} átomos (sin contar hidrógenos).`);
  if (!mol.isTree()) {
    if (!mol.benzeneRing()) return unnamed('Solo se nombran cadenas y anillos de benceno (con sus dobles enlaces alternos).');
    const ar = nameAromatic(mol);
    if (!ar.ok) return unnamed(`No puedo nombrar este benceno: ${ar.reason}.`);
    if (!ar.systematic) return unnamed('No puedo nombrar este benceno.');
    const back = analyze(ar.systematic);
    if (!back.molecule || back.molecule.canonicalKey() !== mol.canonicalKey()) {
      return unnamed('Esta estructura todavía no está soportada: no puedo comprobar su nombre, así que no lo muestro.');
    }
    return { ...base, estado: 'valida', nombre: ar.systematic, iupac2013: ar.systematic, semidesarrollada: back.semidesarrollada, chain: [] };
  }
  const r = nameMolecule(mol);
  if (!r.ok) return unnamed(r.reason);
  if (!r.systematic) return unnamed('Todavía no puedo nombrar esta estructura.');
  // seguro: el nombre tiene que producir otra vez la misma molécula
  const back = analyze(r.systematic);
  if (!back.molecule || back.molecule.canonicalKey() !== mol.canonicalKey()) {
    return unnamed('Esta estructura todavía no está soportada: no puedo comprobar su nombre, así que no lo muestro.');
  }
  const chain = r.chain ?? [];
  return {
    ...base,
    estado: 'valida',
    nombre: r.systematic,
    radicofuncional: r.radicofuncional ?? null,
    iupac2013: r.iupac2013 ?? null,
    semidesarrollada: semidesarrollada(mol, chain),
    chain,
  };
}

/* ───────────────────────── Deshacer / rehacer ───────────────────────── */

/** @typedef {{ past: Sketch[], present: Sketch, future: Sketch[] }} History */
const MAX_HISTORY = 200;

/** @param {Sketch} [state] @returns {History} */
export function createHistory(state = emptySketch()) {
  return { past: [], present: state, future: [] };
}

/** Añade un estado nuevo y descarta lo que se pudiera rehacer. @param {History} h @param {Sketch} state @returns {History} */
export function commit(h, state) {
  return { past: [...h.past, h.present].slice(-MAX_HISTORY), present: state, future: [] };
}

/** @param {History} h @returns {History} */
export function undo(h) {
  if (!h.past.length) return h;
  return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] };
}

/** @param {History} h @returns {History} */
export function redo(h) {
  if (!h.future.length) return h;
  return { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) };
}

/** ¿Algún carbono quedó doblado donde debería ir recto? Sirve para sugerir «Ordenar». @param {Sketch} s */
export function hasBentLinear(s) {
  return s.mol.atoms.some((a) => {
    if (!isLinear(s.mol, a.id)) return false;
    const o = /** @type {Pt} */ (s.pos.get(a.id));
    const [p, q] = s.mol.neighbors(a.id).map((n) => /** @type {Pt} */ (s.pos.get(n.id)));
    return angDist(Math.atan2(p.y - o.y, p.x - o.x), Math.atan2(q.y - o.y, q.x - o.x)) < (170 * Math.PI) / 180;
  });
}
