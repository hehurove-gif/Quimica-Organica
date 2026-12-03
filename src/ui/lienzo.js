// @ts-check
/**
 * Pestaña «Dibujar»: pinta el estado de `core/sketch.js` y traduce toques, clics y teclado a sus
 * operaciones. Aquí no hay química: lo que se puede hacer lo decide el núcleo.
 */
import * as S from '../core/sketch.js';
import { skeletalSvgAt } from '../core/skeletal.js';
import { showView } from './vistas.js';
import { analyze } from '../core/analyze.js';
import { leerObjetivo, otroEjercicio, pistaDibujo, verificarDibujo, verificarNombreDelDibujo } from '../core/practica.js';

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const NS = 'http://www.w3.org/2000/svg';
const ELEMENTOS = ['C', 'O', 'N', 'F', 'Cl', 'Br', 'I'];
const RADIO_ATOMO = 24;
const RADIO_ENLACE = 12;
/** Pixeles de pantalla que hay que mover para que un toque cuente como arrastre. */
const UMBRAL_ARRASTRE = 8;

/** @typedef {'enlaces' | 'benceno' | 'borrar'} Herramienta */
/** @typedef {'libre' | 'dibujar' | 'nombrar'} Modo */
/** @typedef {import('../core/sketch.js').Sketch} Sketch */
/** @typedef {{ x: number, y: number }} Pt */
/** @typedef {import('../core/sketch.js').Ref | { bond: [number, number] }} Blanco */

let historia = S.createHistory();
/** @type {Herramienta} */
let herramienta = 'enlaces';
/** @type {Modo} */
let modo = 'libre';
/** Caja visible: solo crece mientras se dibuja, para que el dibujo no salte con cada toque. */
let caja = /** @type {{ x: number, y: number, w: number, h: number } | null} */ (null);
/** Elemento que debe recuperar el foco tras repintar (uso con teclado). @type {string | null} */
let foco = null;
let temporizador = 0;
/** Átomo cuyo menú de elementos está abierto. @type {number | null} */
let menuDe = null;
/** Arrastre en curso. @type {{ id: number, inicio: Blanco, p0: { x: number, y: number }, movido: boolean } | null} */
let arrastre = null;

/** Práctica: dibujo y objetivo para los que ya se puede ver la respuesta. */
let resuelto = /** @type {{ dibujo: Sketch, objetivo: string } | null} */ (null);
/** Dibujo al que se refiere el veredicto en pantalla. */
let juzgado = /** @type {Sketch | null} */ (null);
const objetivo = /** @type {HTMLInputElement} */ ($('l-objetivo'));
const respuesta = /** @type {HTMLInputElement} */ ($('l-respuesta'));

const LINEAS = {
  enlaces: 'Pulsa un punto y arrastra a uno vecino para dibujar un enlace. Toca un enlace para hacerlo doble o triple; toca un átomo para cambiar su elemento.',
  benceno: 'Toca un punto para poner un anillo de benceno, o toca un átomo para unirle un fenilo.',
  borrar: 'Toca un átomo o un enlace para borrarlo.',
};

/** @param {string} texto */
function aviso(texto) {
  $('l-aviso').textContent = texto;
}

/** @param {import('../core/sketch.js').Result} r @returns {boolean} */
function aplicar(r) {
  if (!r.ok) {
    foco = null;
    aviso(r.reason);
    return false;
  }
  cerrarMenu();
  historia = S.commit(historia, r.state);
  aviso('');
  pintar();
  return true;
}

/** Sustituye el dibujo. Se puede deshacer. @param {Sketch} state */
function cargarEnLienzo(state) {
  cerrarMenu();
  caja = null;
  historia = S.commit(historia, state);
  aviso('');
  pintar();
}

