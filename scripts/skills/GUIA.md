# Escribir los efectos de una skill (notación corta)

## Pasos cuando el juego saca skills nuevas

1. Importar el catálogo y escribir las descripciones propias, en español y en inglés
   (`scripts/wiki/README.md`).
2. `node scripts/skills/lotes.mjs .tmp/nuevas --nuevas`: escribe los lotes con
   lo que falta (un `.md` para leer y un `.json` para compilar). Leer además el texto
   original en la wiki, con el navegador integrado: manda sobre nuestra descripción.
3. Escribir `<lote>.mjs` con la notación de abajo y compilarlo:
   `node scripts/skills/compile.mjs <lote>.json <lote>.mjs <lote>.out.json`.
4. `node scripts/skills/integrar.mjs <lote>.out.json`: lo añade a `data/effects/` sin
   tocar lo demás. Las skills solo de mapa o solo de stats las escribe él solo.
5. `npm run check`. Si una skill necesita algo que el motor no sabe hacer, se
   anota en `pend` y la calculadora avisa.

Para corregir una skill ya escrita: un lote con ella (paso 2 sin `--nuevas`) y los
pasos 3 a 5.

## Añadir algo a una skill que ya está escrita

`node scripts/skills/completar.mjs <archivo.mjs> --probar` (y sin `--probar` para escribir).
El archivo llama a `mas(id o [ids], { … })` con esta misma notación: `e`, `any`, `s1` y `s2` añaden
bloques; `savior`, `refineSavior` (con `any: true`, en todos los refinados), `targetAlly`, `marks` y `area` ponen esos campos; `quitar` borra de
`mapPart` la frase que ya hace el motor (`map` lo cambia entero), `pend: null` quita `pending`, `cambiar` arregla un trozo de un
bloque y `borrar` quita bloques enteros. Vale para `data/skills/` y `data/effects/`. Pasarlo dos veces no repite nada. Después,
`npm run check`.

## Notación

Se escribe un archivo `.mjs` sin imports ni exports; `compile.mjs` lo ejecuta y
lo convierte en el JSON del motor. Por cada familia del lote:

```js
fam('F0123', (N, S) => ({ e: [ …bloques… ] }))
```

- Familia = skills con el mismo texto y otros números o stats. `N` son los
  números del texto en orden (el lote los lista por miembro) y `S`, los stats
  (`'Atk/Def'`, `'HP'`…). Con varios miembros hay que usar `N[i]` / `S[i]` en
  todo lo que cambie entre ellos. Con uno solo se escriben los números a mano.
- Cada texto viene dos veces: `e:` es nuestra descripción y `wiki e:`, el original
  en inglés (solo el del primer miembro; ` / ` separa párrafos). **Manda el
  original.** Si nuestra descripción dice otra cosa que cambie el combate, escribir
  los efectos según el original y añadir `desc: 'qué está mal y qué debería decir'`
  (una frase, en español). No usar `desc` por estilo ni por detalles del mapa.
- Campos: `e` efectos · `any`, `s1`, `s2` (armas) · `sp` (Specials) · `map` · `pend` · `desc`.
  - Arma con texto `any`: es el texto **entero** del arma con cualquier
    refinado y sustituye a `e`. `s1` / `s2`: **solo lo que añade** ese refinado
    (lo que va detrás de `(…)`; si pone `COMPLETO`, la diferencia con `any` o `e`).
  - Se pueden usar constantes para no repetir: `const c = any(init, ally(2))`.
