// @ts-check
/** Pestañas de la aplicación. */
const VISTAS = /** @type {const} */ (['nombre', 'lienzo', 'constructor', 'reacciones']);

/** @param {(typeof VISTAS)[number]} cual */
export function showView(cual) {
  for (const v of VISTAS) {
    const sel = v === cual;
    const tab = /** @type {HTMLElement} */ (document.getElementById(`tab-${v}`));
    const panel = /** @type {HTMLElement} */ (document.getElementById(`vista-${v}`));
    tab.setAttribute('aria-selected', String(sel));
    panel.hidden = !sel;
  }
}

for (const v of VISTAS) document.getElementById(`tab-${v}`)?.addEventListener('click', () => showView(v));
