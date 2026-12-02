// Humo de la pestaña «Dibujar» (manual, no entra en `npm test`): npm start en otra terminal y
//   PLAYWRIGHT=/ruta/a/playwright/index.mjs CHROME=/usr/bin/google-chrome node tools/smoke-lienzo.mjs
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright');
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
let fallos = 0;

for (const movil of [false, true]) {
  const ctx = await b.newContext(movil ? { viewport: { width: 360, height: 760 }, hasTouch: true, isMobile: true } : { viewport: { width: 1000, height: 900 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  await p.goto(process.env.URL || 'http://localhost:8080/index.html');
  await p.click('#tab-lienzo');
  console.log(movil ? '── toque, 360 px' : '── ratón, 1000 px');

  /** Toca el centro real del objetivo, para comprobar que nada lo tapa. */
  const tocar = async (clave) => {
    const loc = p.locator(`#l-svg [data-toque="${clave}"]`);
    await p.locator('#l-svg').scrollIntoViewIfNeeded();
    const r = await loc.evaluate((n) => { const q = n.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2, w: q.width }; });
    if (movil) await p.touchscreen.tap(r.x, r.y);
    else await p.mouse.click(r.x, r.y);
    return r;
  };
  const herramienta = (v) => p.check(`input[name="l-herramienta"][value="${v}"]`, { force: true });
  const elemento = (v) => p.check(`input[name="l-elemento"][value="${v}"]`, { force: true });
  const limpiar = async () => { if (await p.isEnabled('#l-limpiar')) await p.click('#l-limpiar'); await herramienta('dibujar'); await elemento('C'); };
  const nombre = async () => { await p.waitForTimeout(220); return (await p.locator('#l-nombres dd').first().textContent().catch(() => '')) ?? ''; };
  const comprobar = async (esperado) => {
    const n = await nombre();
    const semi = await p.textContent('#l-semi');
    const bien = n === esperado;
    if (!bien) fallos++;
    console.log(bien ? 'ok  ' : 'MAL ', esperado.padEnd(28), '→', n, '|', semi);
  };

  await limpiar();
  const diam = (await tocar('fondo'), await tocar('a0'), await tocar('a1')).w;
  await elemento('O'); await tocar('a1');
  await comprobar('2-propanol');
  await p.screenshot({ path: `/tmp/lienzo-${movil ? 'movil' : 'pc'}.png`, fullPage: true });

  await limpiar();
  await tocar('fondo'); await tocar('a0'); await tocar('a1'); await tocar('a1'); // C0-C1(-C2)(-C3)
  await elemento('O'); await tocar('a3'); await tocar('a3');
  await tocar('e3-4');
  await comprobar('ácido 2-metilpropanoico');

  await limpiar();
  await tocar('fondo');
  for (let i = 0; i < 5; i++) await tocar(`a${i}`);
  await tocar('e2-3'); await tocar('e2-3');
  await comprobar('3-hexino');
  console.log('     sugiere ordenar:', await p.isVisible('#l-sugerir-ordenar'));
  await p.click('#l-ordenar');
  await p.waitForTimeout(220);
  console.log('     tras ordenar sigue sugiriendo:', await p.isVisible('#l-sugerir-ordenar'));

  await limpiar();
  await tocar('fondo'); await tocar('a0');
  await elemento('O'); await tocar('a1'); await tocar('a1');
  await tocar('e1-3');
  await elemento('C'); await tocar('a2');
  await comprobar('etanoato de metilo');

  // valencia, borrar, unir, deshacer
  await elemento('C'); await tocar('a1'); await tocar('a1');
  console.log('     aviso de valencia:', await p.textContent('#l-aviso'));
  await herramienta('borrar'); await tocar('e1-2');
  await p.waitForTimeout(220);
  console.log('     al partir:', (await p.textContent('#l-estado')).trim());
  await herramienta('unir'); await tocar('a1'); await tocar('a2');
  await comprobar('etanoato de metilo');
  await p.click('#l-deshacer'); await p.click('#l-deshacer');
  await comprobar('etanoato de metilo');
  await herramienta('cambiar'); await elemento('N'); await tocar('a0');
  console.log('     cambiar CH3 por N:', await nombre(), '|', (await p.textContent('#l-estado')).trim().slice(0, 90));

  // teclado
  if (!movil) {
    await limpiar();
    await p.focus('#l-svg [data-toque="fondo"]');
    await p.keyboard.press('Enter');
    await p.focus('#l-svg [data-toque="a0"]');
    await p.keyboard.press('Enter');
    await p.keyboard.press('Enter');
    await comprobar('propano');
    await p.keyboard.press('Control+z');
    await comprobar('etano');
  }
  if (movil) { await p.click('#l-deshacer'); await p.waitForTimeout(220); }
  await p.click('#l-a-nombre');
  console.log('     «ver explicación» abre:', await p.inputValue('#nombre'), await p.isVisible('#vista-nombre'));
  await p.click('#tab-lienzo');

  await limpiar();
  await p.fill('#l-semi-in', 'CH3-CH(CH3)-CH2-OH');
  await p.press('#l-semi-in', 'Enter');
  await comprobar('2-metil-1-propanol');
  await p.fill('#l-semi-in', 'CH2-CH3');
  await p.click('#l-semi-dibujar');
  console.log('     aviso fórmula mala:', (await p.textContent('#l-aviso')).slice(0, 60));
  await limpiar();
  await elemento('Ph'); await tocar('fondo');
  await comprobar('benceno');
  await elemento('C'); await tocar('a0');
  await comprobar('tolueno');
  await elemento('O'); await tocar('a3');
  await comprobar('4-metilfenol');
  // ida y vuelta: nombre → lienzo
  await p.click('#tab-nombre');
  await p.fill('#nombre', '3-metilbutanal');
  await p.click('#a-lienzo');
  await comprobar('3-metilbutanal');
  await p.fill('#nombre', 'acetato de sodio').catch(() => {});
  const oculto = async () => !(await p.isVisible('#l-resultado')) && !(await p.isVisible('#l-estado'));
  const juicio = async () => (await p.textContent('#l-veredicto')).trim().slice(0, 110);
  const exigir = (cond, que) => { if (!cond) fallos++; console.log(cond ? 'ok  ' : 'MAL ', que); };
  // práctica: dibuja un nombre
  await limpiar();
  await p.check('input[name="l-modo"][value="dibujar"]', { force: true });
  await p.fill('#l-objetivo', '2-propanol');
  await tocar('fondo'); await tocar('a0'); await tocar('a1');
  await elemento('O'); await tocar('a2');
  await p.waitForTimeout(220);
  exigir(await oculto(), 'práctica: no muestra nombre ni semidesarrollada');
  await p.click('#l-comprobar-dibujo');
  console.log('     ', await juicio());
  exigir(await oculto(), 'tras fallar sigue oculto');
  await p.click('#l-revelar-dibujo'); await p.waitForTimeout(220);
  exigir(!(await oculto()), 'revelar muestra la respuesta');
  await comprobar('2-propanol');
  await p.click('#l-deshacer'); await p.waitForTimeout(220);
  exigir(await oculto() && (await juicio()) === '', 'al cambiar el dibujo se vuelve a ocultar');
  await p.click('#l-pedir-nombre'); await p.waitForTimeout(220);
  console.log('      nombre pedido:', await p.inputValue('#l-objetivo'));
  // práctica: nombra un dibujo
  await p.check('input[name="l-modo"][value="nombrar"]', { force: true });
  await p.click('#l-pedir-dibujo'); await p.waitForTimeout(220);
  exigir(await oculto(), 'nombrar: oculto al pedir un dibujo');
  await p.fill('#l-respuesta', 'metano');
  await p.click('#l-comprobar-nombre'); await p.waitForTimeout(220);
  console.log('     ', await juicio());
  exigir(await oculto(), 'nombrar: sigue oculto tras fallar');
  await p.click('#l-revelar-nombre'); await p.waitForTimeout(220);
  const resp = (await p.locator('#l-nombres dd').first().textContent()) ?? '';
  await p.fill('#l-respuesta', resp);
  await p.press('#l-respuesta', 'Enter');
  exigir((await juicio()).startsWith('✓'), `nombrar: acepta «${resp}»`);
  await p.screenshot({ path: `/tmp/lienzo-practica-${movil ? 'movil' : 'pc'}.png`, fullPage: true });
  await p.check('input[name="l-modo"][value="libre"]', { force: true });

  console.log('     diámetro del objetivo de átomo (px):', Math.round(diam),
    '| desborde horizontal:', await p.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    '| errores de consola:', errs.length ? errs : 'ninguno');
  if (errs.length) fallos++;
  await ctx.close();
}
await b.close();
console.log(fallos ? `${fallos} fallos` : 'sin fallos');
process.exitCode = fallos ? 1 : 0;
