# Resultados de la ejecución del plan de pruebas (v0.3)

Fecha: 2026-11-21 (v0.2: 2026-11-18) · Comandos: `npm test`, `npm run typecheck`, `python3 tools/check_golden.py`.

## Vista esquelética (2026-11-29, rama `esqueletico`)

`npm test`: 507/507 · `npm run typecheck`: limpio · humo en Chrome (`smoke-esqueletica.mjs`, `smoke-ui.mjs`, `smoke-reacciones.mjs`): sin errores de consola; a 360 px la página no se desborda en horizontal. Capturas de una muestra revisadas por el asistente. Falta probar en un teléfono real.

Las secciones siguientes son de la v0.3.

## Resumen

| Comprobación | Resultado |
|---|---|
| `npm test` | 414 pruebas: **414 pasan, 0 fallan, 0 `todo`** (incluye aromáticos, propiedad con semilla fija y cobertura del plan de Química III) |
| `npm run typecheck` | limpio |
| `tools/check_golden.py` (fórmulas calculadas aparte, en Python) | 118 compuestos / 223 nombres + 46 aromáticos / 74 nombres, **0 discrepancias** |
| UI en Chrome headless | alqueno+alcohol, ácido, incompleto y fuera de alcance se muestran como se espera (captura revisada a mano) |

## Matriz plan → ejecución

| ID | Estado | Dónde |
|---|---|---|
| T0 regresión v0.1 | ✅ | pruebas previas, ajustadas solo donde una función pasó de «fuera de alcance» a soportada (`propanol`, `2-buteno`, CH₃OH, eteno) |
| T1 SMILES/molécula | ✅ | `smiles.test.js`, `molecule.test.js` |
| T2 parser | ✅ | `parser.test.js`, `funciones.test.js` |
| T3 constructor | ✅ | `funciones.test.js` (omisión de localizadores, errores específicos) |
| T4 nombres | ✅ | `namer-funciones.test.js` (22 estructuras × 2 estilos) |
| T5 casos de oro | ✅ | `oro.test.js` + `test/oro.json`. Meta del plan (90 / 200) alcanzada: **115 / 215** (30 compuestos nuevos de T10). |
| T6 propiedad | ✅ | `propiedad-funciones.test.js`, 3000 moléculas con semilla fija |
| T7 diagnósticos | ✅ parcial | grupo principal, enlaces múltiples, numeración, alfabético; falta un caso por cada criterio de desempate |
| T8 render | ✅ | `render-funciones.test.js` |
| T9 UI | 🟡 | revisada con Chrome headless a mano; **no automatizada** y sin auditoría de errores de consola |
| T10 éteres/ésteres/aminas/amidas | ✅ | `build-t10.test.js` (36), `explain-t10.test.js` (33), `namer-t10.test.js` (40), `render-t10.test.js` (35), `tier2.test.js` (8, antes `todo`) |
| T11 constructor visual / «verifica mi respuesta» | ✅ | `construct.test.js` (26), `construct-ring.test.js` (5); UI con `tools/smoke-ui.mjs` |
| T12 benceno y derivados (plan Química III) | ✅ | `molecule-ring.test.js`, `aromatic-build.test.js` (26), `aromatic-name.test.js` (incluye ida y vuelta exhaustiva), `aromatic-analyze.test.js`, `plan-quimica-iii.test.js`, `oro-aromaticos.test.js` (46 compuestos / 74 nombres), `aromatic-variantes.test.js` (equivalentes y nombres comunes, 2000 anillos), `aromatic-propiedad.test.js` (4000 anillos al azar ×2, 12 simetrías, constructor, fuzz de entradas) |

| T13 reacciones (compendio, 12 tipos) | ✅ | `balance.test.js` (balanceo exacto, operaciones de grafo, especies), `reacciones.test.js` (tabla de oro `oro-reacciones.json`: 60 ejemplos, 57 reaccionan y 3 se declaran fuera de alcance; negativos; ida y vuelta de nombres; dibujo) |