function calcularCaja() {
  const angosto = $('l-svg').clientWidth < 500;
  const base = { w: angosto ? 340 : 600, h: angosto ? 340 : 330 };
  const pts = [...historia.present.pos.values()];
  const m = 56;
  if (!pts.length) {
    caja = { x: -base.w / 2, y: -base.h / 2, ...base };
    return caja;
  }
  const x0 = Math.min(...pts.map((p) => p.x)) - m;
  const x1 = Math.max(...pts.map((p) => p.x)) + m;
  const y0 = Math.min(...pts.map((p) => p.y)) - m;
  const y1 = Math.max(...pts.map((p) => p.y)) + m;
  if (!caja) {
    const w = Math.max(base.w, x1 - x0);
    const h = Math.max(base.h, y1 - y0);
    caja = { x: (x0 + x1 - w) / 2, y: (y0 + y1 - h) / 2, w, h };
  } else if (x0 < caja.x || y0 < caja.y || x1 > caja.x + caja.w || y1 > caja.y + caja.h) {
    const nx = Math.min(caja.x, x0);
    const ny = Math.min(caja.y, y0);
    caja = { x: nx, y: ny, w: Math.max(caja.x + caja.w, x1) - nx, h: Math.max(caja.y + caja.h, y1) - ny };
  }
  return caja;
}

/** @param {string} tag @param {Record<string, string | number>} attrs */
function svgEl(tag, attrs) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

/* ───────────────────────── Coordenadas y qué hay bajo el dedo ───────────────────────── */

const svgActual = () => /** @type {SVGSVGElement | null} */ ($('l-svg').querySelector('svg'));

/** De pantalla a coordenadas del dibujo. @param {{ clientX: number, clientY: number }} e @returns {Pt} */
function aSvg(e) {
  const svg = /** @type {SVGSVGElement} */ (svgActual());
  const m = /** @type {DOMMatrix} */ (svg.getScreenCTM()).inverse();
  const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
  return { x: q.x, y: q.y };
}

/** De coordenadas del dibujo a pixeles dentro del recuadro del lienzo. @param {Pt} p */
function aPantalla(p) {
  const svg = /** @type {SVGSVGElement} */ (svgActual());
  const q = new DOMPoint(p.x, p.y).matrixTransform(/** @type {DOMMatrix} */ (svg.getScreenCTM()));
  const r = $('l-svg').parentElement?.getBoundingClientRect() ?? new DOMRect();
  return { x: q.x - r.left, y: q.y - r.top };
}

/** @param {Pt} p @param {Pt} a @param {Pt} b */
function distSegmento(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Qué hay en ese punto: un átomo, un enlace o un hueco de la cuadrícula. @param {Pt} p @returns {Blanco} */
function blancoEn(p) {
  const s = historia.present;
  let mejor = -1;
  let dMejor = RADIO_ATOMO;
  for (const a of s.mol.atoms) {
    const q = /** @type {Pt} */ (s.pos.get(a.id));
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d < dMejor) {
      dMejor = d;
      mejor = a.id;
    }
  }
  if (mejor >= 0) return { atom: mejor };
  for (const b of s.mol.bonds) {
    const d = distSegmento(p, /** @type {Pt} */ (s.pos.get(b.a)), /** @type {Pt} */ (s.pos.get(b.b)));
    if (d < RADIO_ENLACE) return { bond: [b.a, b.b] };
  }
  return { point: S.snapPoint(p) };
}

/** Punto o átomo al que llega un arrastre que salió de `inicio`. @param {Blanco} inicio @param {Pt} p @returns {import('../core/sketch.js').Ref} */
function destinoDe(inicio, p) {
  const s = historia.present;
  const aqui = blancoEn(p);
  if ('atom' in aqui) return aqui;
  if ('atom' in inicio) {
    return { point: S.neighborToward(/** @type {Pt} */ (s.pos.get(inicio.atom)), p) };
  }
  return { point: 'point' in aqui ? aqui.point : S.snapPoint(p) };
}

/** @param {import('../core/sketch.js').Ref} r @returns {Pt} */
function puntoDe(r) {
  return 'atom' in r ? /** @type {Pt} */ (historia.present.pos.get(r.atom)) : r.point;
}

/* ───────────────────────── Toques y arrastres ───────────────────────── */

