# Importar datos de la wiki

Herramientas para regenerar `data/units.json` y el catálogo de skills
(`data/catalog/skills/`) a partir de la base de datos (tablas Cargo) del
Fire Emblem Heroes Wiki. Datos bajo CC BY-NC-SA: ver `data/README.md`.

La wiki bloquea las descargas automáticas (error 402), así que las consultas
se hacen **desde una página de la wiki abierta en el navegador** (consola o la
herramienta javascript_tool del navegador integrado). No intentar saltarse el
bloqueo con otras herramientas.

## Unidades

1. Con https://feheroes.fandom.com abierto, ejecutar `units-browser.js` y
   guardar el resultado (texto JSON) en un archivo. Una columna dice si la
   unidad tiene botón Duo o Harmonized (tablas `DuoHero` y `HarmonizedHero`) y otra, si puede
   llevar Sing o Dance (`dancer`; tabla `UnitSkills`); otras dos, si es Aided (`aided`, +1 de serie) o Vista Hero (`vista`, +2). También trae los juegos de origen y, de legendarios y míticos, su elemento y lo que dan a su
   equipo (tablas `LegendaryHero` y `MythicHero`).
2. `node scripts/wiki/build-units.mjs <archivo>` → escribe `data/units.json` y
   `tests/data/level40-wiki.json` (la tabla de nivel 40 de la wiki, con y sin
   flores, que usa `tests/data/units.test.ts` para comprobar cada unidad).
3. `npm run check`.

**Una unidad que la wiki aún no tiene** (su página tarda más que las de sus skills) se puede escribir a mano: de su ficha neutral a nivel 40 sin flores,
quitando el arma, y de sus stats de nivel 1 salen los crecimientos, que van de 5 en 5 (`stats.md`). Se comprueban con sus ventajas y desventajas que dan o
quitan 4. Va en los mismos archivos que escriben estos guiones, con el nombre de página que tendrá. Reimportar antes de que la wiki la tenga la borraría.
Hoy no hay ninguna: Camilla: Of Revelation se escribió así el 2026-12-25, y al importarla de la wiki el 2027-01-01 salió igual.

## Catálogo de skills

1. Ejecutar `skills-browser.js` en la wiki y guardar el resultado. La consulta
   **no trae la descripción oficial**: el catálogo nunca la guarda.
2. `node scripts/wiki/build-skills.mjs <archivo>` → reescribe
   `data/catalog/skills/*.json`. No toca `data/catalog/descriptions/`.
   `STAT_FIXES`, en ese archivo, corrige stats que la tabla deja en blanco y la
   página sí dice (hoy, el HP +7 de Armored Flames), y `STAT_CORRECTIONS`, tres
   armas cuyos stats se contradicen en la propia wiki (Flower of Ease, Renowned
   Bow y Elena's Staff).
3. `node scripts/wiki/apply-extras.mjs` → añade lo que la tabla `Skills` no trae:
   qué skills no son para bastones, cuáles existen también como Sacred Seal,
   de qué clase es cada asistencia y de qué unidades es cada exclusiva (`owners`, tabla
   `UnitSkills`). Los datos están en `extras.json`; para
   actualizarlos, ejecutar antes `extras-browser.js` en la wiki y pasar el
   archivo guardado: `node scripts/wiki/apply-extras.mjs <archivo>`. Las unidades nuevas se
   importan antes: busca a los dueños en `data/units.json`. Dice qué páginas de dueño no son una unidad
   de la lista, y falla si una exclusiva nueva no está en `extras.json`.
4. Skills de serie de cada unidad (botón «Load default skills»): ejecutar `kits-browser.js` en la wiki, guardar el resultado y
   `node scripts/wiki/build-kits.mjs <archivo>` → escribe `data/catalog/kits.json`. Falla si falta una unidad o una skill del catálogo.
5. `npm run check`: `tests/data/catalog.test.ts` avisa si una descripción
   quedó apuntando a una skill que ya no existe, y comprueba que las skills
   de `data/skills/` coinciden con el catálogo. `tests/data/effects.test.ts`
   dice qué skills nuevas no tienen todavía efectos.

## Efectos de las skills

Se escriben con una notación corta y un programa los convierte en los datos de
`data/effects/`. Pasos y notación: `scripts/skills/GUIA.md`.

## Descripciones propias

Las descripciones están en `data/catalog/descriptions/<archivo>.json`
(`{ "id": "texto" }`; para un refinado, `"id#ruta"`). Se escriben **con
nuestras palabras**, en español, leyendo la skill en la wiki: nunca se copia
el texto oficial. Los estados (Canto, Guard, Feud…) quedan en inglés y se
definen una sola vez en `docs/mecanicas/glosario.md`.

- `add-descriptions.mjs <archivo> <json>`: añade un lote. Falla si una clave
  no existe en el catálogo o si ya tenía otra descripción.
- `stat-descriptions.mjs <carpeta>`: genera las descripciones de las skills
  que solo suben stats (Attack +3, Squad Ace…) a partir de `statModifiers`.

`tests/data/catalog.test.ts` exige que cada skill del catálogo tenga
descripción: al reimportar, las skills nuevas aparecen ahí. Un refinado sin
clave propia usa la descripción de su arma (solo hace falta escribirla si su
texto en la wiki es distinto del del arma).

**En inglés**: la misma descripción, con nuestras palabras y la misma clave, va en `data/en/skills.json`. Se
escribe con los términos y el orden del juego («Grants Atk/Spd+5 to unit during combat», «foe», «Special cooldown count-1»): lo más fácil es partir de
una skill parecida que ya esté. Los estados, botones y `otherModes` nuevos van en los otros archivos de `data/en/`. `tests/ui/i18n.test.ts` avisa si falta
alguno o si los números no son los mismos que en español.

Las skills de `data/skills/` llevan su propia `description`, que debe ser igual a
la del catálogo. Las de `data/effects/` usan la del catálogo.