## Hallazgos durante la ejecución

### Reacciones (23–26-nov)

- **Error del compendio, oxidación ej. 2:** el nombre decía 3-metil-2-pentanol pero la estructura dibujada es 2-metil-3-pentanol. La tabla de oro conserva la estructura y corrige el nombre.
- **Fuera de alcance declarado (3 de 60):** ciclopentano (halogenación ej. 5), ciclohexeno (hidrogenación ej. 5) y benzoato de metilo (saponificación ej. 5). El motor devuelve `fuera_de_alcance` sin producto.
- **Error propio detectado por la prueba de dibujo/UI:** `renderSvg` entraba en recursión infinita con moléculas de anillo (estireno). La pestaña ahora usa el dibujo aromático propio y una prueba recorre todas las especies acíclicas.
- **Decisiones de diseño:** Cl₂ muestra mezcla (el compendio marcaba «principal»); Markovnikov con empate de H devuelve ambos productos; alcohol terciario devuelve `sin_reaccion` con explicación; cis/trans no se distingue.
- **Oráculo:** el compendio y su tabla de oro los revisó un asistente; falta validación docente (preguntas en `docs/reacciones.md`).


### T10 (v0.3)

- **Regresión propia, corregida:** al rechazar `0` como localizador en el parser (para no confundirlo con `N`) rompí `0-bromohexano`, que debe dar «el localizador 0 no existe». `N` ahora es el valor interno −1.
- **Error previo de las explicaciones:** el conteo de carbonos de un radical ramificado usaba solo su cadena base («isobutil: 3 carbonos»; son 4). Corregido para todos los radicales.
- **Cinco pruebas antiguas** afirmaban «fuera de alcance» para éteres, ésteres, aminas y amidas. Se reescribieron con casos que siguen sin soporte (nitrilos, tioles, anhídridos, urea, ciclos, imidas, peróxidos); ninguna aserción se relajó.
- **Colisión de dibujo (corregida):** en moléculas muy ramificadas (p. ej. `2,5-dimetil-3-secbutoxihexano`) un radical grande de C3 se encimaba con el metilo de C5. El layout ahora detecta átomos a menos de 0.55 enlaces y prueba a girar el lado de cada rama (hasta 2¹⁰ combinaciones); lo cubre `test/render-layout.test.js`.
- **Contradicciones entre las presentaciones de clase y el sistema (a revisar con el profesor):**
  1. Las aminas secundarias y terciarias se nombran en clase `2-(metilamino)propano` / `1-(etilmetilamino)butano` (amino sustituido como prefijo). **Resuelto:** ya se leen (`test/nsub-t10.test.js`) y también se generan como prefijo, p. ej. `ácido 2-(metilamino)propanoico`; para una amina simple el sistema devuelve la forma `N-metil-2-propanamina`.
  2. Varios ejemplos de clase no respetan el orden alfabético de los prefijos (`2,4-dimetil-2-aminohexano`, `4-etil-2,2-dimetil-3-bromohexano`, `3-etil-6-metil-5-isopentil-4-aminononano`); el sistema los marca con aviso y propone el orden correcto.
  3. `BUTOXIBUTANO` se escribe sin localizador en clase; aquí es incompleto (`1-` o `2-butoxibutano` son moléculas distintas).
  4. Las amidas aparecen como `butanoamida`; se leen, pero el nombre que se genera es `butanamida`.
  5. `acetato de isopropilo` y demás ésteres con acilo común (acetato, formiato, propionato, butirato) + cualquier radical: **resuelto** (`test/esteres-comunes-t10.test.js`). Las sales orgánicas (`acetato de sodio`, `propanoato de potasio`) siguen sin soporte: el modelo no tiene iones, y el sistema lo declara `fuera_de_alcance` en vez de dibujar un éster.

