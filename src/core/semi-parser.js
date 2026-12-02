// @ts-check
/**
 * Lee una fórmula semidesarrollada escrita en una línea (CH3-CH(CH3)-CH2-OH) y arma el grafo.
 *
 * Es estricta a propósito: en la semidesarrollada se escriben TODOS los hidrógenos, así que al
 * final cada átomo debe tener exactamente los H escritos. Si no cuadran, no se corrige ni se
 * adivina: se explica qué falla. Solo cadenas (sin anillos, cargas ni estereoquímica).
 */
import { Molecule } from './molecule.js';

/** @typedef {{ ok: true, molecule: Molecule } | { ok: false, reason: string }} SemiResult */

const SUBS = '₀₁₂₃₄₅₆₇₈₉';
const HALO = ['Cl', 'Br', 'F', 'I'];
const MAX_REPEAT = 60;
const MAX_ATOMS = 120;

class SemiError extends Error {}

/** @param {string} text */
function clean(text) {
  return text
    .replace(/[₀-₉]/g, (d) => String(SUBS.indexOf(d)))
    .replace(/[–—−‒―]/g, '-')
    .replace(/≡/g, '#')
    .replace(/\s+/g, '');
}

class Reader {
  /** @param {string} s */
  constructor(s) {
    this.s = s;
    this.i = 0;
    this.mol = new Molecule();
    /** @type {number[]} H escritos de cada átomo */
    this.h = [];
    /** @type {string[]} trozo escrito del que salió cada átomo */
    this.src = [];
  }

  /** @param {string} t */
  has(t) {
    return this.s.startsWith(t, this.i);
  }

  /** Consume `t` si viene a continuación. @param {string} t */
  eat(t) {
    if (!this.has(t)) return false;
    this.i += t.length;
    return true;
  }

  /** Número entero opcional (1 si no hay). */
  count() {
    const m = /^\d+/.exec(this.s.slice(this.i));
    if (!m) return 1;
    this.i += m[0].length;
    const n = Number(m[0]);
    if (n < 1 || n > MAX_REPEAT) throw new SemiError(`El número ${m[0]} no es válido como subíndice.`);
    return n;
  }

  /** @param {string} el @param {number} [h] @param {string} [src] */
  atom(el, h = 0, src = el) {
    if (this.mol.atoms.length >= MAX_ATOMS) throw new SemiError('La fórmula es demasiado larga.');
    const id = this.mol.addAtom(el);
    this.h[id] = h;
    this.src[id] = src;
    return id;
  }

  /** @param {number} a @param {number} b @param {number} order */
  bond(a, b, order) {
    this.mol.addBond(a, b, /** @type {1 | 2 | 3} */ (order));
  }

  /** Símbolo de enlace opcional: 0 si no hay ninguno escrito. */
  bondSymbol() {
    if (this.eat('-')) return 1;
    if (this.eat('=')) return 2;
    if (this.eat('#')) return 3;
    return 0;
  }

  /** =O sobre un carbono. @param {number} c */
  oxo(c) {
    this.bond(c, this.atom('O', 0, '=O'), 2);
  }

