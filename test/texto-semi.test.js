import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/core/analyze.js';
import { textoSemi } from '../src/core/texto-semi.js';
import { renderSvg } from '../src/core/render.js';

const texto = (n, compress = false) => textoSemi(analyze(n), { compress });

test('sales: el texto muestra carboxilato y catión, no el ácido', () => {
  assert.equal(texto('acetato de sodio'), '⁻OOC–CH₃ Na⁺');
  assert.equal(texto('lactato de potasio'), '⁻OOC–CH(OH)–CH₃ K⁺');
  assert.equal(texto('acetato de sodio', true), '⁻OOC–CH₃ Na⁺');
});

test('sales largas: se puede comprimir sin perder la carga ni el catión', () => {
  assert.equal(texto('estearato de sodio', true), '⁻OOC–CH₂–(CH₂)₁₄–CH₂–CH₃ Na⁺');
  assert.equal(texto('estearato de sodio'), analyze('estearato de sodio').semidesarrollada);
});

test('polímeros: el texto es la unidad repetitiva, no el monómero', () => {
  for (const compress of [false, true]) {
    assert.equal(texto('polietileno', compress), '–[CH₂–CH₂]ₙ–');
    assert.equal(texto('poliestireno', compress), '–[CH₂–CH(C₆H₅)]ₙ–');
  }
});

test('compuestos normales y aromáticos conservan su texto', () => {
  assert.equal(texto('etanol'), analyze('etanol').semidesarrollada);
  assert.equal(texto('decano', true), 'CH₃–CH₂–(CH₂)₆–CH₂–CH₃');
  assert.equal(texto('tolueno'), analyze('tolueno').semidesarrollada);
});

test('el dibujo de una sal marca la carga del oxígeno', () => {
  const a = analyze('acetato de sodio');
  const svg = renderSvg(a.molecule, a.chain, { label: textoSemi(a) });
  assert.match(svg, />O⁻</);
  assert.match(svg, /aria-label="⁻OOC–CH₃ Na⁺"/);
});