- **Revisión de nombres (21-nov):** se revisaron los 118 compuestos; la única inconsistencia real era la omisión de localizadores con enlace múltiple + función (`2-butinol`, `butenona`, `butanodiona`, `ácido propenoico`). Corregida; detalle y puntos para el profesor en `docs/revision-de-nombres.md`.

### v0.2

- Dos pruebas mías estaban mal y las corrigió el sistema: `2,2,2-tribromoetanol` sí es válido (el carbono 2 completa sus 4 enlaces), y `propenal` sin localizador es ambiguo porque `O=C=C-C` cumple valencias.
- Se detectó y se cerró un hueco: un carbono con `=O` y dos `OH` (ácido carbónico) se nombraba como ácido metanoico y perdía un oxígeno. Ahora se declara fuera de alcance.
- Mientras se elegía cadena, una cadena candidata con un enlace múltiple fuera se descartaba pero también ocultaba el límite de 10 carbonos; se separó el error «inviable» del «no soportado».

## Decisiones abiertas (conviene que las revise un docente)

1. **Localizadores omitidos.** Se aceptan solo si todas las posiciones posibles dan la misma molécula (`butanona` sí; `propanol`, `buteno` no). `2-bromoetanol` se usa en la práctica pero hay dos moléculas posibles, así que el sistema pide `2-bromo-1-etanol`.
2. **Con sustituyentes se conservan todos los localizadores** al generar el nombre (`3-bromo-2-pentanona`).
3. **Selección de cadena IUPAC 1979** (grupo principal > enlaces múltiples > longitud > sustituyentes). IUPAC 2013 prioriza la longitud; sale distinto en casos raros.
4. Eninos (doble y triple en la misma cadena), radicales con enlaces múltiples o con funciones, y varios grupos principales en ramas distintas: fuera de alcance.

## Limitación del oráculo

No hay RDKit ni OPSIN en el entorno. La tabla de oro la escribí yo; el verificador en Python solo comprueba la fórmula a partir del SMILES, **no los nombres**. La corrección de los nombres de la tabla necesita revisión docente.


## Lienzo (fases 2–6, en main)

- `npm test`: 543/543; `npm run typecheck` limpio.
- Aceptación F2: los compuestos de la tabla de oro se redibujan solo con operaciones del lienzo y conservan la clave canónica.
- Aceptación F5: `parseSemi` lee lo que escribe `semidesarrollada()` (con y sin compresión) para toda la tabla de oro y para 500+ moléculas aleatorias.
- Aceptación F6: los aromáticos de `oro-aromaticos.json` van al lienzo y vuelven con el mismo nombre.
- Humo en navegador (`tools/smoke-lienzo.mjs`, ratón a 1000 px y toque a 360 px): 2-propanol, ácido 2-metilpropanoico, 3-hexino y etanoato de metilo dibujados a mano, sin errores de consola ni desborde horizontal. Pendiente: probar en un teléfono real.
- Revisión por un agente independiente: 0 nombres incorrectos; corregidos átomos encimados, fugas en práctica y un hueco en el lector.

### Rediseño al estilo OrgoDraw (2-dic-2026, main `fe7a723`)

- Motivo: el primer diseño «funcionaba pero era muy confuso». Se simplificó solo la interfaz: cuadrícula triangular, arrastrar de punto a punto, tocar enlace = simple/doble/triple, tocar átomo = menú de elementos, 3 herramientas (Enlaces, Benceno, Borrar) + Deshacer/Rehacer/Ayuda. Se quitaron Ordenar y Unir de la interfaz.
- Núcleo nuevo con pruebas: `snapPoint`, `neighborToward`, `dragBond`, `pistaDibujo`.
- `tools/smoke-lienzo.mjs` reescrito: arrastres reales con ratón y con eventos táctiles (CDP) a 360 px; menú de elementos, valencia, borrar/deshacer, benceno, fórmula, nombre→lienzo y los dos modos de práctica. Los cuatro humos (lienzo, ui, esquelética, reacciones) sin errores.
- Pendiente: probar en un teléfono real y recoger la opinión del usuario sobre si ya es intuitivo.