/** @param {Blanco} b @param {Pt} p */
function tocar(b, p) {
  const s = historia.present;
  if (herramienta === 'borrar') {
    if ('atom' in b) {
      caja = null;
      aplicar(S.removeAtom(s, b.atom));
    } else if ('bond' in b) aplicar(S.removeBond(s, b.bond[0], b.bond[1]));
    return;
  }
  if (herramienta === 'benceno') {
    if ('atom' in b) aplicar(S.addPhenyl(s, b.atom));
    else if ('point' in b) aplicar(S.addRing(s, b.point));
    else aviso('Toca un punto o un átomo para poner el benceno.');
    return;
  }
  if ('atom' in b) abrirMenu(b.atom);
  else if ('bond' in b) aplicar(S.cycleBond(s, b.bond[0], b.bond[1]));
  else aplicar(S.addLoose(s, 'C', b.point));
  void p;
}

/** @param {Blanco} inicio @param {Pt} p */
function soltarArrastre(inicio, p) {
  if (herramienta !== 'enlaces' || 'bond' in inicio) return;
  aplicar(S.dragBond(historia.present, inicio, destinoDe(inicio, p)));
}

/** Línea punteada y resalte mientras se arrastra. @param {Pt} p */
function previa(p) {
  const svg = svgActual();
  if (!svg || !arrastre) return;
  svg.querySelectorAll('.l-previa, .l-sobre').forEach((n) => n.remove());
  const ini = arrastre.inicio;
  if (herramienta !== 'enlaces' || 'bond' in ini) return;
  const a = puntoDe(ini);
  const fin = destinoDe(ini, p);
  const b = puntoDe(fin);
  svg.append(
    svgEl('circle', { cx: a.x, cy: a.y, r: 11, class: 'l-sobre' }),
    svgEl('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: 'l-previa' }),
    svgEl('circle', { cx: b.x, cy: b.y, r: 11, class: 'l-sobre' }),
  );
}

const lienzo = $('l-svg');
lienzo.addEventListener('pointerdown', (e) => {
  if (e.button > 0 || arrastre || !svgActual()) return;
  if (/** @type {HTMLElement} */ (e.target).closest('.lz-menu')) return;
  e.preventDefault();
  cerrarMenu();
  lienzo.setPointerCapture(e.pointerId);
  const p = aSvg(e);
  arrastre = { id: e.pointerId, inicio: blancoEn(p), p0: { x: e.clientX, y: e.clientY }, movido: false };
});
lienzo.addEventListener('pointermove', (e) => {
  if (!arrastre || e.pointerId !== arrastre.id) return;
  if (!arrastre.movido && Math.hypot(e.clientX - arrastre.p0.x, e.clientY - arrastre.p0.y) > UMBRAL_ARRASTRE) arrastre.movido = true;
  if (arrastre.movido) previa(aSvg(e));
});
lienzo.addEventListener('pointerup', (e) => {
  if (!arrastre || e.pointerId !== arrastre.id) return;
  const { inicio, movido } = arrastre;
  arrastre = null;
  const p = aSvg(e);
  if (movido) soltarArrastre(inicio, p);
  else tocar(inicio, p);
});
lienzo.addEventListener('pointercancel', () => {
  arrastre = null;
  svgActual()?.querySelectorAll('.l-previa, .l-sobre').forEach((n) => n.remove());
});

/* ───────────────────────── Menú de elementos ───────────────────────── */

function cerrarMenu() {
  menuDe = null;
  $('l-menu').hidden = true;
}

/** @param {number} id */
function abrirMenu(id) {
  const s = historia.present;
  const menu = $('l-menu');
  menuDe = id;
  menu.replaceChildren();
  for (const el of ELEMENTOS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = el;
    b.setAttribute('role', 'menuitem');
    if (s.mol.element(id) === el) b.setAttribute('aria-current', 'true');
    b.addEventListener('click', () => {
      if (s.mol.element(id) === el) return cerrarMenu();
      aplicar(S.setElement(historia.present, id, el));
    });
    menu.append(b);
  }
  menu.hidden = false;
  const box = $('l-svg').parentElement?.getBoundingClientRect() ?? new DOMRect();
  const q = aPantalla(/** @type {Pt} */ (s.pos.get(id)));
  const ancho = menu.offsetWidth;
  menu.style.left = `${Math.max(6, Math.min(q.x - ancho / 2, box.width - ancho - 6))}px`;
  menu.style.top = `${Math.min(q.y + 26, box.height - menu.offsetHeight - 6)}px`;
  /** @type {HTMLElement} */ (menu.querySelector('button'))?.focus({ preventScroll: true });
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && menuDe !== null) {
    const id = menuDe;
    cerrarMenu();
    /** @type {SVGElement | null} */ (svgActual()?.querySelector(`[data-toque="a${id}"]`) ?? null)?.focus({ preventScroll: true });
  }
});

