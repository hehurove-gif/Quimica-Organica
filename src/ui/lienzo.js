// @ts-check
/**
 * Pestaña «Dibujar»: pinta el estado de `core/sketch.js` y traduce toques, clics y teclado a sus
 * operaciones. Aquí no hay química: lo que se puede hacer lo decide el núcleo.
 */
import * as S from '../core/sketch.js';
import { skeletalSvgAt } from '../core/skeletal.js';
import { showView } from './vistas.js';
import { analyze } from '../core/analyze.js';
import { leerObjetivo, otroEjercicio, verificarDibujo, verificarNombreDelDibujo } from '../core/practica.js';

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const NS = 'http://www.w3.org/2000/svg';

let historia = S.createHistory();
/** Primer átomo elegido con la herramienta «Unir». @type {number | null} */
let unirDesde = null;
/** Caja visible: solo crece mientras se dibuja, para que el dibujo no salte con cada toque. */
let caja = /** @type {{ x: number, y: number, w: number, h: number } | null} */ (null);
/** Elemento que debe recuperar el foco tras repintar (uso con teclado). @type {string | null} */
let foco = null;
let temporizador = 0;

/** Práctica: dibujo y objetivo para los que ya se puede ver la respuesta. */
let resuelto = /** @type {{ dibujo: import('../core/sketch.js').Sketch, objetivo: string } | null} */ (null);
/** Dibujo al que se refiere el veredicto en pantalla. */
let juzgado = /** @type {import('../core/sketch.js').Sketch | null} */ (null);
const objetivo = /** @type {HTMLInputElement} */ ($('l-objetivo'));
const respuesta = /** @type {HTMLInputElement} */ ($('l-respuesta'));

const elegido = (/** @type {string} */ nombre) => /** @type {HTMLInputElement} */ (document.querySelector(`input[name="${nombre}"]:checked`)).value;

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
  historia = S.commit(historia, r.state);
  aviso('');
  pintar();
  return true;
}

/** Sustituye el dibujo. Se puede deshacer. @param {import('../core/sketch.js').Sketch} state */
function cargarEnLienzo(state) {
  unirDesde = null;
  caja = null;
  historia = S.commit(historia, state);
  aviso('');
  pintar();
}

