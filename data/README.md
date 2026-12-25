# Datos de unidades, skills y mapas

## Origen y licencia

Los archivos de esta carpeta se generan a partir de la base de datos del
**Fire Emblem Heroes Wiki** (https://feheroes.fandom.com), mantenida por su
comunidad, cuyo contenido está disponible bajo la licencia
**Creative Commons Atribución-NoComercial-CompartirIgual (CC BY-NC-SA)**.

Por eso, **los archivos de datos de esta carpeta (y la tabla de comprobación
`tests/data/level40-wiki.json`) se distribuyen bajo la misma licencia
CC BY-NC-SA**, con atribución a los colaboradores del Fire Emblem Heroes Wiki.
Esta licencia aplica solo a los datos; el código del proyecto tiene su propia
licencia.

Los efectos de las skills están reescritos con nuestras palabras y en un
formato propio; no se copian las descripciones oficiales del juego.

## Cómo se obtienen

Con las tablas Cargo de la wiki, exportadas en JSON desde
`Special:CargoExport`. Cada unidad guarda el nombre de su página en la wiki
(`wikiPage`) para poder rastrear y actualizar su origen.

- `units.json`: **todas las unidades jugables** (1446 el 2026-12-18, incluidas
  las 14 "emblem", que salen en la tabla de nivel 40 de la wiki). Tablas
  `Units` (nombre, título, arma, movimiento, fecha de salida `ReleaseDate`,
  propiedad `resplendent`, juegos de origen `origins`), `DuoHero` y `HarmonizedHero` (campo `duo`: qué botón
  tiene, 61 Duo y 43 Harmonized), `LegendaryHero` y `MythicHero` (`legendary`: elemento y stats que da a su
  equipo; `mythic`: elemento; 61 y 62) y `UnitStats` (stats de nivel 1 a 5★
  `Lv1HP5`…`Lv1Res5` y crecimientos `HPGR3`…`ResGR3`), unidas por
  `WikiName` (por `_pageName` se mezclaban las versiones de enemigo), sin las
  filas con propiedad `enemy` o `generic`. `tests/data/units.test.ts` compara
  **cada unidad** con las tablas de nivel 40 de la wiki, con y sin flores.
- `catalog/skills/*.json`: **catálogo de todas las skills** de la tabla
  `Skills` (4986 skills y 4632 refinados, que van dentro de su arma), solo con
  datos: nombre, página, categoría, exclusiva, poder, stats, alcance, Special
  (cooldown), armas y movimientos permitidos, efectividad. Un refinado lleva lo que cambia
  respecto a su arma: stats, cooldown (`specialCooldownChange`) y eficacia (`effectiveAgainst`). **Sin la
  descripción oficial.** `canUseWeapon: null` = la tabla lo deja en blanco
  (hay que leer la página antes de usarlo). `sacredSeal`, `assistKind` y `owners` no están
  en esa tabla: los añade `scripts/wiki/apply-extras.mjs`. `owners` va solo en las exclusivas y son los
  `id` de las unidades que la llevan en el juego (tabla `UnitSkills`); vacío si solo la usan enemigos o Kiran. Sus
  efectos están en `skills/` o en `effects/`.
- `catalog/kits.json`: **skills de serie de cada unidad**, por `id`: la última que aprende en cada ranura (tabla
  `UnitSkills`, columna `skillPos`), sin refinar. Sin una ranura, no trae ninguna. `tests/ui/kits.test.ts` comprueba que
  están las 1446 y que cada una puede llevar las suyas.
- `catalog/descriptions/*.json`: **descripciones propias**, en español, de
  todas las skills del catálogo (clave = `id`, o `id#ruta` para un refinado;
  un refinado sin clave propia usa la descripción de su arma, porque su texto
  en la wiki es el mismo). Van aparte para que reimportar el catálogo nunca
  las pise. Términos de estados:
  `docs/mecanicas/glosario.md`.
- `en/*.json`: **esos mismos textos en inglés**, también propios, con las mismas claves: `skills.json` (todas las
  descripciones), `statuses.json`, `buttons.json` (por unidad) y `other-modes.json` (`otherModes`, por skill). Solo
  los usa la página para leerlos: el motor no los mira. `tests/ui/i18n.test.ts` avisa si falta alguno, si una clave ya no
  existe o si una descripción no lleva los mismos números que la española.
- `skills/*.json`: 303 skills completas hechas a mano, con sus efectos como
  datos y pruebas propias. Cuando una columna de la tabla viene en blanco (p. ej.
  CanUseWeapon), se lee la página de la skill. `tests/data/catalog.test.ts`
  comprueba que coinciden con el catálogo.
- `effects/*.json`: **los efectos de todas las demás skills**,
  `{ "id": { "effects": [...], ... } }`. Solo lo que no está ya en el catálogo: al
  cargar se juntan con sus datos y su descripción (`src/data/effects.ts`).
  `refineEffects` = efectos de los refinados de un arma (`any` sustituye a los
  del arma en cualquier refinado; `skill1` y `skill2` se añaden en los de
  efecto). `mapPart` = lo que hace en el mapa y el formato no sabe decir (hoy ninguna).
  `otherModes` = lo que solo hace en otros modos. `pending` = lo que
  el motor todavía no sabe aplicar (hoy ninguna). No se editan a mano: ver
  `scripts/skills/GUIA.md`. `tests/data/effects.test.ts` comprueba que no falta
  ninguna skill ni ningún refinado.
- `maps/*.json`: los **21 mapas** de Summoner Duels. Muros y
  salidas, de las plantillas de la wiki; el terreno, pasado a letras mirando la
  imagen de cada página, que no se guarda. `tests/data/maps.test.ts` comprueba que
  los 21 son iguales girados 180°.

### Un mapa
```
"rows": ["xxWW..WW", …]   10 filas de arriba abajo, una letra por casilla
"blue": ["a4", …]         5 salidas, por orden del menú (se pueden cambiar antes del turno 1)
"theme": "stone"          solo el dibujo: grass, desert o stone
```
`.` llano · `F` bosque · `M` montaña · `W` agua · `T` trinchera · `H` puente que se
cruza de arriba abajo · `=` puente de lado a lado · `#` muro · `1` y `2` muro que se
rompe con esos golpes · `x` esquina que no se juega.

**Mapa nuevo**: copiar un archivo, cambiar las letras y las salidas y llamarlo
`zr022-nombre.json` (código de la wiki + `id`). La página lo carga sola; si algo está
mal escrito, el error dice qué. Actualizar el número de mapas en la prueba.

- `skills/captain.json`, `skills/x.json` y `skills/assists.json`: Captain Skills,
  skills X y asistencias implementadas. `skills/emblems.json`: los 14 **anillos
  de Engage** (página "Engage" de la wiki, 2026-12-22); no están en el catálogo
  porque no son skills.
- `buttons.json`: lo que hacen los botones **Duo y Harmonized** (`unitId`, descripción propia,
  `recharge` y `effects`). Fuente: campos `DuoSkill` y `HarmonizedSkill` de las tablas `DuoHero` y
  `HarmonizedHero`. Están los 104 (consultadas el 2026-12-23).
- `statuses.json`: los **122 estados** (Guard, Panic, Null Follow-Up…) de la
  tabla `StatusEffects` de la wiki (consultada el 2026-12-19; sin las filas
  "Bonus"/"Penalty", que son los bonus y penalizaciones de stats), con
  descripción propia, clase (`bonus`/`penalty`) y, si actúan en combate,
  sus efectos como datos. Con `savior` da o impide Savior, y con `silencesAuras` calla las
  skills de quien lo sufre en los combates de sus aliados. `order` = su sitio en la lista del juego
  (`estados.md` §6; fuente: The Summoning Stone, guía no oficial). También 7 Divine Veins (`kind: "vein"`, página
  "Divine Vein"). Formato y reglas: `docs/mecanicas/estados.md`.

Para regenerar unidades o catálogo: `scripts/wiki/README.md`. Los `id` son
kebab-case en ASCII (`nombre-titulo` para unidades; para skills, el nombre si
es único, si no la página o el WikiName).

## Formato

Ver los tipos en `src/engine/types.ts` y la validación en
`src/data/validate.ts`. Cómo se escriben los efectos de las skills (momentos,
condiciones y efectos): `docs/mecanicas/skills.md`.

El campo `description` de cada skill es una descripción propia, en español.