/* ───────────────────────── Pintar ───────────────────────── */

/**
 * Zona accesible con teclado (los toques del ratón y del dedo se resuelven arriba).
 * @param {SVGElement} forma @param {string} clave @param {string} etiqueta @param {() => void} accion
 */
function enfocable(forma, clave, etiqueta, accion) {
  forma.setAttribute('tabindex', '0');
  forma.setAttribute('role', 'button');
  forma.setAttribute('aria-label', etiqueta);
  forma.setAttribute('data-toque', clave);
  forma.addEventListener('keydown', (e) => {
    const k = /** @type {KeyboardEvent} */ (e).key;
    if (k === 'Enter' || k === ' ') {
      e.preventDefault();
      foco = clave;
      accion();
    }
  });
}

function botones() {
  /** @type {HTMLButtonElement} */ ($('l-deshacer')).disabled = !historia.past.length;
  /** @type {HTMLButtonElement} */ ($('l-rehacer')).disabled = !historia.future.length;
  /** @type {HTMLButtonElement} */ ($('l-limpiar')).disabled = !historia.present.mol.atoms.length;
}

function pintar() {
  const s = historia.present;
  const box = $('l-svg');
  const c = calcularCaja();
  if (s.mol.atoms.length) box.innerHTML = skeletalSvgAt(s.mol, s.pos, { bond: S.BOND });
  else box.replaceChildren(svgEl('svg', { class: 'mol' }));
  const svg = /** @type {SVGSVGElement} */ (box.querySelector('svg'));
  svg.setAttribute('viewBox', `${c.x} ${c.y} ${c.w} ${c.h}`);
  svg.setAttribute('width', String(c.w));
  svg.setAttribute('height', String(c.h));
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-label', s.mol.atoms.length ? (modo === 'libre' ? `Dibujo de ${s.mol.formula()}` : 'Dibujo en el lienzo') : 'Lienzo vacío');

  // cuadrícula de puntos (misma malla que usa el núcleo: triangular, anclada en el origen)
  const w2 = S.DX * 2;
  const defs = svgEl('defs', {});
  const patron = svgEl('pattern', { id: 'l-malla', x: 0, y: 0, width: w2, height: S.BOND, patternUnits: 'userSpaceOnUse' });
  for (const [x, y] of [[0, 0], [w2, 0], [0, S.BOND], [w2, S.BOND], [S.DX, S.BOND / 2]]) patron.append(svgEl('circle', { cx: x, cy: y, r: 2.6, class: 'puntos' }));
  defs.append(patron);
  svg.prepend(defs, svgEl('rect', { x: c.x, y: c.y, width: c.w, height: c.h, fill: 'url(#l-malla)' }));

  if (!s.mol.atoms.length) {
    const t = svgEl('text', { x: 0, y: 0, 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'l-vacio' });
    t.textContent = 'Pulsa un punto y arrastra hasta el siguiente';
    const fondo = /** @type {SVGElement} */ (svgEl('rect', { x: c.x, y: c.y, width: c.w, height: c.h, class: 'l-toque' }));
    enfocable(fondo, 'fondo', 'Poner el primer carbono', () => aplicar(S.addLoose(historia.present, 'C', S.snapPoint({ x: c.x + c.w * 0.22, y: 0 }))));
    svg.append(t, fondo);
  } else {
    const capa = svgEl('g', { class: 'l-capa' });
    for (const b of s.mol.bonds) {
      const p = /** @type {Pt} */ (s.pos.get(b.a));
      const q = /** @type {Pt} */ (s.pos.get(b.b));
      const linea = /** @type {SVGElement} */ (svgEl('line', { x1: p.x, y1: p.y, x2: q.x, y2: q.y, class: 'l-toque l-enlace' }));
      const tipo = ['', 'sencillo', 'doble', 'triple'][b.order];
      enfocable(linea, `e${b.a}-${b.b}`, `Enlace ${tipo} entre ${s.mol.element(b.a)} ${b.a + 1} y ${s.mol.element(b.b)} ${b.b + 1}`, () => tocar({ bond: [b.a, b.b] }, p));
      capa.append(linea);
    }
    for (const a of s.mol.atoms) {
      const p = /** @type {Pt} */ (s.pos.get(a.id));
      const punto = /** @type {SVGElement} */ (svgEl('circle', { cx: p.x, cy: p.y, r: 21, class: 'l-toque l-atomo' }));
      const etiqueta = modo === 'libre' ? `${a.el} ${a.id + 1}, ${s.mol.bondSum(a.id)} enlaces, ${s.mol.implicitH(a.id)} hidrógenos` : `${a.el} ${a.id + 1}`;
      enfocable(punto, `a${a.id}`, etiqueta, () => tocar({ atom: a.id }, p));
      capa.append(punto);
    }
    svg.append(capa);
  }
  if (foco && document.body === document.activeElement) {
    /** @type {SVGElement | null} */ (box.querySelector(`[data-toque="${foco}"]`))?.focus({ preventScroll: true });
  }
  foco = null;
  botones();
  window.clearTimeout(temporizador);
  temporizador = window.setTimeout(informar, 120);
}