function calcularCaja() {
  const angosto = $('l-svg').clientWidth < 500;
  const base = { w: angosto ? 340 : 520, h: 300 };
  const pts = [...historia.present.pos.values()];
  if (!pts.length) {
    caja = { x: -base.w / 2, y: -base.h / 2, ...base };
    return caja;
  }
  const m = 48;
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

/**
 * Zona de toque invisible y grande, accesible con teclado.
 * @param {SVGElement} forma @param {string} clave @param {string} etiqueta @param {() => void} accion
 */
function tocable(forma, clave, etiqueta, accion) {
  forma.setAttribute('tabindex', '0');
  forma.setAttribute('role', 'button');
  forma.setAttribute('aria-label', etiqueta);
  forma.setAttribute('data-toque', clave);
  const usar = () => {
    foco = clave;
    accion();
  };
  forma.addEventListener('click', (e) => {
    e.stopPropagation();
    usar();
  });
  forma.addEventListener('keydown', (e) => {
    const k = /** @type {KeyboardEvent} */ (e).key;
    if (k === 'Enter' || k === ' ') {
      e.preventDefault();
      usar();
    }
  });
}

/** @param {number} id */
function tocarAtomo(id) {
  const s = historia.present;
  const herramienta = elegido('l-herramienta');
  const el = elegido('l-elemento');
  if (el === 'Ph' && herramienta !== 'dibujar') aviso('El anillo de benceno solo se añade con la herramienta «Dibujar».');
  else if (herramienta === 'dibujar') aplicar(el === 'Ph' ? S.addPhenyl(s, id) : S.addBonded(s, id, el));
  else if (herramienta === 'cambiar') aplicar(S.setElement(s, id, el));
  else if (herramienta === 'borrar') {
    caja = null;
    aplicar(S.removeAtom(s, id));
  } else if (unirDesde === null) {
    unirDesde = id;
    aviso('Ahora toca el otro átomo que quieres unir.');
    pintar();
  } else {
    const a = unirDesde;
    unirDesde = null;
    if (!aplicar(S.connect(s, a, id))) pintar();
  }
}

/** @param {number} a @param {number} b */
function tocarEnlace(a, b) {
  const s = historia.present;
  const herramienta = elegido('l-herramienta');
  if (herramienta === 'borrar') aplicar(S.removeBond(s, a, b));
  else if (herramienta === 'dibujar') aplicar(S.cycleBond(s, a, b));
  else aviso('Para cambiar el tipo de enlace usa la herramienta «Dibujar».');
}

function botones() {
  /** @type {HTMLButtonElement} */ ($('l-deshacer')).disabled = !historia.past.length;
  /** @type {HTMLButtonElement} */ ($('l-rehacer')).disabled = !historia.future.length;
  /** @type {HTMLButtonElement} */ ($('l-ordenar')).disabled = historia.present.mol.atoms.length < 2;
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
  svg.setAttribute('aria-label', s.mol.atoms.length ? (elegido('l-modo') === 'libre' ? `Dibujo de ${s.mol.formula()}` : 'Dibujo en el lienzo') : 'Lienzo vacío');

  if (!s.mol.atoms.length) {
    const t = svgEl('text', { x: 0, y: 0, 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'l-vacio' });
    t.textContent = 'Toca aquí para poner el primer átomo';
    const fondo = /** @type {SVGElement} */ (svgEl('rect', { x: c.x, y: c.y, width: c.w, height: c.h, class: 'l-toque' }));
    tocable(fondo, 'fondo', 'Poner el primer átomo', () => {
      // a la izquierda: la cadena crece hacia la derecha
      const el = elegido('l-elemento');
      const donde = { x: c.x + c.w * 0.22, y: 0 };
      aplicar(el === 'Ph' ? S.addRing(historia.present, donde) : S.addLoose(historia.present, el, donde));
    });
    svg.append(t, fondo);
  } else {
    const capa = svgEl('g', { class: 'l-capa' });
    for (const b of s.mol.bonds) {
      const p = /** @type {{ x: number, y: number }} */ (s.pos.get(b.a));
      const q = /** @type {{ x: number, y: number }} */ (s.pos.get(b.b));
      const linea = /** @type {SVGElement} */ (svgEl('line', { x1: p.x, y1: p.y, x2: q.x, y2: q.y, class: 'l-toque l-enlace' }));
      const tipo = ['', 'sencillo', 'doble', 'triple'][b.order];
      tocable(linea, `e${b.a}-${b.b}`, `Enlace ${tipo} entre ${s.mol.element(b.a)} ${b.a + 1} y ${s.mol.element(b.b)} ${b.b + 1}`, () => tocarEnlace(b.a, b.b));
      capa.append(linea);
    }
    for (const a of s.mol.atoms) {
      const p = /** @type {{ x: number, y: number }} */ (s.pos.get(a.id));
      const punto = /** @type {SVGElement} */ (svgEl('circle', { cx: p.x, cy: p.y, r: 21, class: `l-toque l-atomo${unirDesde === a.id ? ' elegido' : ''}` }));
      const h = s.mol.implicitH(a.id);
      tocable(punto, `a${a.id}`, elegido('l-modo') === 'libre' ? `${a.el} ${a.id + 1}, ${s.mol.bondSum(a.id)} enlaces, ${h} hidrógenos` : `${a.el} ${a.id + 1}`, () => tocarAtomo(a.id));
      capa.append(punto);
    }
    svg.append(capa);
  }
  if (foco && box.contains(document.activeElement) === false && document.body === document.activeElement) {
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
  $('l-sugerir-ordenar').hidden = !(s.mol.isTree() && S.hasBentLinear(s));
  if (juzgado && juzgado !== s) limpiarVeredicto();
}

/** En práctica, el nombre y la semidesarrollada delatan la respuesta hasta acertar o pedirla. */
function escondido() {
  if (elegido('l-modo') === 'libre') return false;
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

function cambiarModo() {
  const modo = elegido('l-modo');
  resuelto = null;
  limpiarVeredicto();
  $('l-reto-dibujar').hidden = modo !== 'dibujar';
  $('l-reto-nombrar').hidden = modo !== 'nombrar';
  respuesta.value = '';
  informar();
}

/** Abre en modo libre una molécula escrita por nombre. @param {import('../core/sketch.js').Sketch} state */
export function abrirEnLienzo(state) {
  /** @type {HTMLInputElement} */ (document.querySelector('input[name="l-modo"][value="libre"]')).checked = true;
  cambiarModo();
  showView('lienzo');
  cargarEnLienzo(state);
}

function deshacer() {
  unirDesde = null;
  caja = null;
  historia = S.undo(historia);
  aviso('');
  pintar();
}

function rehacer() {
  unirDesde = null;
  caja = null;
  historia = S.redo(historia);
  aviso('');
  pintar();
}

$('l-deshacer').addEventListener('click', deshacer);
$('l-rehacer').addEventListener('click', rehacer);
$('l-ordenar').addEventListener('click', () => {
  const r = S.tidy(historia.present);
  if (r.ok) caja = null;
  aplicar(r);
});
$('l-limpiar').addEventListener('click', () => {
  cargarEnLienzo(S.emptySketch());
  aviso('Lienzo vacío. Puedes recuperarlo con «Deshacer».');
});
document.querySelectorAll('input[name="l-herramienta"]').forEach((r) =>
  r.addEventListener('change', () => {
    unirDesde = null;
    aviso('');
    pintar();
  }),
);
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
document.querySelectorAll('input[name="l-modo"]').forEach((r) => r.addEventListener('change', cambiarModo));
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
$('l-pedir-nombre').addEventListener('click', () => {
  objetivo.value = otroEjercicio(objetivo.value);
  resuelto = null;
  if (historia.present.mol.atoms.length) cargarEnLienzo(S.emptySketch());
  limpiarVeredicto();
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
$('l-pedir-dibujo').addEventListener('click', () => {
  const actual = S.evaluate(historia.present).nombre ?? '';
  const r = S.fromAnalysis(analyze(otroEjercicio(actual)));
  if (!r.ok) return;
  respuesta.value = '';
  resuelto = null;
  cargarEnLienzo(r.state);
});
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
  unirDesde = null;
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

pintar();