  /**
   * Grupos que se escriben de corrido y no se pueden leer letra por letra.
   * `entry` es el átomo que se une con lo de la izquierda y `exit` con lo de la derecha.
   * @returns {{ entry: number, exit: number, closed: boolean } | null}
   */
  group() {
    /** El patrón no puede ir seguido de H ni de un número (OHCH₂ es HO–CH₂, no un aldehído). */
    const exact = (/** @type {string} */ t) => this.has(t) && !/^[H\d]/.test(this.s.slice(this.i + t.length));
    const carbon = (/** @type {number} */ h, /** @type {string} */ src) => {
      const c = this.atom('C', h, src);
      this.oxo(c);
      return c;
    };
    /** @param {number} c @param {string} el @param {number} h */
    const hang = (c, el, h) => {
      const x = this.atom(el, h, el === 'O' ? 'OH' : 'NH2');
      this.bond(c, x, 1);
      return x;
    };
    const one = (/** @type {number} */ c, closed = false) => ({ entry: c, exit: c, closed });

    if (this.eat('HCOOH') || this.eat('HCO2H')) {
      const c = carbon(1, 'HCOOH');
      hang(c, 'O', 1);
      return one(c);
    }
    if (this.eat('HCHO')) return one(carbon(2, 'HCHO'), true);
    if (this.eat('HCONH2')) {
      const c = carbon(1, 'HCONH2');
      hang(c, 'N', 2);
      return one(c);
    }
    if (this.has('HCON(')) {
      this.i += 4;
      const c = carbon(1, 'HCON');
      const n = this.atom('N', 0, 'N');
      this.bond(c, n, 1);
      this.branches(n);
      return { entry: c, exit: n, closed: false };
    }
    if (this.eat('HCONH')) {
      const c = carbon(1, 'HCONH');
      const n = hang(c, 'N', 1);
      return { entry: c, exit: n, closed: false };
    }
    if (this.eat('HCOO')) {
      const c = carbon(1, 'HCOO');
      const o = this.atom('O', 0, 'O');
      this.bond(c, o, 1);
      return { entry: c, exit: o, closed: false };
    }
    if (exact('HOOC') || exact('HO2C')) {
      this.i += 4;
      const c = carbon(0, 'HOOC');
      hang(c, 'O', 1);
      return one(c);
    }
    if (exact('H2NOC')) {
      this.i += 5;
      const c = carbon(0, 'H2NOC');
      hang(c, 'N', 2);
      return one(c);
    }
    if (exact('OHC')) {
      this.i += 3;
      return one(carbon(1, 'OHC'));
    }
    if (exact('OOC') || exact('O2C')) {
      this.i += 3;
      const o = this.atom('O', 0, 'O');
      const c = carbon(0, 'OOC');
      this.bond(o, c, 1);
      return { entry: o, exit: c, closed: false };
    }
    if (this.eat('COOH') || this.eat('CO2H')) {
      const c = carbon(0, 'COOH');
      hang(c, 'O', 1);
      return one(c);
    }
    if (this.eat('COO') || this.eat('CO2')) {
      const c = carbon(0, 'COO');
      const o = this.atom('O', 0, 'O');
      this.bond(c, o, 1);
      return { entry: c, exit: o, closed: false };
    }
    if (this.eat('CONH2')) {
      const c = carbon(0, 'CONH2');
      hang(c, 'N', 2);
      return one(c);
    }
    if (exact('CHO')) {
      this.i += 3;
      return one(carbon(1, 'CHO'), true);
    }
    // CO = carbonilo; COH en cambio es un carbono con –OH
    if (this.has('CO') && !this.has('COH')) {
      this.i += 2;
      return one(carbon(0, 'CO'));
    }
    return null;
  }

  /**
   * Un átomo con sus H y lo que se escribe pegado a él (halógenos, OH, NH2 y paréntesis).
   * @returns {{ entry: number, exit: number, closed: boolean }}
   */
  unit() {
    const special = this.group();
    if (special) {
      this.branches(special.exit);
      return special;
    }
    const start = this.i;
    let h = 0;
    if (this.eat('H')) h = this.count(); // H escritos antes: HO–, H2N–
    const el = HALO.find((x) => this.has(x)) ?? ['C', 'O', 'N'].find((x) => this.has(x));
    if (!el) {
      const rest = this.s.slice(this.i);
      if (h > 0 && !/^[A-Za-z]/.test(rest)) throw new SemiError('No leo un H suelto: escríbelo junto a su átomo (por ejemplo, OH o NH2).');
      if (!rest) throw new SemiError('La fórmula termina antes de tiempo: falta un átomo.');
      throw new SemiError(`No reconozco «${rest.slice(0, 4)}». Uso C, H, O, N, F, Cl, Br e I, con los enlaces - = ≡ (o #) y paréntesis para las ramas.`);
    }
    this.i += el.length;
    if (el === 'C' && /^\d/.test(this.s.slice(this.i))) {
      throw new SemiError('Escribe cada carbono por separado (CH3-CH2-OH). «C2H6O» es una fórmula molecular y puede ser varias moléculas; los anillos como C6H5 todavía no se leen.');
    }
    if (this.eat('H')) h += this.count();
    const id = this.atom(el, h, this.s.slice(start, this.i));
    if (el === 'C') this.suffixes(id);
    else this.branches(id);
    return { entry: id, exit: id, closed: false };
  }

  /** Lo que cuelga de un carbono escrito de corrido: CHBr2, CH2OH, CH2NH2, CH(CH3)2… @param {number} c */
  suffixes(c) {
    for (;;) {
      const halo = HALO.find((x) => this.has(x));
      if (halo) {
        this.i += halo.length;
        const n = this.count();
        for (let k = 0; k < n; k++) this.bond(c, this.atom(halo), 1);
      } else if (this.eat('OH')) {
        this.bond(c, this.atom('O', 1, 'OH'), 1);
      } else if (this.has('NH2')) {
        this.i += 3;
        this.bond(c, this.atom('N', 2, 'NH2'), 1);
      } else if (this.has('(') && !this.atRepeat()) {
        this.branch(c);
      } else return;
    }
  }

  /** @param {number} id */
  branches(id) {
    while (this.has('(') && !this.atRepeat()) this.branch(id);
  }

  /** «(CH2)5» o «(CHOH)4» son tramos repetidos de la cadena: no pueden ser ramas. */
  atRepeat() {
    return /^\((CH2|CHOH)\)/.test(this.s.slice(this.i));
  }