const TITULOS = {
  vacio: ['', ''],
  incompleta: ['… Incompleta', 'incompleto'],
  sin_nombre: ['⚠ Estructura sin nombre por ahora', 'fuera_de_alcance'],
  valida: ['✓ Estructura válida', 'valido'],
};

function informar() {
  const s = historia.present;
  const ev = S.evaluate(s);
  const [titulo, clase] = TITULOS[ev.estado];
  const estado = $('l-estado');
  estado.className = `estado ${clase}`;
  estado.textContent = titulo;
  if (ev.mensaje) {
    const small = document.createElement('small');
    small.textContent = ev.mensaje;
    estado.append(small);
  }
  $('l-semi').textContent = ev.semidesarrollada ?? '';
  const dl = $('l-nombres');
  dl.replaceChildren();
  /** @param {string} k @param {string | null} v */
  const fila = (k, v) => {
    if (!v) return;
    const dt = document.createElement('dt');
    dt.textContent = k;
    const dd = document.createElement('dd');
    dd.textContent = v;
    dl.append(dt, dd);
  };
  fila('Nombre sistemático (escolar)', ev.nombre);
  if (ev.iupac2013 !== ev.nombre) fila('Nombre IUPAC 2013', ev.iupac2013);
  fila('Forma radicofuncional', ev.radicofuncional);
  fila('Fórmula molecular', ev.formula);
  const oculto = escondido();
  estado.hidden = oculto;
  $('l-resultado').hidden = oculto || ev.estado === 'vacio';
  $('l-a-nombre').hidden = ev.estado !== 'valida';
  if (juzgado && juzgado !== s) limpiarVeredicto();
}

/** En práctica, el nombre y la semidesarrollada delatan la respuesta hasta acertar o pedirla. */
function escondido() {
  if (modo === 'libre') return false;
  return !(resuelto && resuelto.dibujo === historia.present && resuelto.objetivo === objetivo.value);
}

function limpiarVeredicto() {
  juzgado = null;
  $('l-veredicto').replaceChildren();
}

/** @typedef {'ok' | 'aviso' | 'mal' | 'info'} Clase */
/** @param {Clase} clase @param {string} titulo @param {string[]} detalles */
function veredicto(clase, titulo, detalles) {
  const d = document.createElement('div');
  d.className = `v ${clase}`;
  d.append(titulo);
  for (const t of detalles) {
    const small = document.createElement('small');
    small.textContent = t;
    d.append(small);
  }
  $('l-veredicto').replaceChildren(d);
  juzgado = historia.present;
}

function resolver() {
  resuelto = { dibujo: historia.present, objetivo: objetivo.value };
}