- `map`: la parte de mapa ya se copia sola del texto (frases "Al inicio del
  turno…", Canto, movimiento…). Escribirla solo si una frase mezcla combate y
  mapa y la parte de mapa se perdería. Una frase corta, en español.
- `pend`: lo que cambia el combate y **no se puede expresar** con esto. Una
  frase corta y concreta. Escribir igualmente todo lo demás. No inventar ni
  aproximar: mejor `pend` que un efecto parecido. Pero antes de poner `pend`,
  repasar "Condiciones" y "Cantidades": casi todos los errores del piloto fueron
  un `pend` que sí se podía escribir.
- Lo que ya está en los datos **no se escribe**: stats de la ficha (`Atk +3`,
  `HP +5`), cooldown ±1 y "Efectiva contra voladores/dragones/…".

## Bloques

- `C(condición?, ...efectos)`: durante el combate.
- `P(condición?, ...efectos)`: después del combate (solo efectos `post…` y `leave`).
- Auras (actúan en los combates de otros). Alcance: casillas (`2`), `'3rc'`
  (3 filas **o** 3 columnas centradas en quien la lleva), `'7x7'`, `'5x3'`… (7 filas **y** 7 columnas; primero
  las filas; `'19x3'` = 3 columnas sueltas) o `null` (todo el mapa). Los mismos valen en `ally(…)`, `foes(…)`, `nAlly(…)` y `within`.
  - `toAllies(2, cond?, ...efectos)`: los aliados, **no** ella.
  - `toUnitAndAllies('3rc', cond?, ...efectos)`: ella y los aliados.
  - `toFoes('3rc', cond?, ...efectos)`: "los rivales dentro de… tienen en
    combate…" (contra cualquiera). Dentro, "foe" es ese rival.
  - `postAllies(2, …)`, `postUnitAndAllies(2, …)`: después del combate.
  - Dentro de un aura, "unidad" es quien combate; con `'owner'` se lee a quien
    lleva la skill (`pct(20, 'owner.start.res')`).

## Condiciones

`init` / `foeInit` (inicia la unidad / el rival) · `hp(25)` = HP ≥ 25 %;
`hp(50, '<=')` · `foeHp(75)` · `hpCmp('>=', 3)` = HP ≥ HP del rival + 3 ·
`stat('spd', '>', plus?, statRival?)` = stat en combate `op` el del rival + plus ("Spd ≥ Spd del rival − 5" =
`stat('spd','>=',-5)`) · `ally(2)` = hay un aliado a 2 casillas o menos;
`ally(1, { n: 0, op: '=' })` = ninguno al lado; `ally('3rc')`; `ally(null)` = en
el mapa; filtros `{ n, op, moveTypes: ['cavalry','flying'], families: ['tome'], status: 'incited', hpAtMost: 40, hpAtLeast: 50, acted: true,
hasBonus: true (tiene algún Bonus), hasPenalty: true, bonusTotalAtLeast: 10,
engaged: true, mythic: true, statIs: { key: 'spd', op: '>=', value: 35 } }` (`statIs` sin `value` = comparado con el mismo stat de la unidad) ·
`ally(3, { partner: true })` = su pareja de apoyo a 3 casillas o menos · `ally(3, { target: true })` =
"cierto aliado objetivo" (su pareja o, si no está, el de más Atk/Def/…) ·
`foes(2, …)` = lo mismo con **otros** rivales (sin el del combate) a 2 casillas
de la unidad; "rivales a 2 casillas del **objetivo**, sin contarlo" = aliados del
rival: `ally(2, { who: 'foe' })` ·
`bon` / `pen` = la unidad tiene algún efecto Bonus / Penalty (cuentan también
los de stats); `foeBon` / `foePen` · `has('panic')`, `has('panic', 'foe')` ·
`foeW({ families: ['sword','lance'], range: 2, colors: ['blue'] })`; `uW({…})` ·
`foeM('armored','cavalry')` = tipo de movimiento del rival; `uM('infantry')` = de quien combate (en un aura, el aliado);
`ownerM(…)` = de quien lleva el aura · `mythic` = quien combate es un héroe Mythic (los cuenta `ally(null, { mythic: true, … })`) · en auras, `partnerOwner` / `targetOwner` = quien combate es la pareja de apoyo /
el aliado objetivo de quien la lleva ·
`canAttack('foe')` = "si el rival puede contraatacar" (`canAttack()` = si la unidad puede atacar en este combate) ·
`follows()` / `follows('foe')` = "si la unidad / el rival puede hacer ataque doble" · `hasEff('breath')` = el rival es efectivo contra dragones ·
`turn('<=', 4)`, `odd`, `even` · `first` = su primer combate del turno ("una vez por
turno", "primer combate"; combinar con `init`/`foeInit` si lo dice) · `captain` ·
`trig('attack')` = "si su ataque puede activar su Special", que cuenta también los de área; `trig('offensive')`,
solo si añade "(excluding area-of-effect Specials)" o dice "Special that triggers when unit attacks";
`trig('before-combat')` = lleva Special de área; `trig('attack', 'foe')` =
"si el ataque del rival puede activar su Special"; `trig('defensive')` = "si el ataque del
rival puede activar el Special **de la unidad**" · `ready()` / `ready('foe')` = Special listo al
empezar o ya usado antes · `fired()` = su Special se activó, `attacked()` = "si la unidad atacó" y `belowMax(1)` = a su contador le falta
exactamente 1 para el máximo (los tres, solo en `P`; con `'foe'`, el rival) · `hpAfter(90, '<=')` = "después del combate, si tiene
90 % de HP o menos" (los HP al acabar los golpes; solo en `P`) · `hasSpecial('bonfire', 'ignis')` = lleva uno de esos Specials · `survived()` = sobrevivió con 1 HP
por un efecto que no es de Special (solo en `P`) · `penNulled('atk')` = algún efecto neutraliza las penalizaciones de Atk del rival ·
`accel()` · `adv` / `dis` = ventaja / desventaja de triángulo ·
`twice()` / `twice('foe')` = ataca dos veces ·
`dist('>=', 3)` = casillas entre las dos unidades · `engaged()` · `hasSavior()` = lleva una skill o un estado de Savior · `silenced('foe')` = no actúan las skills de los aliados del rival (Feud o una skill) ·
`assist('rally','movement','refresh','staff')` ·
`flag('transformed')`, `flag('savior')`, `flag('style')` (en el mapa: usó su Style en esta acción), `flag('style-resting')` (su Style descansa; solo en el mapa), `flag('cadenza')`, `flag('acted')`,
`flag('terrain-nearby')`, `flag('own-divine-vein')`, `flag('second-combat')`,
`flag('fought')` (ya combatió este turno), `flag('team-fought')` (ella o un aliado ya combatieron este turno), `flag('foe-in-line')` (rival en su
fila o columna), `flag('ally-pair-nearby')` (dos aliados que son pareja entre sí a 3 casillas), `flag('ally-pair')` (en el equipo), `flag('s-plus-pair')`,
`flag('partner-in-team')` ("su pareja de apoyo está en el equipo"), `flag('fought-before', 'foe')` (combatió en un turno anterior), `flag('area-hit', 'foe')` (le alcanzó un Special de área en este turno; el que la
unidad activa al empezar este combate cuenta solo),
`flag('team-lost')` / `flag('team-lost-twice')` (cayó alguien, o dos o más, de su equipo en este turno), `flag('team-lost-before')` (en un turno anterior), `flag('team-fought-twice')` (su equipo ya hizo dos combates este turno), `flag('map-effect-used')` (ya se gastó su "una vez por mapa") ·
`flag('foe-in-3-lines')` (rival en sus 3 filas o 3 columnas), `flag('used-assist')` / `flag('got-assist')` (usó, o recibió, una asistencia este turno),
`flag('used-special')` (activó su Special en combate este turno), `flag('special-hit-many')` (su Special de área alcanzó a 2 o más) y, solo en
`AA`, `flag('just-fought')` (acaba de combatir) y `flag('canto')` (acaba de usar Canto); en el mapa, `flag('other-savior')` (lleva un Savior que no es P Save) · `uW({ arcane: true })` (lleva un arma arcana) ·
`cmp(cantidad, '>=', cantidad)` · `all(…)`, `any(…)`, `not(…)`. Con `{ noPhantom: true }` si el texto dice "(excluding effects from Phantom)".

Familias de arma: sword lance axe tome bow dagger staff breath beast ("dragón" =
breath; "mágico" ("magic") = solo tomos, `families: ['tome']`: los textos dicen
"arco, daga, magia o bastón"). Movimiento: infantry armored cavalry flying.

## Cantidades (donde va un número, vale una de estas)

- `pct(20, 'spd')` = 20 % de su Spd **en combate**. Rutas: `'foe.def'`,
  `'start.spd'` ("al empezar el combate"), `'start.foe.atk'`, `'battle.spd'` ("al
  empezar la batalla"), `'owner.start.res'`. `val('foe.def')` = 100 %.
- `A({ base: 4, min: 0, max: 8 }, ...términos)` = base + términos, acotado.
- `diff(20, 'spd')` = 20 % de (su stat − el del rival);
  `diff(70, 'atk', { foe: 'def', start: true })`.
- `maxOf(20, 'spd', 'def')` = 20 % del mayor.
- `nBon(3)` = efectos Bonus de la unidad × 3; `nPen(3, 'foe')` (sin los de
  stats); con `{ within: 2 }` de tercer argumento, sumando los de los suyos a 2 casillas · `nTypes()` tipos distintos (Empathy) · `nAlly(5, 2, filtros?)` = aliados a 2 × 5 (en un aura, `nAlly(2, 3, { who: 'owner' })` = los de quien la lleva)
  (`includeUnit: true` si se cuenta a ella; `{ who: 'foe' }` = los del rival) ·
  `nFoe(3, '3rc')` = otros rivales × 3.
- `bonusOf('atk')`, `bonusOf('total')`, `bonusOf('atk/spd')` (suma) = bonus de
  stats; `bonusOf('atk', 'foe', { within: 2, percent: 50, alliesOnly })` = el mayor entre
  esa unidad y los suyos a 2 casillas (`filter: { status: 'panic' }` = solo los que
  lo tengan). `penaltyOf(…)` igual. En un aura, `nBon`, `nPen` y
  `bonusOf('atk', 'owner')` leen a quien la lleva.
- `cd(2)` = cooldown máximo de su Special × 2; `cd(1, 'foe')` · `turnN(1)` ·
  `moved(2)` = casillas entre inicio y final de quien inició × 2 · `distN(2)` ·
  `maxHp(20)` = 20 % de sus HP máximos; `maxHp(20, 'foe')`; `maxHpBattle(20)`, si dice "max HP before entering battle" · `hpNow(50)` = 50 % de sus HP al empezar el combate
  ("HP máximos − HP actuales" = `A({ min: 0 }, maxHp(100), hpNow(-100))`) · `cdNow(1)` = su contador de Special al
  empezar el combate × 1 (`cd` es el máximo) · `hpNow(50, 'owner')`, `hpPct(100, 'owner')` = los de quien lleva el aura ·
  `nthAllyHp(2, 40)` = 40 % de los HP del segundo aliado con menos HP · `allyTop('atk', 3, { lessOwn: true })` = el mayor Atk de los aliados a 3 casillas
  menos el de la unidad (`nearest: true` = solo el más cercano; `percent`) · `nTitles(3, 2)` = juegos de origen ("títulos") distintos entre los
  aliados a 2 casillas × 3 · `flowers(1)` = Dragonflowers usadas · `talent('atk')` = su Great Talent de Atk ("total de Great Talent de Atk/Spd" = `A({}, talent('atk'), talent('spd'))`) ·
  `talent('atk', 'foe')`, el del rival ·
  `hpPct(50, 'foe')` = 50 % del % de HP del rival al empezar (75 % → 37) · `topAllyBonuses(3)` = suma de los bonus de los 3 aliados
  con más bonus (`{ within: 2, filter: { families } }`) · `div(cantidad, 2)` = ÷ 2 hacia abajo.
- **Lo que cambia golpe a golpe**: `step(qué, cantidad, { max, untilSpecial })`, que se suma a la cantidad × lo que lleve contado
  en ese momento. `qué`: `'special-count'` (contador de Special **actual** de la unidad), `'unit-attacks'` (golpes que ya dio, sin este),
  `'foe-attacks'`, `'special-triggers'` (veces que ya activó su Special en el combate). Va en `dmg`, `cut` y las fórmulas de `sp`:
  "reduce un % = 40 − 10 × contador actual" = `cut(40, { step: step('special-count', -10) })`;
  "daño extra = nº de ataques (con el actual) × 5" = `dmg(5, { step: step('unit-attacks', 5) })`.
- Cada stat lo suyo: `up(each('atk/spd', (s) => A({ base: 4 }, bonusOf(s))))`.
- "X = (…) × 5, X máx. 4" = `{ of: A({ max: 4 }, …), percent: 500 }`.
- **El % también puede ser una cantidad**: "X % de la mayor entre Spd y Res del rival
  (X = 20 + cooldown × 10)" = `maxOf(A({ base: 20 }, cd(10)), 'foe.spd', 'foe.res')`;
  "recupera el X % de sus HP" = `heal(maxHp(A({ base: 10, max: 100 }, cd(20))))`.
  No escribir un bloque por cada valor posible.

## Efectos de combate

- Stats: `up(5)` (los cuatro), `up('atk/spd', 6)`, `up({ atk: 5, spd: pct(…) })`;
  `down(…)` = el rival tiene −; `self('def/res', 5)` = la propia unidad tiene −.
- Bonus: `noFoeBonus('atk/spd')` = se anulan los bonus del rival (sin nada: todos);
  `noPen()` = se anulan sus penalizaciones; `nullPanic`; `phantom('spd', 5)` = "al
  comparar, su Spd cuenta con +5".
- Dobles: `dbl` garantizado · `noDbl` el rival no puede · `noDblSelf` ·
  `nullFoeDbl` anula lo que garantiza el del rival · `nullMyNoDbl` anula lo que
  impide el propio · `nfu` los dos · `nullMyDbl` y `nullFoeNoDbl` = lo contrario ("de la unidad y del rival") · `spdDiff('foe', 10)` = el rival necesita 10
  más de diferencia (`'unit', -10` = la unidad, 10 menos) ·
  `potent(40, { no: 80, spd: 25 })` = Potent Follow 40 % (80 % si no puede hacer
  doble ni atacar dos veces), si con 25 menos de diferencia de Spd doblaría (el % puede ser una cantidad).
- Orden y contraataque: `vantage`, `foeVantage`, `desperation` (el doble de la unidad va antes del siguiente ataque del
  rival; con `init` = antes del contraataque; **también vale con `foeInit`**: "can make a follow-up attack before foe's next attack"),
  `foeDesperation` (el **rival** hace su doble antes del siguiente ataque de la unidad), `nullFoeDesperation` (anula eso),
  `noPriority` (anula los cambios de orden de los dos; `noPriorityOf('unit' | 'foe')`, solo los de uno),
  `hits2` (ataca dos veces), `counter` (a cualquier distancia), `noCounter` (el rival no puede
  contraatacar), `noCounterSelf`, `nullNoCounter` (`nullFoeNoCounter` = también al rival).
- Special: `charge()` = carga +1 por ataque (en los que da y recibe);
  `charge('unit-attacks')` = solo en los suyos · `guard()` = rival con carga −1 ·
  `nullFoeCharge`, `nullMyGuard`, `tempo` (los dos) ·
  `count('unit', -1, 'unit-first-attack')` = su contador baja 1 antes de su primer
  ataque; `count('foe', 1, 'foe-first-attack')`. Momentos: unit-first-attack,
  unit-first-follow-up, unit-every-hit, unit-every-follow-up, foe-first-attack, foe-first-follow-up, foe-second-hit, area-special,
  after-first-special (tras activar su Special por primera vez en el combate).
- Impedir Specials: `noSpecial()` = el rival no puede activar Specials en combate; `noSpecial({ aoe: true })` = tampoco los de
  área; `noSpecial({ target: 'unit' })`; `noSpecial({ on: 'unit-special' })` = el ataque que activa el Special de la unidad
  impide los del rival que saltarían con ese golpe (`'unit-special-follow-up'` = solo en su ataque doble).
- Daño extra: `dmg(cantidad, { on, aoe: true, target: 'foe' })`. `on`: all (por
  defecto), first-attack, first-strike (los dos, en el punto 13 de abajo), follow-up, first-follow-up, consecutive, special (al
  activarse su Special), special-ready, after-defensive-special (su siguiente ataque tras activar su Special defensivo),
  after-special (su siguiente ataque tras activar su Special ofensivo), potent (solo el golpe de Potent Follow). `aoe: true` si dice "también con Specials de área"; `aoe: 'only'`, si solo suma a ese ("when area-of-effect Special triggers", sin `on`).
  "Si tiene 75 % de HP o menos y su ataque puede activar su Special, +10 de daño al activarlo" (Wrath) =
  `dmg(10, { on: 'special', aoe: true, hpAtMost: 75 })`, sin condición: esos HP se miran al dar el golpe (`hpAtLeast: 70`, con 70 % o más).
- Reducciones de lo que recibe: `cut(40, { on: 'first-attack' })` = 40 % menos;
  `less(7, …)` = 7 menos. `on`: all, first-attack, first-strike, follow-up, consecutive,
  foe-special (al activarse el del rival), unit-special, unit-special-ready,
  either-special-ready (el Special de cualquiera listo o ya usado), after-special (el siguiente golpe del rival tras activar la
  unidad su Special ofensivo), non-consecutive, foe-second-hit (segundo golpe del primer ataque de un rival que ataca dos veces);
  `once: true` = una vez por combate, `times: 2`; `applies: 'both'` = también en
  área, `'aoe'` = solo área. `cap(1, 'first-attack')` = como máximo 1 (`{ once: true }` de tercer argumento = una vez por combate;
  `{ of: 'foe' }` = lo que hace la unidad, no lo que recibe).
  `less(15), less(15, { on: 'foe-special' })` = 15 menos y otros 15 si activa su Special.
- Daño según los HP: `missingHpDmg(100, { max: 30, on: 'special' })` = daño extra = 100 % del daño que ha recibido la unidad
  (los HP que le faltan en ese momento; `on`: all por defecto, special); "al empezar el combate", en cambio, con `dmg(A(…hpNow…))` ·
  `dealtCut(10, 20, { on: 'foe-special' })` = menos daño del rival en lo que le ha hecho, entre 10 y 20 ·
  `raiseToFoeHp('special' | 'first-attack' | 'first-strike')` = el daño antes de reducciones pasa a ser, como mínimo, HP del rival − 1 ·
  `floorDmg(1)` = hace como mínimo 1 de daño · `scaleDmg(80)` = sus ataques hacen el 80 % del daño (`scaleDmg(0)` = no hacen daño; `scaleDmg(150)`, el 150 %).
- `halveCuts(50)` = las reducciones % del rival que no son de Special quedan a la
  mitad; `halveCuts(50, 'unit')`, las de la propia unidad;
  `halveCuts(50, 'foe', { on: 'special-ready' })` = si su Special está listo o se activó (`{ on: 'special' }`, solo al activarlo; el % puede ser una cantidad) · `nullCuts()` = se anulan; `nullCuts({ on: 'special' })` = solo al activar su Special;
  `nullCuts({ on: 'after-defensive-special' })`, `nullCuts({ on: 'follow-up' })` ·
  `reflect('first-attack' | 'first-strike' | 'all', percent?)` = lo reducido (o un % del daño
  antes de reducir) vuelve en su siguiente ataque; `reflect('unit-special', { min: pct(40, 'res') })` = lo que redujo su
  Special defensivo, con un mínimo.
- `lowerDef({ aoe: true })` = menor entre Def y Res. **Siempre con `aoe`**, salvo que el texto diga "during combat" o "excluding area-of-effect Specials" (`lowerDef({ on: 'special' })`, solo al activar su Special);
  `useDef('res')` = "calcula el daño con la Res del rival", siempre (`noLowerDef` no lo anula);
  `atkFrom('def', 150)` = al activar su Special, el daño se calcula con el 150 % de su Def en lugar de su Atk; `noLowerDef({ aoe })` = anula eso al rival.
- Curar: `heal(7)` por golpe; `heal(20, { on: 'special' })`, `heal(7, { on: 'special-ready' })` (si su Special está listo o se activó), `heal(7, { on: 'follow-up' })`, `healDmg(30)` = 30 % del daño, `healMax(30)` = % de sus HP
  máximos; `noHeal('both' | 'combat' | 'after')` al rival; `cutDeepWounds(50)`;
  `startHeal(…)`, `startHealMax(…)` al empezar (`{ cap: 40 }` = máx. 40 % de sus HP máximos + el daño recibido al empezar el combate); `startDmg(7, { onlyIfAttacks })` = daño al empezar al rival; con `{ alone: true }`, "only highest value applied; does not stack".
- `survive()` = sobrevive con 1 HP (`survive({ ifSpecialReady: 'unit' | 'either' })` = solo si el Special de la unidad / de cualquiera
  está listo o se activó). "Once per map… y recupera 99 HP después del combate" = condición `not(flag('map-effect-used'))` en `survive()` y
  `P(all(…la misma condición, survived()), postHeal(99))`; `noSurvive` = se lo anula al rival; `enGarde` ·
  `nullAfterMiracle` = tras activar Miracle, los golpes de los dos hacen 0 de daño.
- Otros: `eff('flying')` y `noEff('flying')` (dados por un efecto, no por el
  arma) · `triangle(20)` · `cancelAffinity(3)` (`cancelAffinity(3, true)`, el estado: no anula la propia) · `nullAffinity` · `advantage` · `asColor('red')` = cuenta como roja en el triángulo (Styles) ·
  `stageUp` = un escalón mejor en el triángulo · `vulnerable()` = los golpes del rival son efectivos contra ella (`vulnerable('breath')`: solo si el rival es efectivo
  contra dragones) · `noTerrain` = la casilla defensiva no cuenta para nadie · `noSupport` = "disables support effects", sin los stats de Ally Support de nadie (en un `C` sin condición) · `wrathful` (bastón con daño normal) ·
  `scaleFoeDmg(80)` = el rival hace el 80 % de su daño · `raisePotent(100)`, `raisePotent(100, { ifSpecialReady: true })` ("si su Special está listo o se activó en este combate") ·
  `noStaffFull` = anula que el rival calcule el daño de bastón como el de otras armas · `defSpecialTwice` = "unit's defensive Special triggers twice" (Shield Fighter) ·
  `repeatSpecialCuts` = "Special… that can only trigger once per combat can trigger up to twice" (los Twin Save); `unlimitedSpecialCuts` = "without limitation" (Fell Barrier) ·
  `lostHpDmg(perHp, min, max)` = daño extra por cada HP perdido en este combate,
  `lostHpCut(perHp, min, max)` = rebaja en ese % las reducciones % del rival (Resound) · `noAllySkills({ colors })` = no actúan las skills de los
  demás rivales · `noStatuses('bonus-doubler')`.

## Después del combate (en `P`)

`postHeal(7)` · `postDmg(7)` al rival, `postDmg(6, 'unit')` a sí misma ·
`leave('panic')` deja un estado al rival, `leave('vantage', 'unit')` ·
`postCount(-1)`, `postCount(1, 'foe')` · `postHeal(99, { ignoresDeepWounds: true })`. `postHeal` y `postDmg` admiten
cantidades (`postHeal(pct(20, 'start.def'))`); `postCount`, solo números.

`give('atk/spd', 6)` deja un bonus a la unidad y `sap('def/res', 7)` una penalización al rival ·
`strip('imbue')` le quita un estado · `move('retreat')` se aleja, `move('drag-back')` arrastra,
`move('swap')` se cambia de sitio, `move('push')` empuja y `move('swap-partner')` se cambia con su pareja de apoyo.

**Otras unidades**: el último parámetro puede ser un grupo. `sap('def', 7, foesNear(2))` = los rivales a 2
casillas o menos del objetivo, **sin** él; si también lo sufre él, son dos efectos. `alliesNear(2)` =
los aliados a 2 casillas o menos de la unidad, sin ella. Los dos admiten filtros, y
`{ evenIfDefeated: true }` si actúa aunque la unidad caiga. En un aura, `postDmg(1, auraOwner)` = a quien la lleva. `foesNear(null, { specialArea: true })` = los demás rivales que
alcanzó su Special de área en este combate.

## En el mapa

Lo que pasa fuera del combate. Reglas y orden: `docs/mecanicas/mapa.md` §7 a §11.
Las condiciones y las cantidades son las de arriba; van primero, como en `C` y `P`.

| Bloque | Momento |
|---|---|
| `T(…)` | al empezar el turno. `TP`: "al inicio de la fase del jugador o enemiga". `TT`: después de los efectos de inicio de turno. `TV`: igual, pero mirando las Divine Veins recién puestas. `TA`: al empezar el turno y después de actuar |
| `H(…)` | con una asistencia, la use o la reciba; `HU`, solo si la usa. `withAssist({ as: 'received', kinds: ['rally'] })` afina |
| `onCanto` · `AA` · `onAllyFell` · `B` | al activarse Canto · después de actuar · al caer un aliado · botón Duo o Harmonized |
| `AC(…)` | después de un combate que inicia la unidad, cuando ya se movió quien tenía que moverse |
| `OC(by(…), …)` · `OH(by(…), …)` | después de un combate que inicia **otro** aliado · después de una asistencia que usa otro aliado; ese aliado es `'ally'`, y `by` dice cuál vale (`by(mAllies(3))`; varios grupos = cualquiera de ellos) |
| `OA(by(…), …)` | al terminar la acción de **otro** aliado (Philanderer) |
| `can(…)` | lo que puede hacer mientras se cumpla la condición |

- **A quién**: `'unit'`, `'ally'` (el otro de la asistencia), `mFoes(2)`, `mAllies(2)`, `us(2)` (la unidad y sus
  aliados), `closest(2)` (los rivales más cercanos y los que estén a 2 de ellos). La distancia puede ser
  `'3rc'` (3 filas o columnas), `'5x5'` (filas y columnas) o `null` (todo el mapa). Filtros:
  `{ highest: ['atk'] }`, `{ lowest: ['res'] }`, `{ nearest: true }`, `{ sameTitles: true }`, `{ spent: true }` (ya actuó),
  `{ mostHp: true }` (el de más HP; si empatan, nadie), `{ leastHp: true }` (los de menos), `{ mostDamaged: true }` (los que más daño han
  recibido), `{ apartOwn: 1 }` (sin un compañero al lado), `{ maxHpIs: { op: '<' } }` (con menos HP máximos que la unidad),
  `{ highest: ['atk'], atStart: true }` (con más Atk "al empezar la batalla"), `{ notRefresher: true }` (sin Sing ni Dance),
  `{ range: 2 }` (alcance 2; en `ally()` y `foes()` no vale: `{ families: MELEE }` o `RANGED`), `{ orUnit: true }` (si no hay ninguno, la unidad),
  `{ ifNone: otroGrupo }` (solo si en ese otro grupo no hay nadie; con `us(0, …)`, la propia unidad),
  `{ pairedApart: true }` (pareja de apoyo de otro aliado), `{ besideOwn: 2 }` (con un compañero a 2), `{ onlyOne: true }` (si queda más de uno, nadie),
  `{ canAct: true }` (aún puede actuar), `{ savior: true }`, `{ specialAtMax: true }`, `{ hasPenalty: true }`, `{ rowsColumns: 1 }` (su fila o su columna)… Columnas o filas sueltas:
  `'19x3'` (3 columnas) y `'3x19'` (3 filas).
- **Qué**: `give`, `sap`, `leave`, `strip`, `postCount` y `postDmg`, como después del combate, y además
  `cure(7, us(2))` (curar; `postHeal` es solo para `P`; `{ belowHalf: true }` = más cuanto menos HP tenga, como Rehabilitate), `gt('atk/spd', 2, 10)` (Great Talent +2, máximo 10),
  `neut('penalty', 'unit', { count: 2 })`, `again()` (otra acción), `renewCanto()`, `vein('stone', { within: 2 }, 1)`,
  `vein('ice', { rowsColumns: 3 }, 1)`, `vein('haze', { closestFoes: 2 }, 2)`, `vein('stone', { square: 5 }, 1)` (cuadro de 5 × 5), `{ diagonals: true }` (la del objetivo y sus 4 diagonales),
  `{ ring: 2, allies: mAllies(2, { target: true }) }` (a 2 casillas justas de la unidad o de esos aliados), `across()` (los de al lado, al otro lado),
  `renew('weapon' | 'special' | 'style')` (reactiva lo gastado), `steal(2, 'essence-drain')` (en `P`), `shiftZone`,
  `fewerActions(1)`, `cadenza({ within: 2 })`, `shareBonuses`, `spreadBonus`, `pen2bon`, `resist` y `endAct`.
- **Límites**: `lim(1)` = una vez por turno; `lim(1, 'map')` = por partida; `lim(1, 'turn', true)` = por equipo;
  `lim(1, 'turn', false, true)` = solo se gasta si le llega a alguien; `lim(1, 'rest')` = descansa 2 turnos, contando
  el del uso. En los bloques de combate se pone una palabra más entre los argumentos: `once` (una vez por turno, en el
  primer combate en que llegue a actuar) y `rest`.
  `again` ya es una vez por turno: `again({ times: 2 })` para dos. Si una skill da otra acción por dos sitios y se cuentan aparte,
  `again({ apart: true })` en uno de ellos.
- **Great Talent por una aura**: `gt('atk/spd', 4, 12, grupo, undefined, 24)` = +12 para todos y +24 para quien lleva la skill.
- **Con `can`**: `canto(2)`, `canto('remaining', { plus: 1 })`, `canto('distance', { plus: 1, max: 4 })`,
  `mov(1)`, `pass`, `warp(mAllies(2), 1)` (junto a un aliado a 2 o menos), `guide(mAllies(2), 1)` (sus aliados, junto a
  ella), `obstruct(1, 2)`, `style('Nombre', { from: 2, to: 4, rest: 1 })`, `helpMove('swap')`, `helpRange(2)`,
  `cantoAssist('sing')` (Sing/Dance con Canto; con `{ otherCanto: true }`, solo con el Canto de otra skill), `keepsAction(3)` (los rivales no acaban su acción), `immune({ penalties: true })` ("cannot be inflicted with any Penalty"; `{ statuses, rowsColumns }` si es un estado o vale también para los aliados), `style('Nombre', { alone: true })` (no sirve si otro aliado lo tiene), `style('Nombre', { anyArmor: true })` ("suffers a counterattack if foe is armored", sin decir el alcance),
  `style('Nombre', { assist: true, from: 1, to: 5, rowsColumns: 3, still: true, rest: 0 })` (Style para asistir; con `restsIfGives`, descansa
  solo si su skill dio otra acción), `leap`, `guardsBonuses(3)` (los rivales no les quitan los Bonus),
  `moreAgain('share-spoils-plus', 2)` (ese estado da otra acción dos veces por turno), `onlyThisAgain` (Emblem Edelgard), `movesFirst` (Quick Draw), `countsTwice` (Turmoil)…

```js
mas('chill-spd-3', { e: T(sap('spd', 7, mFoes(null, { highest: ['spd'] }))), map: null });
mas('sing', { e: HU(again({ target: 'ally' })), map: null });
mas('wings-of-mercy-3', { e: can(warp(mAllies(null, { hpAtMost: 50 }), 1)), map: null });
```

**Estados y botones**, en el mismo archivo para `completar.mjs`:

```js
estado('gallop', { e: can(mov(2)) });
boton('eirika-twin-refulgence', { desc: '…descripción propia…', recarga: 'odd-turns', e: B(leave('dodge', us('3x3'))) });
```

La descripción en inglés de un estado o un botón va en `data/en/statuses.json` o `data/en/buttons.json` (la prueba avisa si falta).

`recarga`: `'odd-turns'` o `'every-third-turn'`; sin ella, una vez por partida. `map: null` quita el
`mapPart`: solo cuando ya no queda nada por escribir. Lo que el formato no sabe decir se deja en `map`, con
palabras; no se escribe algo parecido.

## Frases de mapa (`mapa.mjs`)

Para escribir los efectos de mapa de muchas skills a la vez se escribe **cada frase del texto original**, no cada
skill: `node scripts/skills/mapa.mjs lotes …` junta las frases que solo cambian en números, stats o estados (una
**familia**) y la herramienta reparte lo escrito entre todas las skills donde salen.

```js
// «At start of player phase or enemy phase, if unit's HP ≥ 25%, grants Atk/Res+6, «en-garde», and «dodge» to unit and allies within 2 spaces of unit for 1 turn.»
fr('M0a1b2', (N, S, E) => TP(hp(N[0]), give(S[0], N[1], us(N[2])), leaves(E, us(N[2]))));
```

- `N` = los números del texto en orden (también el 1 de "for 1 turn"); `S` = los stats, en minúsculas (`'atk/res'`; "Atk/Def and Spd" son
  dos: `S[0]`, `S[1]`); `E` = los estados, escritos «id» en el lote. Usar `N[i]`, `S[i]` y `E[i]`, no el valor, si la familia tiene
  varios miembros. Con un solo miembro da igual, y se lee mejor el valor.
- `leaves(E, objetivo)` deja varios estados (`E.slice(1)`, `['guard', 'panic']`). `st(S[1], S[2])` = lista de stats para `highest` y `lowest`.
- Devuelve bloques, o `nada('por qué')` si la frase no hace nada en el mapa de Summoner Duels, o `{ map: 'frase en español' }` si el formato
  no lo sabe decir. Si solo falta una parte: `{ e: [bloques], map: 'lo que falta' }`. **Nunca algo parecido**: mejor `map`.
- **Solo lo de fuera del combate**. "Durante el combate", "al empezar el combate", "antes del primer ataque" y "recupera N HP después del
  combate" (la propia unidad) ya están escritos en otro sitio: se saltan, sin `map`. Lo demás de después del combate sí se escribe, con `P`.
- Lo de otros modos (Aether Raids, Røkkr, Rival Domains, "except for in Summoner Duels", EXP, SP) no se escribe, ni tampoco "and Pair
  Up cohort": en Summoner Duels no se puede usar Pair Up. Se saltan sin `map`.

| Texto | Se escribe |
|---|---|
| At start of player phase or enemy phase | `TP(…)` |
| At start of turn · At start of player phase · At start of enemy phase | `T(…)` · `TP(…)` · `TP(…)`: solo "start of turn" es `T` |
| At start of turn, and at start of enemy phase (except for in Summoner Duels) | un solo bloque, el primero: `T(…)`; si dice "player phase", `TP(…)` |
| At start of turn and after unit acts (if Canto triggers, after Canto) | `TA(…)`; con "player phase or enemy phase", `TP(…)` y `AA(…)` |
| After start-of-turn effects trigger | `TT(…)` |
| to unit and allies within 2 spaces of unit | `us(2)` |
| to unit and all allies · to all allies | `us(null)` · `mAllies(null)` |
| to adjacent allies · to infantry allies within 2 spaces | `mAllies(1)` · `mAllies(2, { moveTypes: ['infantry'] })` |
| to unit and support partner | `'unit'` y `mAllies(null, { partner: true })` |
| target ally = su pareja o, si no hay, el aliado con más Def (el stat lo pone la herramienta), a 3 casillas | `mAllies(3, { target: true })`; sin distancia, `mAllies(null, { target: true })` |
| ally with the highest Atk (excludes unit) | `mAllies(null, { highest: ['atk'] })` |
| on closest foes and foes within 2 spaces of those foes | `closest(2)` |
| on closest foes · on closest foes within 5 spaces and foes within 2 spaces of those foes | `closest()` · `mFoes(5, { nearest: true, spread: 2 })` |
| on nearest foes within 4 spaces of both unit and target (asistencia) | `mFoes(4, { nearest: true, around: 'both' })` |
| on closest foes to unit and target and foes within 2 spaces of those (asistencia) | `closest(2, { around: 'both' })` |
| on foe with the highest Atk+Spd total · … and foes within 2 spaces of that foe | `mFoes(null, { highest: ['atk', 'spd'] })` · con `spread: 2` |
| on foes in cardinal directions with Res < unit's Res | `mFoes('1rc', { statIs: { key: 'res', op: '<' } })` |
| on foes within 3 rows or 3 columns centered on unit with Res < unit's Res+5 | `mFoes('3rc', { statIs: { key: 'res', op: '<', plus: 5 } })` |
| on foes that are within 2 spaces of another foe | `mFoes(null, { besideOwn: 2 })` |
| on foes with HP < unit's HP-1 | `mFoes(null, { hpIs: { op: '<', plus: -1 } })` |
| if unit is within 2 spaces of an ally · if number of allies within 2 spaces ≥ 2 | `ally(2)` · `ally(2, { n: 2 })` |
| if unit is not adjacent to an ally · if number of adjacent allies ≤ 1 | `not(ally(1))` · `ally(1, { n: 1, op: '<=' })` |
| if there is a foe within 4 spaces | `foes(4)` |
| if unit's Special cooldown count is at its maximum value | `cmp(cdNow(1), '=', cd(1))` |
| grants Special cooldown count-2 | `postCount(-2)`; a otros, `postCount(-2, mAllies(1))` |
| if unit's attack can trigger unit's Special | `trig('attack')` |
| if foe's attack can trigger unit's Special | `trig('defensive')` |
| unit can move 1 extra space (that turn only…) | `leave('mobility-increased', 'unit')` |
| if unit transforms / if unit is transformed | `flag('transformed')` |
| If a Rally or movement Assist skill is used by unit or targets unit | `H(withAssist({ kinds: ['rally', 'movement'] }), …)` |
| If a Rally or movement Assist skill is used by unit | `withAssist({ as: 'used', kinds: ['rally', 'movement'] })` |
| to unit and target ally or unit and targeting ally | `'unit'` y `'ally'`, dos efectos |
| to allies within 2 spaces of both unit and target (including unit and target) | `us(2, { around: 'both' })` |
| If Sing or Dance is used · When healing an ally with a staff | `kinds: ['refresh']` · `kinds: ['staff']`, los dos con `as: 'used'` |
| Special de bastón: "When Special triggers" con una curación | `H(withAssist({ as: 'used', kinds: ['staff'] }), ready(), …)` |
| (asistencias) to target ally · to target ally and allies within 2 spaces of target | `HU(give('atk', 4, 'ally'))` · y `mAllies(2, { around: 'ally' })` |
| grants another action to unit (once per turn) | `again()`: ya es una vez por turno |
| …is also considered to have been triggered | `again({ alsoSpent: true })` |
| takes priority over / highest priority | `again({ priority: true })` |
| and if Canto has already been triggered, re-enables Canto | `renewCanto()` |
| After combat, if unit attacked, inflicts X on target and foes within 2 spaces of target | `P(attacked(), …, … foesNear(2))`: siempre dos efectos, `'foe'` y `foesNear(2)` |
| After combat, if unit attacked, grants X to unit and allies within 2 spaces of unit | `P(attacked(), give(…), give(…, alliesNear(2)))` |
| If unit initiates combat, … after combat | `P(init, …)` |
| If unit's Special triggered… after combat | `P(fired(), …)` |
| neutralizes two Bonus effects on foe | `neut('bonus', 'foe', { count: 2 })`; "stat penalties" = `{ only: 'stats' }` |
| applies Divine Vein (Flame) on unit's space and spaces within 2 spaces for 1 turn | `vein('flame', { within: 2 }, 1)`; en el espacio del objetivo, `{ within: 2, around: 'target' }`; "5 spaces in a line centered on foe's space" = `{ line: 5 }`, "and on the 5 spaces behind those spaces" = `{ line: 5, rows: 2 }`; aunque la unidad caiga, `vein(…, 1, { evenIfDefeated: true })` |
| applies Divine Vein (Ice) to spaces 2 spaces away from unit (excludes spaces occupied by a foe…) · …from target after movement | `vein('ice', { from: 2, within: 2 }, 1)` (lo excluido ya lo hace el motor) · `{ from: 2, within: 2, around: 'ally' }` |
| …to spaces 2 spaces away from the foes with the lowest Res among those that are closest to unit | `vein('ice', { closestFoes: 2, from: 2, lowest: ['res'] }, 1)` |
| if there is no Divine Vein (Ice) currently applied by unit or allies | `not(flag('team-ice'))`; (Icicle), `'team-icicle'`; "Divine Vein ice effects (such as Ice or Icicle)", `'team-any-ice'` |
| if unit's space has a Divine Vein effect applied by unit's team · any space within 2 spaces of unit has a Divine Vein effect or counts as difficult terrain | `flag('own-divine-vein')` · `flag('rough-nearby')` |
| if at least one ally has been defeated · if unit has entered combat during the current turn | `any(flag('team-lost'), flag('team-lost-before'))` · `flag('fought')` |
| For allies within 3 spaces of unit, restores 7 HP after their combat | `postAllies(3, postHeal(7))`; con `init`, solo si lo inician ("If ally initiates combat, grants another action to that ally after combat" = `postAllies(3, init, again())`) |
| After unit acts, if an ally within 3 spaces of unit initiates combat, grants another action to unit after ally's combat | `OC(by(mAllies(3)), again(…))`; "if support partner or an ally within 3 spaces" = `by(mAllies(null, { partner: true }), mAllies(3))` |
| If a Rally or movement Assist skill is used by an ally with X active (excluding unit), grants another action to that ally | `OH(withAssist({ kinds: ['rally', 'movement'] }), by(mAllies(null, { status: 'x' })), again({ target: 'ally' }))` |
| if target ally has already acted, grants another action to target ally | `HU(again({ target: 'ally' }))`: el motor ya mira que haya actuado y no lleve Sing ni Dance |
| after combat, grants another action to ally with the highest HP within 2 spaces that has already acted (once per turn) | `AC(lim(1, 'turn', false, true), again({ target: mAllies(2, { spent: true, mostHp: true }) }))`: con otro aliado, el "una vez por turno" va en `lim`; "Sing or Dance can be granted" = sin `notRefresher` |
| Enables Canto (2) · (Rem. +1; Min 2) · (Dist. +1; Max 4) | `can(canto(2))` · `canto('remaining', { plus: 1, min: 2 })` · `canto('distance', { plus: 1, max: 4 })` |
| Enables Canto (3) during turns 1 through 4 | `can(turn('<=', 4), canto(3))` |
| When Canto triggers, enables unit to use Reposition on ally (this effect is not…) | `can(cantoAssist('reposition'))`; igual `'swap'`, `'shove'`, `'smite'`, `'draw-back'`, `'pivot'`; Distant Swap = `cantoAssist('swap', { spaces: 2 })`. No es `helpMove` |
| (asistencias) Target ally moves to opposite side of unit · Unit and target ally swap spaces · Pushes target ally 1 space away | `can(helpMove('reposition'))` · `helpMove('swap')` · `helpMove('shove')`; 2 espacios = `'smite'` |
| Equipping this skill counts as equipping a Sing or Dance skill | `can(refresher)` |
| Unit can move to a space within 2 spaces of any ally within 6 spaces | `can(warp(mAllies(6), 2))` |
| Allies within 3 spaces of unit can move to a space within 2 spaces of unit | `can(guide(mAllies(3), 2))` |
| Foes with Range = 2 cannot move through spaces within 2 spaces of unit | `can(obstruct(undefined, 2))`; `obstruct(1, 2)` = las dos |
| Foes cannot warp into spaces within 4 spaces of unit | `can(blockWarps(4))` |
| Foes with Range = 1 cannot warp into spaces within 3 spaces and foes with Range = 2 … within 4 spaces | `can(blockWarps(3, 1), blockWarps(4, 2))` |
| For each foe within 5 spaces of unit, unit can move to any of the nearest spaces that are 2 spaces away from (adjacent to) that foe | `can(approach(5))`: las casillas desde las que alcanza a ese rival |
| enables Cadenza against any foe within 3 rows and 3 columns centered on target after combat | `P(init, cadenza({ square: 3 }))` |
| enables Cadenza against any foe within … the range of unit's area-of-effect Special (up to twice per turn) | `P(…, cadenza({ specialArea: true, times: 2, again: true }))`; `times` y `again` no cuentan en Summoner Duels |
| enables Cadenza against foes within Y spaces of unit who have entered combat… or have been hit by an area-of-effect Special (Y = unit's range +1) | `P(init, cadenza({ beyond: 1, foughtOnly: true }))` |
| that foe's action ends immediately (después del combate) | `P(…, endAct('foe'))` |

**El formato no sabe decir** (va en `map`): un número de casillas o una cantidad que dependa de algo que no esté en Condiciones, Cantidades o
los filtros; Styles de asistencia; y lo que pasa si la unidad cae. Las que quedaron así, en `docs/mecanicas/skills.md` §Pendiente.

**Lo que solo actúa en otros modos** va en `otros` (`mas(id, { otros: '…', map: null })`): la pantalla dice que en Summoner Duels no hace nada.

**Después de compilar**: `repartir.mjs` junta las frases de cada skill en un archivo para `completar.mjs`, que es quien escribe en `data/`:
```
node scripts/skills/mapa.mjs lotes <carpeta> --wiki <textos.json>
node scripts/skills/mapa.mjs compilar <lote>.json <lote>.mjs <lote>.out.json
node scripts/skills/repartir.mjs <salida>.mjs --wiki <textos.json> <carpeta>
node scripts/skills/completar.mjs <salida>.mjs --probar
```
`textos.json` tiene los textos originales, leídos con el navegador integrado: es un archivo local y no va al repositorio. Con pocas skills nuevas
no hace falta: basta `completar.mjs`.

## Specials (`sp`)

`sp.offensive(sp.stat('def', 80))` = + 80 % de su Def · `sp.greatest('spd/def', 40)` ·
`sp.foeStat('atk', 20)` · `sp.greatestOfBoth('atk', 40)` · `sp.base(150)` = +150 % del daño ·
`sp.foeDef(50)` = Def/Res del rival 50 % menor · `sp.missingHp(50)` · `sp.flat(10)`.
Varias se suman; la última puede ser `{ heal: 30 }` = cura 30 % del daño. Con
condición: `sp.stat('atk', 10, adv)`. `sp.defensive(40, 1)` = reduce 40 % a 1 casilla (`sp.defensive(40)`, a
cualquier distancia) · `sp.miracle` · `sp.area(150, ['.x.', 'xtx', '.x.'])` = área × 1,5 con esa zona (`docs/mecanicas/mapa.md` §5) · `sp.afterCombat` (Galeforce) · `sp.map` (no actúa en combate).
Con varias opciones: `sp.stat('atk', 40, { if: adv, step: step('foe-attacks', 10), hpAtLeast: 70 })`. Lo demás del texto va en `e`.

## Criterios (para que todos escriban igual)

1. **"Al empezar el combate" con stats o cantidades** ("20 % de su Spd al
   empezar el combate") = `start`. Si no lo dice, el valor en combate.
2. La **condición** vale para todo lo que el texto cuelga de ella, también para
   "recupera 7 HP después del combate" (repetirla en `P`).
3. **"No aplica a / salvo Specials de área"** = lo normal: no se escribe nada.
   "Salvo los de Røkkr" se ignora. "También con Specials de área" = `aoe: true` / `applies: 'both'`.
4. **"Carga de Special +1/−1 por ataque"** = `charge()` / `guard()`. "Solo cuenta el
   valor más alto" no se escribe.
5. **Rivales cercanos**: si el texto cuenta "rivales dentro de las 3 filas…" o "a
   N casillas" contando al del combate, sumarlo en `base` (siempre está cerca).
   Si dice "sin contar al objetivo", no.
6. **"Sin contar bonus de stats"** = `nBon`. "Tiene algún efecto Bonus" = `bon`.
7. **"X si no puede hacer doble ni atacar dos veces"** en Potent Follow = `no`.
8. **Transformada**: `C(flag('transformed'), up('atk', 2))` y lo demás que diga, también en las armas
   que lo demás lo hacen solo en el mapa. Transformarse lo hace el motor: no se escribe.
9. **"Dagger N"**, "reciben Def/Res −7 hasta su próxima acción" después del
   combate: `P(attacked(), sap('def/res', 7), sap('def/res', 7, foesNear(2)))`. Un **estado** al
   rival del combate (Panic, Gravity, Deep Wounds…) sí, y también el daño o la
   curación con "si la unidad atacó": `P(attacked(), leave('gravity'), postDmg(4, 'unit'))`.
10. **"Mientras dure un Style"** = `flag('style')`. Cadenza = `flag('cadenza')`.
11. **Aether Raids, Rival Domains, Røkkr, EXP, SP, Arena**: no se escribe nada.
12. Un estado que la unidad se da **al inicio del turno** va en `T` ("En el mapa"). Lo que "en
    combate" hace, en `C`.
13. **"First attack"**: si el texto aclara que con "unit attacks twice" son el primer y el segundo golpe, `first-attack`
    (los dos). Si no lo aclara, `first-strike` (solo el primero): se vio en el juego (`combate.md` §3). **"Can make a follow-up attack"** =
    `follows()`; no confundir con `on: 'follow-up'` (el alcance de un golpe).
14. Un "Si… ; si no, …" son dos bloques con `cond` y `not(cond)`.
15. **No existe** (va en `pend`): cuántos combates o derrotados lleva el turno (salvo los `flag` de arriba),
    lo que solo pasa en el segundo golpe de un ataque de dos (salvo `foe-second-hit`), Specials que solo se
    activan una vez por turno, héroes Mythic / Legendary. Lo que un **Style** cambia de distancia, alcance o
    contraataque ("sufre contraataque si el rival es acorazado…") es de mapa: va en `map`, no en `pend`.
16. **Una vez por combate o por turno** en reducciones: "por combate" = `once: true` en la reducción; "por turno"
    = `once` como argumento del bloque. `first` es solo para "su primer combate del turno".
17. Transformada con "Atk/Def −X (X = casillas + 3; máx. 6)…, si X ≥ 5…": `const x = A({ base: 3, max: 6 }, moved(1))` y
    `C(flag('transformed'), up('atk', 2), down('atk/def', x))`,
    `C(all(flag('transformed'), cmp(x, '>=', 5)), cut(30, { on: 'first-strike' }))`.
18. **Lo que explica un estado no es de la skill.** En la wiki, el texto de una skill lleva detrás el de los estados que nombra
    (【Union】 y varios párrafos). Eso ya está en `data/statuses.json`: repetido en la skill, cuenta dos veces o actúa sin el estado.
    Un párrafo marcado `[¿explicación de 【X】?]` puede ser de las dos cosas: es de la skill si es el texto de un refinado o si 【X】 no dice eso.
    `tests/data/estados-repetidos.test.ts` avisa de los efectos iguales a los de un estado que la skill da; los que de verdad son suyos, en su lista.
19. **Un bastón refinado** no tiene en la wiki un texto aparte para lo que comparten sus refinados: si el refinado cambia lo que hacía la base, hay que escribirlo en
    `any`. Si no, actúan las dos cosas (pasó con Kia Staff).
20. **"In up to 2 combat instances per turn"** al cambiar el triángulo = `twiceTriangle` en el bloque, con `combat-distance` ≤ 3; a 4 o más, otro bloque sin límite.
21. **Specials de después del combate** (Galeforce): `trigger: 'after-combat'` y, en su bloque, la condición `special-triggered`; sin esa condición actúan aunque no
    estén cargados. "Restricts movement to 1 space" a quien recibe la acción = `again({ slows: true })`.
22. **"After combat, if unit's Special triggered, grants … to allies"** en un Special: a los aliados, con `evenIfDefeated: true`, lo diga o no el texto (`combate.md` §9). Si es a los
    rivales, sin él.
23. **Una condición que decide cambios de stats** ("if foe's Def ≤ unit's Def+5, inflicts penalty on foe's Atk/Spd…") mira los de antes del combate (`start`), lo diga o no el
    texto. Y "first combat they initiate this turn **and** target foe's first combat initiated against them" pide las tres cosas: que ataque ella, su primer combate y el primero del
    rival (`skills.md`). La única que mira los del momento, y después de todo lo demás, es Guardian's Bow (`afterStats: true` en su bloque): lo dijo un aviso oficial.
24. **"After combat, if unit attacked"** = `attacked()`: actúa aunque la unidad caiga. Si el texto pide además "if unit initiates combat", van las dos condiciones y entonces
    tiene que sobrevivir (`combate.md` §9).
25. **Una "otra acción" con límite** ("once per turn", "will not trigger again for 2 turns") va en un bloque con su límite y con lo que hace a la vez (Gravity, Isolation, Canto otra
    vez): si la acción la da otra skill, ese bloque entero cuenta como no activado (`mapa.md` §10).
26. **Styles**: sin `from` ni `to` si no cambian el alcance (y entonces sí hay movimientos después del combate); `yields: 'skills'` en las armas Arcane; `ownPath: true` si su texto
    no dice "cannot move through spaces within X spaces of foe that has triggered the Bulwark effect".

27. **"Only twice per turn for player's whole team; counted as having triggered even if…"** (Loving Nurturer) = `twicePerTeam` en el bloque de la unidad y en el del aura: comparten la
    cuenta. **"The number of spaces from unit's space to foe's space"** = `dist(…)`: casillas de verdad, también en Cadenza.
28. Después de compilar con `compile.mjs`, `integrar.mjs` deja en `mapPart` las frases de mapa aunque su efecto ya esté escrito: si está todo, quitarlo (una prueba avisa).

## Ejemplo

Texto: "Si la unidad inicia el combate o tiene un aliado a 2 casillas o menos,
en combate tiene Atk/Spd/Def/Res +5, hace daño extra = 20 % de su Spd (también
con Specials de área) y el primer ataque del rival hace un 30 % menos de daño;
recupera 7 HP después del combate."

```js
fam('F0001', () => {
  const c = any(init, ally(2));
  return { e: [C(c, up(5), dmg(pct(20, 'spd'), { aoe: true }), cut(30, { on: 'first-strike' })), P(c, postHeal(7))] };
});
```

Comprobar: `node scripts/skills/compile.mjs <lote.json> <efectos.mjs> <salida.json>`.
Los ERROR se arreglan. Los avisos comparan el texto con los efectos (números y
mecánicas): mirar cada uno; si el efecto está bien, se deja. Ids de estados:
`node scripts/skills/estados.mjs` (o con una palabra para filtrar).
