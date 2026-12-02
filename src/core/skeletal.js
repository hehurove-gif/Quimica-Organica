// @ts-check
/**
 * Fórmula esquelética (taquigráfica o de líneas): cada vértice o extremo sin letra es un
 * carbono, sus hidrógenos no se escriben y las líneas son los enlaces. Los demás átomos
 * se escriben con sus hidrógenos (OH, NH₂, Br).
 *
 * El dibujo recibe las posiciones aparte, para poder reutilizarlo con las de un lienzo.
 */
import { atomLabel, esc, layout, locantSide } from './render.js';

/**
 * @typedef {import('./molecule.js').Molecule} Molecule
 * @typedef {{ x: number, y: number }} Pt
 * @typedef {{ t: string, sub: boolean }} Span
 * @typedef {{ bond?: number, fontSize?: number, locants?: boolean, chain?: number[] }} SkeletalOptions
 */

/**
 * ¿El átomo lleva letra? Todo lo que no es carbono; y el carbono si está solo (metano),
 * porque sin enlaces no habría nada que dibujar.
 * @param {Molecule} mol @param {number} id
 */
export function isLabeled(mol, id) {
  return mol.element(id) !== 'C' || mol.neighbors(id).length === 0;
}

/**
 * ¿Esta vista puede mostrar el resultado del análisis sin perder información? Solo cadenas sin
 * cargas: en anillos todavía no hay dibujo, en una sal se perderían la carga y el catión, y en
 * un polímero se vería solo el monómero.
 * @param {Pick<import('./analyze.js').Analysis, 'molecule' | 'aromatic' | 'notes'>} a
 */
export function supportsSkeletal(a) {
  if (!a.molecule || a.aromatic || a.notes.some((n) => n.type === 'polimero')) return false;
  return a.molecule.isTree() && a.molecule.atoms.every((at) => !at.q);
}

/**
 * SVG esquelético de una molécula con posiciones dadas.
 * Usa los mismos `data-atom` / `data-bond` que el dibujo semidesarrollado.
 * @param {Molecule} mol
 * @param {Map<number, Pt>} pos
 * @param {SkeletalOptions} [opts] `chain` solo se usa para la numeración
 * @returns {string}
 */