function comprobarDibujo() {
  const v = verificarDibujo(historia.present, objetivo.value);
  if (v.verdict === 'correcta') resolver();
  /** @type {Record<typeof v.verdict, [Clase, string]>} */
  const titulos = {
    correcta: ['ok', '✓ Correcto'], isomero: ['mal', '✗ Es un isómero'], distinta: ['mal', '✗ No coincide'],
    incompleto: ['info', '… Incompleto'], vacio: ['info', '… Falta dibujar'], sin_objetivo: ['info', '… No puedo pedir eso'],
  };
  const [clase, titulo] = titulos[v.verdict];
  veredicto(clase, titulo, [v.message]);
  informar();
}

function comprobarNombre() {
  const v = verificarNombreDelDibujo(historia.present, respuesta.value);
  if (v.verdict === 'correcta' || v.verdict === 'correcta_con_avisos') resolver();
  /** @type {Record<typeof v.verdict, [Clase, string]>} */
  const titulos = {
    correcta: ['ok', '✓ Correcto'], correcta_con_avisos: ['aviso', '✓ Es la estructura, pero mejora el nombre'],
    isomero: ['mal', '✗ Es un isómero'], distinta: ['mal', '✗ No coincide'], vacio: ['info', '… Falta tu nombre'],
    no_se_entiende: ['info', '… No lo entiendo todavía'], sin_estructura: ['info', '… Falta la estructura'],
  };
  const [clase, titulo] = titulos[v.verdict];
  const detalles = [v.message, ...v.notes.map((n) => `⚠ ${n}`)];
  if (v.student && (v.verdict === 'isomero' || v.verdict === 'distinta')) detalles.push(`Tu nombre se dibujaría así: ${v.student.semidesarrollada}`);
  veredicto(clase, titulo, detalles);
  informar();
}

/** @param {Modo} nuevo */
function cambiarModo(nuevo) {
  modo = nuevo;
  resuelto = null;
  limpiarVeredicto();
  document.querySelectorAll('.lz-modo').forEach((b) => b.setAttribute('aria-pressed', String(/** @type {HTMLElement} */ (b).dataset.modo === modo)));
  $('l-reto-dibujar').hidden = modo !== 'dibujar';
  $('l-reto-nombrar').hidden = modo !== 'nombrar';
  $('l-acc-dibujar').hidden = modo !== 'dibujar';
  $('l-acc-nombrar').hidden = modo !== 'nombrar';
  respuesta.value = '';
  // como en OrgoDraw, el ejercicio llega ya puesto
  if (modo === 'dibujar' && !objetivo.value.trim()) objetivo.value = otroEjercicio('');
  if (modo === 'nombrar') pedirDibujo();
  pintar();
}

/** Abre en modo libre una molécula escrita por nombre. @param {Sketch} state */
export function abrirEnLienzo(state) {
  cambiarModo('libre');
  showView('lienzo');
  cargarEnLienzo(state);
}

/** @param {Herramienta} h */
function elegirHerramienta(h) {
  herramienta = h;
  cerrarMenu();
  aviso('');
  document.querySelectorAll('.lz-tool[data-tool]').forEach((b) => b.setAttribute('aria-pressed', String(/** @type {HTMLElement} */ (b).dataset.tool === h)));
  $('l-linea').textContent = LINEAS[h];
}

function deshacer() {
  cerrarMenu();
  caja = null;
  historia = S.undo(historia);
  aviso('');
  pintar();
}

function rehacer() {
  cerrarMenu();
  caja = null;
  historia = S.redo(historia);
  aviso('');
  pintar();
}

function pedirDibujo() {
  const actual = S.evaluate(historia.present).nombre ?? '';
  const r = S.fromAnalysis(analyze(otroEjercicio(actual)));
  if (!r.ok) return;
  respuesta.value = '';
  resuelto = null;
  limpiarVeredicto();
  cargarEnLienzo(r.state);
}