  /** Rama entre paréntesis, quizá repetida: (CH3)2, (=O), (CH2-CH3). @param {number} at */
  branch(at) {
    const open = this.i;
    this.eat('(');
    const order = this.bondSymbol() || 1;
    const inner = this.i;
    const read = () => {
      this.i = inner;
      const first = this.chain();
      this.bond(at, first, order);
      if (!this.eat(')')) throw new SemiError(`Falta cerrar el paréntesis que abre en «${this.s.slice(open, open + 8)}».`);
    };
    read();
    const times = this.count();
    const end = this.i;
    for (let k = 1; k < times; k++) read();
    this.i = end;
  }

  /** Tramo (CH2)n o (CHOH)n dentro de la cadena. @returns {{ entry: number, exit: number, closed: boolean }} */
  repeat() {
    const hydroxy = this.has('(CHOH)');
    this.i += (hydroxy ? '(CHOH)' : '(CH2)').length;
    const n = this.count();
    let entry = -1;
    let exit = -1;
    for (let k = 0; k < n; k++) {
      const c = this.atom('C', hydroxy ? 1 : 2, hydroxy ? 'CHOH' : 'CH2');
      if (hydroxy) this.bond(c, this.atom('O', 1, 'OH'), 1);
      if (exit >= 0) this.bond(exit, c, 1);
      else entry = c;
      exit = c;
    }
    return { entry, exit, closed: false };
  }

  /** Cadena de unidades. @returns {number} primer átomo (el que se une con lo anterior) */
  chain() {
    // ramas escritas antes de su átomo: (CH3)2CH–…
    /** @type {number[]} */
    const early = [];
    while (this.has('(') && !this.atRepeat()) {
      early.push(this.i);
      let depth = 0;
      do {
        if (this.s[this.i] === '(') depth++;
        else if (this.s[this.i] === ')') depth--;
        this.i++;
      } while (depth > 0 && this.i < this.s.length);
      if (depth) throw new SemiError('Hay un paréntesis sin cerrar.');
      this.count();
    }
    let u = this.atRepeat() ? this.repeat() : this.unit();
    if (early.length) {
      const resume = this.i;
      for (const at of early) {
        this.i = at;
        this.branch(u.entry);
      }
      this.i = resume;
    }
    const first = u.entry;
    let last = u;
    for (;;) {
      if (this.i >= this.s.length || this.has(')')) return first;
      const symbol = this.bondSymbol();
      if (!symbol && last.closed) {
        throw new SemiError('Después de un aldehído escrito como «CHO» pon un guion o termina ahí: de corrido se puede leer de dos formas.');
      }
      u = this.atRepeat() ? this.repeat() : this.unit();
      this.bond(last.exit, u.entry, symbol || 1);
      last = u;
    }
  }
}

/** @param {number} n */
const hyd = (n) => (n === 1 ? '1 H' : `${n} H`);

/**
 * @param {string} text
 * @returns {SemiResult}
 */
export function parseSemi(text) {
  /** @param {string} reason @returns {SemiResult} */
  const no = (reason) => ({ ok: false, reason });
  const s = clean(text);
  if (!s) return no('Escribe una fórmula, por ejemplo CH3-CH(OH)-CH3.');
  if (s.length > 600) return no('La fórmula es demasiado larga.');
  if (/[⁺⁻+]/.test(s)) return no('Todavía no leo fórmulas con cargas (sales o grupos nitro).');
  if (/[[\]{}]/.test(s)) return no('No uso corchetes: los polímeros no se pueden leer como una molécula.');
  const r = new Reader(s);
  try {
    r.chain();
    if (r.i < s.length) throw new SemiError('Sobra un paréntesis de cierre.');
  } catch (e) {
    if (e instanceof SemiError) return no(e.message);
    throw e;
  }
  const mol = r.mol;
  for (const a of mol.atoms) {
    const used = mol.bondSum(a.id);
    const max = /** @type {number} */ (mol.valenceOf(a.id));
    const where = `En «${r.src[a.id]}» (átomo ${a.id + 1} de ${a.el})`;
    if (used > max) return no(`${where} hay ${used} enlaces, pero el ${a.el} admite como máximo ${max}.`);
    if (max - used !== r.h[a.id]) {
      const pista = /COH(?!\d)/.test(s) && !/COOH/.test(s) ? ' Si querías un aldehído, se escribe CHO.' : '';
      return no(`${where} escribiste ${hyd(r.h[a.id])}, pero con ${used} ${used === 1 ? 'enlace' : 'enlaces'} le ${max - used === 1 ? 'corresponde' : 'corresponden'} ${hyd(max - used)}.${pista}`);
    }
  }
  const issues = mol.validate();
  if (issues.length) return no(issues[0].message);
  return { ok: true, molecule: mol };
}