export function skeletalSvgAt(mol, pos, opts = {}) {
  const fs = opts.fontSize ?? 20;
  const half = fs * 0.45;
  const f = (/** @type {number} */ v) => v.toFixed(1);
  const at = (/** @type {number} */ id) => /** @type {Pt} */ (pos.get(id));
  const widthOf = (/** @type {Span[]} */ spans) => spans.reduce((s, l) => s + l.t.length * (l.sub ? 0.5 : 0.68) * fs, 0);

  /**
   * Texto y caja de cada átomo con letra. El símbolo del elemento queda centrado en el vértice
   * (los H se extienden a un lado), así los enlaces apuntan al elemento y no a la H.
   * @type {Map<number, { spans: Span[], left: number, right: number }>}
   */
  const labels = new Map();
  for (const a of mol.atoms) {
    if (!isLabeled(mol, a.id)) continue;
    const spans = atomLabel(mol, a.id, pos);
    const w = widthOf(spans);
    const symbol = widthOf([{ t: a.el, sub: false }]);
    const elementLast = spans[spans.length - 1].t === a.el && spans.length > 1;
    const left = elementLast ? w - symbol / 2 : symbol / 2;
    labels.set(a.id, { spans, left, right: w - left });
  }

  /** Distancia desde el vértice hasta salir de la caja de la letra en la dirección (ux, uy). */
  const trim = (/** @type {number} */ id, /** @type {number} */ ux, /** @type {number} */ uy) => {
    const l = labels.get(id);
    if (!l) return 0;
    const side = ux > 0 ? l.right : l.left;
    const tx = Math.abs(ux) > 1e-6 ? (side + 2) / Math.abs(ux) : Infinity;
    const ty = Math.abs(uy) > 1e-6 ? (half + 2) / Math.abs(uy) : Infinity;
    return Math.min(tx, ty);
  };

  /** @type {string[]} */
  const lines = [];
  for (const b of mol.bonds) {
    const pa = at(b.a);
    const pb = at(b.b);
    const len = Math.hypot(pb.x - pa.x, pb.y - pa.y) || 1;
    const ux = (pb.x - pa.x) / len;
    const uy = (pb.y - pa.y) / len;
    const ta = trim(b.a, ux, uy);
    const tb = trim(b.b, -ux, -uy);
    const offsets = b.order === 3 ? [-4.5, 0, 4.5] : b.order === 2 ? [-3, 3] : [0];
    for (const o of offsets) {
      const ox = -uy * o;
      const oy = ux * o;
      lines.push(
        `<line data-bond="${b.a}-${b.b}" x1="${f(pa.x + ux * ta + ox)}" y1="${f(pa.y + uy * ta + oy)}" x2="${f(pb.x - ux * tb + ox)}" y2="${f(pb.y - uy * tb + oy)}"/>`,
      );
    }
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  /** @type {string[]} */
  const atoms = [];
  for (const a of mol.atoms) {
    const p = at(a.id);
    const l = labels.get(a.id);
    const left = l ? l.left : 0;
    const right = l ? l.right : 0;
    minX = Math.min(minX, p.x - left);
    maxX = Math.max(maxX, p.x + right);
    minY = Math.min(minY, p.y - half);
    maxY = Math.max(maxY, p.y + half);
    if (!l) {
      // carbono sin letra: zona invisible para señalarlo; solo se ve al resaltarlo
      atoms.push(`<g class="atom vertex el-C" data-atom="${a.id}"><circle class="hit" cx="${f(p.x)}" cy="${f(p.y)}" r="${f(fs * 0.45)}"/></g>`);
      continue;
    }
    let inner = '';
    let lowered = false;
    for (const s of l.spans) {
      if (s.sub) {
        inner += `<tspan dy="${f(fs * 0.22)}" font-size="${f(fs * 0.72)}">${s.t}</tspan>`;
        lowered = true;
      } else {
        inner += lowered ? `<tspan dy="${f(-fs * 0.22)}">${s.t}</tspan>` : s.t;
        lowered = false;
      }
    }
    const w = l.left + l.right;
    const cx = p.x + (l.right - l.left) / 2;
    atoms.push(
      `<g class="atom el-${a.el}" data-atom="${a.id}"><rect class="hit" x="${f(cx - w / 2 - 3)}" y="${f(p.y - half - 3)}" width="${f(w + 6)}" height="${f(half * 2 + 6)}" rx="4"/><text x="${f(cx)}" y="${f(p.y)}">${inner}</text></g>`,
    );
  }

  /** @type {string[]} */
  const locs = [];
  const chain = opts.chain;
  if (opts.locants && chain) {
    chain.forEach((id, i) => {
      const p = at(id);
      const y = p.y + locantSide(pos, chain, i) * (half + 8);
      minY = Math.min(minY, y - 7);
      maxY = Math.max(maxY, y + 7);
      locs.push(`<text class="locant" x="${f(p.x)}" y="${f(y)}">${i + 1}</text>`);
    });
  }

  const pad = 22;
  const W = Math.round(maxX - minX + pad * 2);
  const H = Math.round(maxY - minY + pad * 2);
  const label = esc(`Fórmula esquelética de ${mol.formula()}`);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" class="mol esqueletica" viewBox="${f(minX - pad)} ${f(minY - pad)} ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${label}">` +
    `<g class="bonds" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" fill="none">${lines.join('')}</g>` +
    `<g class="atoms" font-family="Helvetica, Arial, sans-serif" font-size="${fs}" fill="currentColor" text-anchor="middle" dominant-baseline="central">${atoms.join('')}</g>` +
    (locs.length ? `<g class="locants" font-family="Helvetica, Arial, sans-serif" font-size="${f(fs * 0.55)}" fill="currentColor" opacity="0.55" text-anchor="middle" dominant-baseline="central">${locs.join('')}</g>` : '') +
    `</svg>`
  );
}

/**
 * SVG esquelético con el acomodo automático en zigzag (cadena principal de izquierda a derecha).
 * @param {Molecule} mol
 * @param {number[]} chain
 * @param {Omit<SkeletalOptions, 'chain'>} [opts]
 */
export function renderSkeletal(mol, chain, opts = {}) {
  return skeletalSvgAt(mol, layout(mol, chain, opts.bond ?? 56), { ...opts, chain });
}