$('l-deshacer').addEventListener('click', deshacer);
$('l-rehacer').addEventListener('click', rehacer);
/** @param {boolean} abierta */
function mostrarAyuda(abierta) {
  $('l-ayuda-panel').hidden = !abierta;
  $('l-ayuda').setAttribute('aria-expanded', String(abierta));
}
$('l-ayuda').addEventListener('click', () => mostrarAyuda(Boolean($('l-ayuda-panel').hidden)));
// La primera vez se muestra la mini guía animada (la preferencia es ligera y opcional).
try {
  if (!localStorage.getItem('lz-guia-vista')) {
    localStorage.setItem('lz-guia-vista', '1');
    mostrarAyuda(true);
  }
} catch { /* sin almacenamiento: la guía queda detrás de «Ayuda» */ }
document.querySelectorAll('.lz-tool[data-tool]').forEach((b) => b.addEventListener('click', () => elegirHerramienta(/** @type {Herramienta} */ (/** @type {HTMLElement} */ (b).dataset.tool))));
document.querySelectorAll('.lz-modo').forEach((b) => b.addEventListener('click', () => cambiarModo(/** @type {Modo} */ (/** @type {HTMLElement} */ (b).dataset.modo))));
$('l-limpiar').addEventListener('click', () => {
  cargarEnLienzo(S.emptySketch());
  aviso('Lienzo vacío. Puedes recuperarlo con «Deshacer».');
});
document.addEventListener('keydown', (e) => {
  if ($('vista-lienzo').hidden || !(e.ctrlKey || e.metaKey)) return;
  if (/** @type {HTMLElement} */ (e.target).matches('input[type=text], textarea')) return;
  const k = e.key.toLowerCase();
  if (k === 'z' && !e.shiftKey) {
    e.preventDefault();
    deshacer();
  } else if (k === 'y' || (k === 'z' && e.shiftKey)) {
    e.preventDefault();
    rehacer();
  }
});
$('l-a-nombre').addEventListener('click', () => {
  const ev = S.evaluate(historia.present);
  if (!ev.nombre) return;
  document.dispatchEvent(new CustomEvent('abrir-nombre', { detail: ev.nombre }));
  showView('nombre');
  window.scrollTo(0, 0);
});
objetivo.addEventListener('input', () => {
  limpiarVeredicto();
  informar();
});
objetivo.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') comprobarDibujo();
});
respuesta.addEventListener('input', limpiarVeredicto);
respuesta.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') comprobarNombre();
});
$('l-comprobar-dibujo').addEventListener('click', comprobarDibujo);
$('l-comprobar-nombre').addEventListener('click', comprobarNombre);
$('l-pista').addEventListener('click', () => veredicto('info', '💡 Pista', [pistaDibujo(historia.present, objetivo.value)]));
$('l-pedir-nombre').addEventListener('click', () => {
  objetivo.value = otroEjercicio(objetivo.value);
  resuelto = null;
  if (historia.present.mol.atoms.length) cargarEnLienzo(S.emptySketch());
  limpiarVeredicto();
  informar();
});
$('l-revelar-dibujo').addEventListener('click', () => {
  const t = leerObjetivo(objetivo.value);
  if (!t.ok) {
    veredicto('info', '… No puedo pedir eso', [t.reason]);
    return;
  }
  const r = S.fromAnalysis(t.analysis);
  if (!r.ok) return;
  cargarEnLienzo(r.state);
  resolver();
  veredicto('info', 'Respuesta', ['Así se dibuja. Con «Deshacer» vuelves a tu dibujo.']);
  informar();
});
$('l-pedir-dibujo').addEventListener('click', pedirDibujo);
$('l-revelar-nombre').addEventListener('click', () => {
  limpiarVeredicto();
  resolver();
  informar();
});
const semiIn = /** @type {HTMLInputElement} */ ($('l-semi-in'));
function dibujarSemi() {
  const r = S.fromSemi(semiIn.value);
  if (!r.ok) {
    aviso(r.reason);
    return;
  }
  caja = null;
  aplicar({ ok: true, state: r.state });
}
$('l-semi-dibujar').addEventListener('click', dibujarSemi);
semiIn.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') dibujarSemi();
});
// al mostrar la pestaña ya se conoce el ancho real
$('tab-lienzo').addEventListener('click', () => {
  caja = null;
  pintar();
});

elegirHerramienta('enlaces');
pintar();
