// Humo de la pestaña «Dibujar» (manual, no entra en `npm test`): npm start en otra terminal y
//   PLAYWRIGHT=/ruta/a/playwright/index.mjs CHROME=/usr/bin/google-chrome node tools/smoke-lienzo.mjs
// Dibuja con arrastres reales (ratón en escritorio; eventos táctiles por CDP en el móvil).
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright');
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
let fallos = 0;
const exigir = (cond, que) => { if (!cond) fallos++; console.log(cond ? 'ok  ' : 'MAL ', que); };

for (const movil of [false, true]) {
  const ctx = await b.newContext(movil ? { viewport: { width: 360, height: 760 }, hasTouch: true, isMobile: true } : { viewport: { width: 1000, height: 900 } });
  const p = await ctx.newPage();
  const cdp = movil ? await ctx.newCDPSession(p) : null;
  const errs = [];
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  await p.goto(process.env.URL || 'http://localhost:8080/index.html');
  await p.click('#tab-lienzo');
  console.log(movil ? '── dedo, 360 px' : '── ratón, 1000 px');

  /** Posición en pantalla de un blanco: {atom:n} o {pt:[i,j]} de la cuadrícula. */
  const donde = (t) => p.evaluate(async ({ t }) => {
    const S = await import('/src/core/sketch.js');
    const svg = document.querySelector('#l-svg svg');
    const m = svg.getScreenCTM();
    let x, y;
    if (t.atom !== undefined) {
      const c = document.querySelector(`#l-svg [data-toque="a${t.atom}"]`).getBoundingClientRect();
      return { x: c.x + c.width / 2, y: c.y + c.height / 2 };
    }
    const [i, j] = t.pt;
    x = i * S.DX; y = j * S.BOND + (Math.abs(i % 2) === 1 ? S.BOND / 2 : 0);
    return { x: m.a * x + m.e, y: m.d * y + m.f };
  }, { t });
  const ver = () => p.locator('#l-svg').scrollIntoViewIfNeeded();
  const arrastrar = async (a, c) => {
    await ver();
    const A = await donde(a); const B = await donde(c);
    if (movil) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: A.x, y: A.y }] });
      for (let k = 1; k <= 6; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: A.x + ((B.x - A.x) * k) / 6, y: A.y + ((B.y - A.y) * k) / 6 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await p.mouse.move(A.x, A.y); await p.mouse.down();
      await p.mouse.move((A.x + B.x) / 2, (A.y + B.y) / 2, { steps: 3 }); await p.mouse.move(B.x, B.y, { steps: 3 });
      await p.mouse.up();
    }
    await p.waitForTimeout(60);
  };
  const tocar = async (a) => {
    await ver();
    const A = await donde(a);
    if (movil) await p.touchscreen.tap(A.x, A.y); else await p.mouse.click(A.x, A.y);
    await p.waitForTimeout(60);
  };
  const tocarEnlace = async (x, y) => {
    await ver();
    const m = await p.evaluate(({ x, y }) => {
      const a = document.querySelector(`#l-svg [data-toque="a${x}"]`).getBoundingClientRect();
      const c = document.querySelector(`#l-svg [data-toque="a${y}"]`).getBoundingClientRect();
      return { x: (a.x + a.width / 2 + c.x + c.width / 2) / 2, y: (a.y + a.height / 2 + c.y + c.height / 2) / 2 };
    }, { x, y });
    if (movil) await p.touchscreen.tap(m.x, m.y); else await p.mouse.click(m.x, m.y);
    await p.waitForTimeout(60);
  };
  const elemento = async (atom, el) => { await tocar({ atom }); await p.click(`#l-menu button:text-is("${el}")`); await p.waitForTimeout(60); };
  const herramienta = (t) => p.click(`.lz-tool[data-tool="${t}"]`);
  const limpiar = async () => { if (await p.isEnabled('#l-limpiar')) await p.click('#l-limpiar'); await herramienta('enlaces'); };
  const nombre = async () => { await p.waitForTimeout(250); return ((await p.locator('#l-nombres dd').first().textContent().catch(() => '')) ?? '').trim(); };
  const comprobar = async (esperado) => {
    const n = await nombre();
    exigir(n === esperado, `${esperado.padEnd(26)} → ${n} | ${(await p.textContent('#l-semi')).trim()}`);
  };

  await limpiar();
  // 2-propanol
  await arrastrar({ pt: [0, 0] }, { pt: [1, 0] });
  await arrastrar({ atom: 1 }, { pt: [2, 0] });
  await arrastrar({ atom: 1 }, { pt: [1, 1] });
  await elemento(3, 'O');
  await comprobar('2-propanol');
  await p.screenshot({ path: `/tmp/lienzo-${movil ? 'movil' : 'pc'}.png`, fullPage: true });

  // ácido 2-metilpropanoico
  await limpiar();
  await arrastrar({ pt: [0, 0] }, { pt: [1, 0] });
  await arrastrar({ atom: 1 }, { pt: [2, 0] });
  await arrastrar({ atom: 1 }, { pt: [1, 1] });
  await arrastrar({ atom: 2 }, { pt: [3, 0] });
  await arrastrar({ atom: 2 }, { pt: [3, -1] });
  await elemento(4, 'O'); await elemento(5, 'O');
  await tocarEnlace(2, 4);
  await comprobar('ácido 2-metilpropanoico');

  // 3-hexino: el triple sale recto sin «Ordenar»
  await limpiar();
  await arrastrar({ pt: [0, 0] }, { pt: [1, 0] });
  await arrastrar({ atom: 1 }, { pt: [2, 0] });
  await arrastrar({ atom: 2 }, { pt: [3, -1] });
  await arrastrar({ atom: 3 }, { pt: [4, -1] });
  await arrastrar({ atom: 4 }, { pt: [5, -1] });
  await tocarEnlace(2, 3); await tocarEnlace(2, 3);
  await comprobar('3-hexino');

  // etanoato de metilo
  await limpiar();
  await arrastrar({ pt: [0, 0] }, { pt: [1, 0] });
  await arrastrar({ atom: 1 }, { pt: [1, 1] });
  await arrastrar({ atom: 1 }, { pt: [2, 0] });
  await arrastrar({ atom: 3 }, { pt: [3, 0] });
  await elemento(2, 'O'); await elemento(3, 'O');
  await tocarEnlace(1, 2);
  await comprobar('etanoato de metilo');

  // valencia, menú, borrar, deshacer
  await arrastrar({ atom: 1 }, { pt: [1, -1] });
  const av = (await p.textContent('#l-aviso')).trim();
  exigir(/enlaces/.test(av), `aviso de valencia: ${av.slice(0, 60)}`);
  await tocar({ atom: 0 });
  exigir(await p.isVisible('#l-menu'), 'tocar un átomo abre el menú de elementos');
  await p.keyboard.press('Escape');
  exigir(!(await p.isVisible('#l-menu')), 'Escape cierra el menú');
  await herramienta('borrar'); await tocarEnlace(3, 4);
  await p.waitForTimeout(250);
  exigir(/Incompleta/.test(await p.textContent('#l-estado')), 'borrar un enlace deja el dibujo incompleto');
  await p.click('#l-deshacer');
  await comprobar('etanoato de metilo');
  await p.click('#l-rehacer'); await p.click('#l-deshacer');

  // benceno y sustituyentes
  await limpiar();
  await herramienta('benceno'); await tocar({ pt: [0, 0] });
  await comprobar('benceno');
  await herramienta('enlaces');
  await arrastrar({ atom: 0 }, { pt: [2, 1] });
  await comprobar('tolueno');
  await arrastrar({ atom: 3 }, { pt: [-2, -1] });
  await elemento(7, 'O');
  await comprobar('4-metilfenol');
  await herramienta('benceno'); await tocar({ atom: 6 });
  exigir(/./.test(await p.textContent('#l-estado')), 'fenilo sobre un metilo: el lienzo responde');
  await herramienta('enlaces');

  // fórmula escrita
  await limpiar();
  await p.click('.lz-formula summary');
  await p.fill('#l-semi-in', 'CH3-CH(CH3)-CH2-OH'); await p.press('#l-semi-in', 'Enter');
  await comprobar('2-metil-1-propanol');
  await p.fill('#l-semi-in', 'CH2-CH3'); await p.click('#l-semi-dibujar');
  exigir(/escribiste 2 H/.test(await p.textContent('#l-aviso')), 'fórmula incorrecta: explica el error');

  // nombre → lienzo
  await p.click('#tab-nombre'); await p.fill('#nombre', '3-metilbutanal'); await p.click('#a-lienzo');
  await comprobar('3-metilbutanal');

  // práctica: dibuja este nombre
  await limpiar();
  await p.click('.lz-modo[data-modo="dibujar"]');
  exigir((await p.inputValue('#l-objetivo')).length > 2, `el ejercicio llega puesto: ${await p.inputValue('#l-objetivo')}`);
  await p.fill('#l-objetivo', '2-propanol');
  await arrastrar({ pt: [0, 0] }, { pt: [1, 0] });
  await arrastrar({ atom: 1 }, { pt: [2, 0] });
  await arrastrar({ atom: 1 }, { pt: [1, 1] });
  await p.waitForTimeout(250);
  exigir(!(await p.isVisible('#l-resultado')) && !(await p.isVisible('#l-estado')), 'práctica: no se ve nombre ni fórmula');
  await p.click('#l-pista'); exigir(/Pista/.test(await p.textContent('#l-veredicto')), `pista: ${(await p.textContent('#l-veredicto')).trim().slice(0, 90)}`);
  await p.click('#l-comprobar-dibujo');
  exigir(/Incompleto|isómero|No coincide|Correcto/.test(await p.textContent('#l-veredicto')), `veredicto: ${(await p.textContent('#l-veredicto')).trim().slice(0, 80)}`);
  await elemento(3, 'O');
  await p.click('#l-comprobar-dibujo');
  exigir(/Correcto/.test(await p.textContent('#l-veredicto')), 'dibujo correcto → ✓');
  await p.click('#l-pedir-nombre'); await p.waitForTimeout(150);
  exigir((await p.inputValue('#l-objetivo')) !== '2-propanol', 'otro ejercicio cambia el nombre');
  await p.click('#l-revelar-dibujo'); await p.waitForTimeout(250);
  exigir(await p.isVisible('#l-resultado'), 'ver la respuesta la muestra');

  // práctica: nombra este dibujo
  await p.click('.lz-modo[data-modo="nombrar"]'); await p.waitForTimeout(250);
  exigir(!(await p.isVisible('#l-resultado')), 'nombrar: el nombre está oculto');
  await p.fill('#l-respuesta', 'metano'); await p.click('#l-comprobar-nombre');
  exigir(/No coincide|isómero|Correcto/.test(await p.textContent('#l-veredicto')), 'nombrar: veredicto con un nombre errado');
  await p.click('#l-revelar-nombre'); await p.waitForTimeout(250);
  const resp = (await p.locator('#l-nombres dd').first().textContent()) ?? '';
  await p.fill('#l-respuesta', resp); await p.press('#l-respuesta', 'Enter');
  exigir((await p.textContent('#l-veredicto')).includes('✓'), `nombrar: acepta «${resp}»`);
  await p.screenshot({ path: `/tmp/lienzo-practica-${movil ? 'movil' : 'pc'}.png`, fullPage: true });
  await p.click('.lz-modo[data-modo="libre"]');

  const radio = await p.evaluate(() => Math.round(document.querySelector('#l-svg svg').getScreenCTM().a * 24 * 2));
  console.log('     diámetro táctil de un átomo (px):', radio,
    '| desborde horizontal:', await p.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    '| errores de consola:', errs.length ? errs : 'ninguno');
  if (errs.length) fallos++;
  await ctx.close();
}
await b.close();
console.log(fallos ? `${fallos} fallos` : 'sin fallos');
process.exitCode = fallos ? 1 : 0;
