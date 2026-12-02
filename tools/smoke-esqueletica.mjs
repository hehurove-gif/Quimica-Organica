// Humo de la vista esquelética (manual, no entra en `npm test`): npm start en otra terminal y
//   PLAYWRIGHT=/ruta/a/playwright/index.mjs CHROME=/usr/bin/google-chrome node tools/smoke-esqueletica.mjs
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright');
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1000, height: 900 } });
const errs = [];
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
await p.goto(process.env.URL || 'http://localhost:8080/index.html');
const esq = 'input[name="formula-tipo"][value="esqueletica"]';
const estado = async (n) => console.log(n.padEnd(34), '| título:', await p.textContent('#titulo-dibujo'),
  '| deshabilitada:', await p.isDisabled(esq), '| comprimir visible:', await p.isVisible('#comp-caja'),
  '| átomos:', await p.locator('#svg .atom').count(), '| nota visible:', await p.isVisible('#formula-nota'));
await p.check(esq);
let i = 0;
for (const n of ['5-fluoro-2-metil-1-yodohexano', '3-hexino', 'ácido 2-aminopropanoico', 'etanoato de isobutilo', 'N,N-dimetil-2-propanamina', 'metano', 'tolueno', 'acetato de sodio', 'polietileno', '2-buten-1-ol']) {
  await p.fill('#nombre', n);
  await estado(n);
  await p.locator('.dibujo').first().screenshot({ path: `/tmp/esq-${i++}.png` });
}
// resaltado cruzado: pasar sobre un vértice de carbono
await p.fill('#nombre', '2-metilpentano');
await p.hover('#svg .vertex >> nth=1');
console.log('resaltados al señalar un vértice:', await p.locator('.hl').count());
// volver a semidesarrollada
await p.check('input[name="formula-tipo"][value="semi"]');
await estado('de vuelta a semidesarrollada');
// pantalla angosta
await p.setViewportSize({ width: 360, height: 800 });
await p.check(esq);
console.log('360 px, desborde horizontal de la página:', await p.evaluate(() => document.documentElement.scrollWidth - innerWidth));
await p.screenshot({ path: '/tmp/esq-movil.png', fullPage: false });
console.log('errores de consola:', errs.length ? errs : 'ninguno');
await b.close();
