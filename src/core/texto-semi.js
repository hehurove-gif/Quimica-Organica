// @ts-check
/**
 * Texto semidesarrollado que corresponde a un análisis. No siempre se puede recalcular desde el
 * grafo: en un polímero el grafo es el monómero y en una sal falta el catión.
 */
import { semidesarrollada } from './render.js';
import { textoSal } from './salts.js';

/**
 * @param {import('./analyze.js').Analysis} a
 * @param {{ compress?: boolean }} [opts]
 * @returns {string}
 */
export function textoSemi(a, opts = {}) {
  const stored = a.semidesarrollada ?? '';
  if (!a.molecule || a.aromatic || a.notes.some((n) => n.type === 'polimero')) return stored;
  if (a.notes.some((n) => n.type === 'sal')) {
    if (!opts.compress) return stored;
    const acid = a.molecule.clone();
    for (const atom of acid.atoms) delete atom.q;
    const ion = stored.slice(stored.lastIndexOf(' ') + 1);
    return textoSal(semidesarrollada(acid, a.chain, { compress: true }), ion);
  }
  return semidesarrollada(a.molecule, a.chain, { compress: opts.compress });
}
