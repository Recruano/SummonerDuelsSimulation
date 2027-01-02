# Skills como datos

Cómo se describe una skill en `data/skills/*.json` para que el motor la
entienda sin código nuevo. Tipos en `src/engine/types.ts`, validación en
`src/data/validate.ts`, evaluación en `src/engine/skills/`.

Fuente de las mecánicas de cada skill: su página en la wiki (campo `wikiPage`),
consultada el 2026-12-18. Las descripciones (`description`) son **nuestras**,
en español; nunca la descripción oficial.

**Dónde está cada skill.** Todas las del juego tienen ya sus efectos, en uno de
estos dos sitios:

- `data/skills/`: 303 skills completas, hechas a mano (con pruebas propias).
- `data/effects/`: **solo los efectos** de las demás, por
  `id`. Su nombre, stats y quién la puede llevar están en `data/catalog/skills/`
  y su descripción en `data/catalog/descriptions/`; `src/data/effects.ts` junta
  las tres cosas al cargar. Así una skill no repite sus datos en dos archivos.

Una skill nueva se añade al catálogo (`scripts/wiki/README.md`) y sus efectos se
escriben con la notación corta de `scripts/skills/GUIA.md`. Términos de las
descripciones: `docs/mecanicas/glosario.md`.

## Campos de una skill

| Campo | Qué es |
|---|---|
| `id` | kebab-case, único (`death-blow-3`) |
| `name`, `wikiPage` | nombre en inglés y página de la wiki |
| `description` | descripción propia, opcional |
| `slot` | `weapon`, `assist`, `special`, `emblem` (anillo), `a`, `b`, `c`, `seal`, `x`, `captain` |
| `exclusive` | solo la lleva su dueño original (quién es: `owners`, en el catálogo) |
| `canUseWeapon`, `canUseMove` | quién puede llevarla (ausente = cualquiera) |
| `statModifiers` | bonus fijos que se ven en la ficha (en armas incluye el poder) |
| `specialCooldownChange` | −1 acelera el Special equipado (Killing Edge+), +1 lo ralentiza |
| `sacredSeal` | (solo A, B y C) también existe como Sacred Seal (ver abajo) |
| `effects` | lista de **bloques de efectos** (ver abajo) |
| `mapPart` | lo que hace en el mapa y el motor aún no sabe: se pone a mano (hoy ninguna; para skills nuevas) |
| `otherModes` | lo que solo hace en otros modos (EXP, Aether Raids…): en Summoner Duels, nada |
| `pending` | efecto de combate que el motor todavía no sabe aplicar; la calculadora avisa (hoy ninguna) |
| `assistKind` | (asistencias) `rally`, `movement`, `refresh`, `staff` u `other` |
| `savior` | da Savior (`protects`) o lo impide (`prevents`): `combate.md` §11. `refineSavior`, solo con su refinado |
| `targetAlly` | stat con el que elige a su "aliado objetivo" si la pareja de apoyo no está en el equipo |
| `marks` | qué aliados cumplen el filtro `marked` de la skill (`dragon-slayer`, `beast-dancer`) |
| `emblemUnit` | (anillos) su Emblem Hero, que no puede llevar su propio anillo |

Armas: además `might`, `range` (1 o 2) y `effectiveAgainst`. Specials:
`cooldown` y `special` (ver `combate.md` §8); los de área llevan su zona en
`special.area` (`mapa.md` §5).

**Armas refinadas**: si el refinado cambia los efectos, van en
`refineEffects`: `any` sustituye a `effects` en cualquier refinado, y `skill1` /
`skill2` son lo que añade cada refinado de efecto. Si el refinado solo cambia
stats, no hace falta nada.

## Bloques de efectos

```json
{ "when": "during-combat", "if": { …condición… }, "then": [ …efectos… ] }
```

- `when`: el momento de activación.
  - `during-combat`: actúa durante el combate.
  - `after-combat`: actúa al terminar el combate (ver `combate.md` §9).
  - `on-map` y `always`: fuera del combate (ver "Efectos de mapa").
- `if`: condición opcional. Sin `if`, el bloque siempre se activa.
- `then`: efectos que se aplican **todos** si se cumple la condición.
- `afterStats`: el bloque se mira después de todos los demás que dan o quitan stats. Solo Guardian's Bow sin refinar ("if unit's Spd > foe's
  Spd at start of combat or during combat"): sus notas en la wiki citan un aviso oficial con un ejemplo (dos Igrene, una con +1 de Spd).
- En una condición `compare`, `noPhantom`: aunque compare a las dos unidades, no cuentan los stats "fantasma". Lo dice el texto de Wyvern Rift,
  Pegasus Rift, Silver Maiden, Airborne Spear refinada, Blue Lion Reign, Blue-Sky Wyvern y Pegasus Skies.

"Unidad" es quien lleva la skill; "rival", su oponente en ese combate.

### Condiciones

| `type` | Campos | Se cumple si… |
|---|---|---|
| `unit-initiates` | — | la unidad inicia el combate |
| `foe-initiates` | — | el rival inicia el combate |
| `unit-hp` / `foe-hp` | `op`, `percent` | HP al empezar el combate `op` percent % de los HP máximos |
| `hp-compare` | `op`, `plus?` | HP de la unidad `op` HP del rival + plus (Fire Boost) |
| `foe-weapon` / `unit-weapon` | `families`, `colors`, `damage`, `range` | el arma del rival (o de la unidad) encaja con todos los campos dados |
| `stat-compare` | `stat`, `op`, `foeStat?`, `plus?` | stat de la unidad `op` stat del rival + plus |
| `allies-within` / `foes-within`, `turn`, `is-captain`, `has-status`, `compare`, `turn-parity`, `flag`, `weapon-triangle`, `special-ready`, `has-assist`, `engaged`, `combat-distance` | ver `estados.md` §3 | situación del combate, turno, capitán, estados y valores calculados |
| `special-trigger` | `who?`, `trigger` | el Special de la unidad (o del rival) se activa así. `attack` = "si su ataque puede activar su Special", **también los de área**; `offensive`, lo mismo si el texto los excluye; `before-combat`, solo los de área; `defensive`, `miracle`… Visto en una partida: Awakening Voice sube el contador de Dark Inferno |
| `special-accelerated` | `who?` | su cooldown máximo es menor que el base del Special (lo acelera el arma u otra skill) |
| `attacks-twice` | `who?` | la unidad (o el rival) ataca dos veces en este combate |
| `special-triggered` | `who?` | su Special se activó en este combate (solo en bloques `after-combat`) |
| `attacked` | `who?` | dio algún golpe en este combate: "si la unidad atacó" (solo en bloques `after-combat`). El bloque actúa aunque la unidad caiga, salvo que pida además quién inició |
| `survived` | `who?` | sobrevivió con 1 HP por un efecto que no es un Special (solo en `after-combat`) |
| `hp-after-combat` | `op`, `percent`, `who?` | sus HP después del combate, en % de los máximos: "después del combate, si tiene 90 % de HP o menos" (solo en `after-combat`). Cuentan ya el daño y la curación de después del combate (`combate.md` §9) |
| `has-special` | `ids`, `who?` | lleva uno de esos Specials (Deliverer's Brand) |
| `special-count-below-max` | `below`, `who?` | al terminar, a su contador le faltan `below` para el máximo (solo en `after-combat`) |
| `move-type` | `types`, `who?` | tipo de movimiento de quien combate, del rival o (en un aura) de quien la lleva |
| `mythic` | — | quien combate es un héroe Mythic (Wings of Light). Para contarlos, el filtro `mythic: true` de `allies-within` |
| `owner-relation` | `is`: `partner` / `target` | (auras) quien combate es la pareja de apoyo, o el aliado objetivo, de quien lleva la skill |
| `can-attack` | `who?` | puede atacar en este combate ("si el rival puede contraatacar") |
| `makes-follow-up` | `who?` | hará un ataque doble |
| `has-effectiveness` | `against`, `who?` | su arma es efectiva contra la otra unidad o contra ese tipo |
| `penalty-neutralized` | `stat`, `who?` | algún efecto neutraliza sus penalizaciones de ese stat (Seal Atk 4) |
| `all` / `any` | `of` | se cumplen todas / alguna |
| `not` | `condition` | no se cumple |

`op` es uno de `>=`, `<=`, `>`, `<`, `=`.

- **HP al empezar el combate**: después del Special de área, si lo hubo
  (`combate.md` §1).
- **Umbrales de HP sin redondear**: se compara `HP × 100` con
  `percent × HP máximos`. Con 43 HP máximos, "75 % o menos" llega hasta 32 HP
  (75 % = 32,25), y "75 % o más" pide 33: es lo mismo que redondear hacia arriba, como
  en el juego. En "o menos" no puede ser así: "HP ≤ 99 %" (Paranoia) se
  cumpliría con la vida llena.
- **Comparaciones de stats**: usan los stats del momento de la evaluación
  (ver el orden en `combate.md` §2).
- **`can-attack` y `makes-follow-up`** se miran cuando todo lo demás ya está
  decidido (primero quién ataca y luego quién dobla): sus bloques no pueden
  cambiar la propia respuesta.

### Efectos de combate (`during-combat`)

| `type` | Campos | Efecto |
|---|---|---|
| `stat-boost` | `stats` | bonus de combate para la unidad (se suman todos) |
| `foe-stat-penalty` | `stats` | penalización de combate para el rival (se suman todas) |
| `unit-stat-penalty` | `stats` | penalización de combate para la propia unidad (Time's Grip, Discord) |
| `neutralize-bonuses`, `neutralize-penalties`, `reverse-bonuses`, `neutralize-status`, `neutralize` | ver `estados.md` §5 | neutralizar bonus, penalizaciones, Panic y efectos de dobles |
| `guarantee-follow-up` | — | la unidad tiene el doble garantizado |
| `prevent-follow-up` | `target` | la unidad (`unit`) o el rival (`foe`) no puede hacer doble |
| `vantage` | `target?` | la unidad contraataca antes (solo sirve al defender); con `target: 'foe'`, Vantage para el rival |
| `desperation` | `target?` | su doble va justo después de su primer ataque, inicie quien inicie; con `target: 'foe'`, el del rival (Great Aether) |
| `neutralize-desperation` | — | anula los efectos que dan eso al rival (Ostian Backbone) |
| `counter-any-range` | — | contraataca a cualquier distancia |
| `prevent-counter` | `target` | la unidad (`unit`) o el rival (`foe`) no puede contraatacar (Firesweep: los dos) |
| `attacks-twice` | — | cada ataque son dos golpes |
| `special-charge` | `target`, `amount` (±1), `on` | carga extra o menor del Special |
| `damage-boost` | `amount`, `target?`, `on?`, `aoe?` | daño extra en los golpes de la unidad (`target: 'foe'`: en los del rival, como Exposure); `aoe`: también en su Special de área (`only`, solo en ese); `hpAtMost` / `hpAtLeast`: solo si en el momento del golpe tiene ese % de HP o menos (o más) |
| `damage-reduction` | `percent`, `on?`, `applies?` | reduce un % el daño que recibe; `applies`: `combat` (por defecto), `aoe` (solo el área) o `both` |
| `flat-damage-reduction` | `amount`, `on?`, `applies?` | reduce en X el daño que recibe |
| `damage-cap` | `max?` (1), `on?`, `once?`, `of?` | el daño que recibe queda en `max` como mucho, después de todas las reducciones (Collapsed Star); con `of: 'foe'`, el que hace ella (Oath Dagger) |
| `reduce-damage-reduction` | `percent`, `of`, `on?` | rebaja un % las reducciones % que no vienen de un Special (de `foe` o de `unit`); `on: 'special-ready'`, solo con su Special listo o ya activado; `on: 'special'`, solo en el golpe que lo activa |
| `neutralize-damage-reduction` | `of`, `on?` | anula esas reducciones (Share Spoils); `on`: solo al activar su Special, en el golpe de después de su Special defensivo o en sus dobles |
| `damage-from-reduction` | `from`, `percent?`, `min?` | su siguiente ataque suma el daño reducido (Reflex); con `percent`, un % del daño de antes de reducir (`from`: `all`, `first-attack` o `first-strike`); `from: 'unit-special'`, lo que redujo su Special defensivo |
| `missing-hp-damage` | `percent`, `max?`, `on?` | daño extra = % de los HP que le faltan en el momento del golpe (Berserker Axe) |
| `dealt-damage-reduction` | `min?`, `max`, `on?` | reduce el daño del rival en los HP que le faltan al rival (Dosing Fang) |
| `raise-damage-to-foe-hp` | `on` | el daño de antes de reducir es como mínimo HP del rival − 1 (Bane) |
| `damage-floor` | `min` | sus golpes hacen como mínimo X de daño |
| `prevent-special` | `target`, `aoe?`, `on?` | la unidad o el rival no puede activar Specials (con `on`, solo los que saltarían con el golpe que activa el suyo) |
| `special-attack-stat` | `stat`, `percent` | al activar su Special, ese % de ese stat hace de Atk (Sandstorm) |
| `phantom-stat` | `stats` | stats que solo cuentan al comparar con otra unidad, también en las auras y en el mapa (Close Call 4: Spd +7) |
| `lower-defense` | `aoe?`, `on?` | calcula su daño con la menor entre la Def y la Res del rival (Hexblade); `aoe`, también con su Special de área: siempre, salvo que el texto lo limite al combate; `on: 'special'`, solo al activar su Special |
| `use-defense` | `stat`, `aoe?` | calcula su daño siempre con ese stat del rival (Hel Scythe: la Res). No es "la menor entre Def y Res", así que `disable-lower-defense` no lo anula |
| `disable-priority-changes` | `of?` | sin Vantage, Desperation ni doble inmediato en este combate (Hardy Bearing); con `of`, solo se anulan los que dan las skills de esa unidad |
| `follow-up-spd-difference` | `target`, `amount` | suma X a la diferencia de Spd que necesita la unidad o el rival para doblar |
| `potent-follow` | `percent`, `percentNoFollowUp?`, `spdMargin?` | golpe extra de Potent Follow (`combate.md` §7) |
| `neutralize-special-charge` | `what` (`bonus`/`penalty`), `of` | Tempo: anula la carga +1 del rival o la −1 propia |
| `special-count` | `target`, `change`, `before` | cambia el contador justo antes de `unit-first-attack`, `unit-first-follow-up`, `foe-first-attack`, `foe-first-follow-up`, `foe-second-hit` (segundo golpe de quien ataca dos veces), `unit-every-hit` (cada golpe suyo), `unit-every-follow-up`, `after-first-special` (tras activar su Special por primera vez) o `area-special` (antes del Special de área) |
| `heal-on-hit` | `amount?`, `percentOfDamage?`, `percentOfMaxHp?`, `on?` | cura en cada golpe, aunque haga 0 (`on: special`: solo al activar su Special; `special-ready`: si está listo o ya se activó; `follow-up`: solo en sus dobles); `hpBelow`: solo con menos de ese % de HP |
| `prevent-healing` | `target`, `when` | Deep Wounds en combate, después o los dos |
| `reduce-healing-prevention` | `percent` | reduce un X % el efecto de Deep Wounds sobre la unidad |
| `combat-begins-damage` | `target`, `amount`, `onlyIfAttacks?`, `alone?` | daño al empezar el combate (no deja en 0 HP). Con `alone` no se suma a los demás: cuenta el mayor (Dosing Fang) |
| `combat-begins-heal` | `amount?`, `percentOfMaxHp?`, `capPercentOfMaxHp?` | curación al empezar el combate; con tope, ese % de los HP máximos + el daño recibido al empezar |
| `survive-lethal` | `nullifyDamage?`, `ifSpecialReady?` | sobrevive con 1 HP a un golpe letal, una vez (no es Special, salvo en un anillo); con `nullifyDamage`, desde ahí los golpes de las dos unidades hacen 0 |
| `neutralize-survive` | `of` | anula los `survive-lethal` de esa unidad |
| `nullify-out-of-combat-damage` | — | anula el daño de después del combate (En Garde; en el mapa vale el estado) |
| `triangle-adept` | `percent` | afinidad del triángulo (no se acumula: cuenta la mayor) |
| `cancel-affinity` | `level` (1–3), `foeOnly?` | Cancel Affinity; con `foeOnly` no anula la afinidad propia (el estado) |
| `staff-full-damage` / `neutralize-staff-full-damage` | — | bastón sin la mitad de daño / anula eso en el rival |
| `neutralize-counter-prevention` | `of?` | anula lo que impide contraatacar a la unidad (o al rival) |
| `disable-terrain` | — | la casilla defensiva no cuenta para ninguna de las dos (Queensblade) |
| `disable-support` | — | ninguna de las dos tiene los stats de Ally Support (Queensblade, Breezy Spear). Va en un bloque sin condición ni aura |
| `vulnerable` | `as?` | los golpes del rival son efectivos contra la unidad; con `as`, solo si el rival es efectivo contra ese tipo (Loptous: cuenta como dragón) |
| `nullify-damage-after-miracle` | — | tras activar Miracle, los golpes de las dos unidades hacen 0 de daño (Vengeful God) |
| `disable-ally-skills` | `of?`, `colors?` | no actúan las auras de los demás rivales (o de los aliados propios); `colors`: solo las de aliados de esos colores. En un bloque propio |
| `disable-statuses` | `statuses` | anula esos estados de la unidad (Ploy, Schism). En un bloque propio |
| `repeat-special-reductions` | — | las reducciones "una vez por combate" de su Special pueden actuar dos veces (Twin Save) |
| `effective-against` / `neutralize-effectiveness` | `targets` | da efectividad, o anula la del rival |
| `scale-foe-damage` / `scale-damage` | `percent` | el daño del rival (o el propio) se calcula al X %, después de las reducciones; el propio, hasta el 200 % (Veteran's Axe) |
| `raise-potent-follow` | `percent`, `ifSpecialReady?` | su Potent Follow es al menos del X % |
| `lost-hp-damage` / `lost-hp-cut-reduction` | `perHp`, `min`, `max` | Resonance: según los HP perdidos en el combate |
| `defensive-special-twice` | — | su Special defensivo reduce dos veces (Shield Fighter) |
| `disable-lower-defense` | `aoe?` | anula "la menor entre Def y Res" del rival (Briar Save) |
| `weaken-special` | `amount` | baja en X el daño de su propio Special (Emblem Marth) |
| `triangle-advantage` / `neutralize-affinity` | — | cuenta como con ventaja de color, también contra incoloros / anula Triangle Adept (Emblem Leif) |
| `triangle-color` | `color` | cuenta como de ese color en el triángulo, y para nada más (Styles "Weapon Triangle") |
| `triangle-stage` | — | un escalón mejor en el triángulo: desventaja → nada → ventaja (Ruined Sky Style) |

En `stats`, cada valor es un número o un **valor calculado** (`estados.md`
§4: "20 % de la Spd", "4 + nº de efectos Penalty, máx. 8"…). Un valor
calculado que da menos de 0 cuenta como 0.

Reglas que aplica el motor (`combate.md` §7 y §8):
- **Dobles**: se cuentan los "garantizar" y los "impedir" de cada unidad; si
  hay más garantizar, dobla; si hay más impedir, no; empatados, decide la Spd.
- **Carga de Special**: `on` dice en qué golpes: `unit-attacks` (los que da la
  unidad), `foe-attacks` (los que da el rival) o `all-attacks`. Los +1 no se
  acumulan entre sí, los −1 tampoco, y un +1 y un −1 se anulan.
  - "Por golpe de la unidad" (Heavy Blade, Bold Fighter) = `unit-attacks`.
  - "Por golpe" a secas (Guard, Special Fighter) = `all-attacks`: cuenta en los
    golpes que da y en los que recibe. Fuente: plantillas de notas
    "CooldownChargePlus" y "CooldownChargeMinus" de la wiki.
- **Daño extra y reducciones** (`combate.md` §3 y §8):
  - `amount` y `percent` aceptan valores calculados. Las cantidades de daño
    se guardan en centésimas y cada efecto se redondea hacia abajo por separado:
    "20 % de la Def" con Def 41 = 8,2 → 8.
  - `on` es el alcance: `all` (por defecto), `first-attack` (los dos golpes si ataca dos
    veces), `first-strike` (solo el primer golpe), `follow-up` o `consecutive`. Cuál de los
    dos primeros toca lo dice el texto: `combate.md` §3. El daño extra acepta además `special` (solo cuando se
    activa su Special ofensivo, como Wo Dao+). Las reducciones aceptan
    además `foe-special` (cuando se activa el Special del rival) y
    `unit-special` (cuando se activa el suyo, como Shield Pulse).
  - Lo que actúa en el área solo puede tener alcance `all` (o `special` en
    el daño extra).
  - Se calculan al final, con los stats ya finales del combate.
  - Una skill con partes que se activan en momentos distintos se escribe en
    varios bloques (Close Call 4: penalización, Spd +7 de comparación y
    reducción condicionada), para que cada condición se evalúe en su fase.
  - La reducción del Special defensivo no se puede rebajar ni anular.
  - Alcances nuevos: `special-ready` (daño extra) y
    `unit-special-ready` / `either-special-ready` (reducciones): mientras el
    Special está listo o tras activarse. `damage-reduction` acepta `once`
    (una sola vez) y `neutralize-damage-reduction` acepta `on: special` (solo
    en el golpe en que se activa su Special; solo con `of: foe`).
  - Las reducciones del bloque de efectos de un Special cuentan como del
    Special: no se rebajan ni se anulan. La excepción es Vital Astra, cuyo
    texto dice que no cuentan como de Special (`nonSpecial`).
  - Alcances nuevos. Daño extra: `first-follow-up`,
    `after-defensive-special` y `after-special` (su siguiente golpe tras activar
    su Special defensivo u ofensivo) y `potent` (el golpe de Potent Follow).
    Reducciones: `after-special` (el siguiente golpe del rival tras activar la
    unidad su Special), `non-consecutive` y `foe-second-hit`.
  - `times: 2` = "dos veces por combate"; `hpAtMost` en el daño extra mira los HP
    en el momento del golpe (Wrath), no al empezar el combate.
- **Lo que cambia golpe a golpe** (`step`): `{ by, amount, max?,
  untilSpecial? }` suma `amount` × lo que lleve contado en ese momento:
  `special-count` (su contador actual), `unit-attacks`, `foe-attacks` (golpes ya
  dados, sin contar este) o `special-triggers`. "Reduce un % = 40 − 10 × contador
  actual" (Great Aether) = `percent: 40`, `step: { by: 'special-count', amount: -10 }`.
  Vale en `damage-boost`, `damage-reduction`, `special-count` con
  `after-first-special` y las fórmulas de los Specials.
- **Valores calculados nuevos** (`estados.md` §4): `maxOf` (el mayor de
  varios términos, "el mayor entre la Spd y la Res del rival") y
  `specialCooldown: 'max'` (cooldown máximo del Special de la unidad, Twofold
  Pulse).
- **Impedir el contraataque** gana a "contraatacar a cualquier distancia"
  (`combate.md` §7).

### Efectos de después del combate (`after-combat`)

| `type` | Campos | Efecto |
|---|---|---|
| `damage` | `target`, `amount` | daño fuera de combate (nunca deja en 0 HP) |
| `heal` | `target`, `amount`, `ignoresDeepWounds?` | curación (no pasa de los HP máximos) |
| `inflict-status` | `target`, `status` | deja un estado de `data/statuses.json` (Fatal Smoke 4: Deep Wounds) |
| `remove-status` | `target`, `status` | quita un estado (Truly Instigated: Imbue) |
| `stat-bonus`, `stat-penalty` | `target`, `stats` | deja un bonus o una penalización; de cada stat cuenta el mayor (Seal, Smoke) |
| `special-count` | `target`, `change` | cambia el contador (no pasa de 0 ni del máximo) |
| `move` | `move` | `retreat`, `drag-back`, `swap` o `push` (`combate.md` §9) |

`target` es `unit`, `foe` o un **grupo**: `{ "who": "foes", "around": "foe", "within": 2 }` = los
otros rivales a 2 casillas o menos del objetivo. `who`: `allies` o `foes` de la unidad;
`around`: desde quién se mide; admite los filtros de las unidades cercanas, y
`evenIfDefeated` si actúa aunque la unidad caiga. Lo aplica el mapa; la calculadora
solo lo cuenta con palabras.

La condición se evalúa al empezar el combate, salvo `special-triggered`,
`attacked`, `survived`, `hp-after-combat` y `special-count-below-max`, que se miran
al terminar. Solo actúan si quien lleva la skill sobrevive. Todo el
daño y la curación se suman antes de aplicarse; luego van los estados, los stats, el
contador y los movimientos (`combate.md` §9).

También se pueden dejar aquí `great-talent`, `neutralize-effects`,
`another-action`, `renew-canto`, `divine-vein` y `cadenza`, que se explican abajo.

## Efectos de mapa (`on-map` y `always`)

Van en la misma lista `effects`; `runBattle` no los mira. Los tipos, en
`src/engine/map/format.ts`; las reglas y el orden, en `mapa.md` §7 a §11; cómo escribirlos, en
`scripts/skills/GUIA.md` §En el mapa. Las usan igual las skills, los estados y los botones.

### Algo que pasa en un momento
```json
{ "when": "on-map", "at": ["start-of-turn"], "if": { … }, "then": [ … ], "limit": { "times": 1, "per": "turn" } }
```

| `at` | Cuándo |
|---|---|
| `start-of-turn`, `start-of-phase` | al empezar el turno. Pasan a la vez; False Start solo frena el primero |
| `after-start-of-turn` | justo después de lo anterior |
| `after-start-veins` | después de ponerse las Divine Veins de los momentos de arriba (The Human Heart) |
| `assist` | con una asistencia; `assist` dice si la usa o la recibe y de qué clase |
| `canto` | al activarse Canto, antes de moverse |
| `after-acting` | al terminar la acción, tras Canto |
| `after-combat` | después de un combate que inicia la unidad, ya en su casilla nueva |
| `ally-combat`, `ally-assist` | después del combate, o de la asistencia, de **otro** aliado; `by` dice cuáles valen |
| `ally-fell` | después del combate en que cae un aliado, a la vez que las demás Divine Veins de ese combate |
| `button` | al pulsar su botón Duo o Harmonized |

| `then` | Qué hace |
|---|---|
| `stat-bonus`, `stat-penalty` | bonus o penalización de stats |
| `inflict-status`, `remove-status` | pone o quita un estado |
| `damage`, `heal`, `special-count` | HP y contador de Special |
| `great-talent` | sube Great Talent hasta el máximo de la skill |
| `neutralize-effects` | quita efectos Bonus o Penalty: todos o los N primeros de la lista (`estados.md` §6) |
| `another-action`, `renew-canto` | puede volver a actuar; puede usar Canto otra vez |
| `divine-vein` | pone una Divine Vein 1 o 2 turnos |
| `cadenza` | (después del combate) activa Cadenza; con `foughtOnly`, solo contra quien ya combatió o recibió un Special de área |
| `share-bonuses`, `spread-highest-bonus`, `penalties-to-bonuses` | reparte o convierte efectos |
| `resist` | en ese momento no le llegan esos estados o penalizaciones |
| `end-action` | termina la acción de quien aún no actuó |
| `steal-bonuses` | (después del combate) quita los Bonus al rival y a los cercanos y los reparte |
| `across` | pasa a los aliados de al lado al otro lado, todos a la vez |
| `renew-uses` | reactiva los límites gastados de su arma o su Special, o su Style |
| `shift-zone`, `fewer-actions` | mueve la zona de captura; quita acciones al rival |
| `heal-share`, `swap-hp` | (asistencia) cura un % de lo que cura el otro (con `highest`, no se suma con otras así); los dos se cambian los HP |
| `raise-bonuses`, `bonuses-to-penalties` | sube los bonus de stats que ya tenga; los vuelve penalizaciones |
| `penalize-highest` | penalización en su stat más alto, o en los N más altos (el Atk cuenta 15 menos) |
| `break-ice`, `clear-vein` | quita el hielo del rival en unas filas o columnas; quita la Divine Vein propia donde está |

`target` es `unit`, `ally` (el otro de la asistencia) o un grupo: `who`, distancia o filas y
columnas, los más cercanos (`nearest`), los de más o menos stat (`highest`, `lowest`), los de sus
mismos juegos (`sameTitles`), los que ya actuaron (`spent`), el de más HP (`mostHp`; si empatan, nadie), los que
tienen su Special al máximo (`specialAtMax`) y los de alrededor de todos ellos (`spread`). `orUnit`: si no hay
ninguno, la unidad. Los demás filtros (HP comparados, los más dañados, con un compañero al lado o sin él, con Savior…) están
explicados uno a uno en `MapGroup` (`format.ts`).

`limit.per`: `turn`, `map` o `rest` (descansa 2 turnos contando el del uso: del 1 al 3); `team`, la cuenta es del equipo;
`ifReached`, solo se gasta si le llega a alguien. Los bloques de combate tienen su propio `limit`:
`"turn"`, `"rest"`, `"map"` o `"triangle"` (dos combates por turno, a medias entre Isaach's Brand y Quadruple Hit). Solo se gasta si el efecto llegó a actuar (`mapa.md` §8). Con `teamLimit: true`, la cuenta es de
todo el equipo y se gasta cuando el rival ataca (estado Goddess of Fate). Con `times: 2` además, son dos veces por turno entre todo el equipo, y se gasta
aunque no llegue a notarse: lo dice el texto de Loving Nurturer ("counted as having triggered even if…").

**"Its first combat they initiate this turn and target foe's first combat initiated against them this turn"** (Perfect
Plan, Goddess of Fate de Fortuna) pide las tres cosas a la vez: que ataque la unidad o su aliado, que sea su primer combate
del turno y que sea también el primero del rival. Si ataca el rival, no actúa: visto en un duelo (Perfect Plan) y en una
pelea de arena (Goddess of Fate). La tabla de efectos de la wiki dice otra cosa.

**Al empezar la batalla** (`moment: 'battle'`, en stats y en HP máximos) es la ficha sin lo que se recibe al desplegarse: los
stats de los legendarios de la temporada, Great Talent y los bonus del mapa. Lo miran Patience, Go No Sen Echo, Resonance
y Far Resound. Visto en el juego con S/R Far Resound: con 42 HP de ficha y 52 en la batalla, el daño propio es 4.
`TODO(verificar)`: si los stats de Pair Up tampoco cuentan (en el motor, sí cuentan).

Una condición que decide **cambios de stats** mira los stats de antes del combate aunque el texto no lo diga (Diva-Pair
Parasol, visto en el juego); si mirara los del momento, sus dos partes podrían dar cosas distintas.

### Lo que la unidad puede hacer
`{ "when": "always", "if": { … }, "then": [ … ] }`, mientras se cumpla la condición: `canto`,
`canto-control`, `canto-assist`, `movement`, `gravity`, `pass`, `unslowed`, `pathfinder`, `charge`,
`warp`, `warp-terrain`, `approach`, `guide`, `curb-canto`, `softens-canto-control`, `obstruct`, `slow-diagonals`, `block-warps`,
`style`, `assist-move`, `no-assist-charge`, `keeps-action`, `own-transform`,
`assist-range`, `no-assists`, `refresher`, `no-start-of-turn`, `transforms`, `only-this-again`,
`moves-first`, `counts-twice`, `snare`, `ignores-snare` y `keeps-bonuses`.

## Auras: skills que actúan en combates de otros

Un bloque con `aura` actúa también (o solo) en los combates de otras unidades:

```json
{ "when": "during-combat", "aura": { "to": "allies", "rowsColumns": 3 }, "then": [ … ] }
```

- `to`: `allies` (sus aliados, no ella), `unit-and-allies` (también ella) o
  `foes` (los combates de esos rivales contra cualquiera de su equipo, también
  los de ella).
- `within` (casillas de verdad entre las dos unidades, no el alcance del arma), `rowsColumns` (N filas **o** N columnas centradas en quien
  la lleva) y `area: [filas, columnas]` (hacen falta **las dos**: "5 filas y 5
  columnas") dicen a quién alcanza; sin ninguno, a todo el mapa. "3 columnas" sueltas = `[19, 3]`.
  En la calculadora no se sabe en qué fila y columna está el rival: un aura sobre rivales con
  `area` (Flower of Ease) solo cuenta con él a 1 casilla, y se avisa.
- Dentro del bloque, "unidad" es quien combate y "rival", su oponente.
  `who: "owner"` lee un dato de quien lleva la skill ("los rivales con menos
  Res que la unidad"), también cuántos aliados tiene cerca (`count: "allies"` con `within`; Múspell
  Fireposy). Un daño de después del combate puede ir a quien la lleva (`owner: true`; Hippity-Hop Axe).
- En el mapa sale solo. En la calculadora, la skill se pone en el aliado que la lleva
  (`situation.allies[].skills`). El resultado las lista en `activeAuras`.
- Cuando el efecto propio y el de los aliados son distintos, van en bloques
  separados.

## Anillos de Engage

Fuente: página "Engage" de la wiki (2026-12-22). Cada **Emblem
Hero** da un anillo que lleva otra unidad (una a la vez; se cambia cuando se
quiera). Tiene dos partes:

1. **Stats** según los merges del Emblem: `stats.md` §6b.
2. **Efectos añadidos al Special** (el texto verde del juego): 15 anillos en
   `data/skills/emblems.json`, ranura `emblem`. No están en el catálogo porque no
   son skills. Doce de ellos dan "4 de daño por punto de cooldown al activar
   el Special" y además lo suyo.

- Sus efectos cuentan **como del Special** (sus reducciones no se rebajan).
- En el mapa (tabla `EmblemHero` de la wiki): lo demás de Byleth, Celica y Micaiah, el Canto de Sigurd, la
  acción extra de Edelgard (que anula las demás), el Style de Lyn, las Divine Veins (Vert e Icicle) de Corrin, y el
  Leap, la casilla de más, el terreno que no frena y las penalizaciones que se quita Camilla al empezar el turno.
- "Una vez por turno" (Hector, Leif, Lucina y Roy): la partida sabe si ya se gastó (`mapa.md` §8, "Cuántas
  veces"); en la calculadora, casilla «Ya gastó su efecto de "una vez por turno"». El de Eirika mira si es
  su primer combate del turno.
- Actúan en Summoner Duels (`summoner-duels.md` §4b).

## Ejemplo: Swordbreaker 3

```json
{
  "when": "during-combat",
  "if": {
    "type": "all",
    "of": [
      { "type": "unit-hp", "op": ">=", "percent": 50 },
      { "type": "foe-weapon", "families": ["sword"] }
    ]
  },
  "then": [{ "type": "guarantee-follow-up" }, { "type": "prevent-follow-up", "target": "foe" }]
}
```

## Sacred Seals

Fuente: página "Sacred Seals" de la wiki y la plantilla SealCosts de la página
de cada skill (qué niveles existen como sello).

- Muchas skills A, B y C existen también como Sacred Seal. En los datos van en
  su archivo (`a.json`, `b.json`, `c.json`) con `sacredSeal: true`; en la
  build se ponen en la ranura `seal`. `seals.json` queda para los sellos que no
  son skills A/B/C.
- Un sello se evalúa en la posición de la ranura de sello (después de la C).
- La misma skill puede estar a la vez en su ranura y como sello: **sus efectos
  se suman** (p. ej. Death Blow 3 dos veces = Atk +12). Las reglas de "no se
  acumula" de cada efecto se siguen aplicando (carga de Special).
- `TODO(verificar)`: las restricciones de arma y movimiento del sello son las
  de la skill (es la misma fila de la tabla de la wiki).

## Skills cargadas

Mecánicas tomadas de la página de cada skill y de su tabla Cargo
(StatModifiers, Cooldown, CanUseWeapon, CanUseMove, WeaponEffectiveness).
Cuando la tabla deja CanUseWeapon en blanco, se lee la plantilla `WeaponList`
de la página. Las marcadas con (S) existen también como Sacred Seal.

Escritas a mano en `data/skills/` (las demás, en `data/effects/`): las **28 Captain
Skills** (`summoner-duels.md` §4), los **15 anillos** y las de veinte héroes
modernos. Un * = también con sus refinados de efecto:

- **Armas** (19): Alvíg, Arcane Parasol, Bitter Winter, Blade of Renais*, Blue
  Lion Fang, Brash Axe, Deep Hauteclere, Divine Whimsy, Ethereal Gungnir,
  Gladiator's Bow, Hirsute Lance*, Lineage Lantern, Quieting Branch, Reforged
  Seer, Royal Exalt Bow, Sacred Ambition, Silver Spoon, Skybound Bow y
  World-Tree Tail*.
- **Asistencias** (7): Conquering Fate, Harsh Command+, Rally Speed,
  Reposition, Swap, Swap Gait y Yours to Climb. En combate solo cuenta su
  clase, para las skills que la piden.
- **Specials** (14): All for One, Armored Flames, Armored Flare, Comet,
  Crusader's Heir, Dragon Gaze, Haze Slice, Ice Wall, Light Eternal, New Moon,
  Storm's Eye, True Emblem, Waning Shot y Wind Edge.
- **A** (21): A/D Rival Break, Atk/Def Clash 3 (S), Atk/Res Aria, Atk/Spd
  Airspace, Atk/Spd Clash 4, Atk/Spd Prime 3 (S), Atk/Spd Verse, Crystalline
  Water, D A/S/D Bond, Diluvial Boost, Jam Session, Lady Knight, Perfect
  Atk/Spd, Piercing Glare 4, Rhythm Session, Rise Above 4, Sly Sturdy Blow, Sly
  Swift Sparrow (S), Spd/Def Finish 1 (S), The Human Heart y Vengeful Desire.
- **B** (20): A/R Detect Aerial, Aerobatics 3 (S), Assault Fighter, Atk/Def
  Favor, Atk/Spd Favor, Azure Impetus, Binding Barrier, Black Eagle Reign,
  Brash Assault 4, Counter Savvy, Def/Res Shackle, Demonic Shackle, No Risk...,
  Patience, Potent Assault, Resonance 3 (S), S/R Detect Aerial, Shield Fighter,
  Spd/Res Union y Speedtaker 3 (S).
- **C** (19): A/D Briar P Save, A/R Briar N Save, A/S Outcry Dull, Close Guard 3
  (S), Covetous One, Dark Beast Agility, Distant Guard 3 (S), Dual Support 4,
  Firm Canto Curb, Incite Atk/Spd, Instruct 4, Mending Heart, Null Uplift A/S,
  Shadow Rush X, Shadow Shift X, Shadow Shove 3 (S), Silence Ward L, Strat
  Assault 4 y Truly Instigated.
- **Sellos** (3): Squad Ace DB 3, DC 3 y DH 3. **X** (2): Favor Echo y Soaring
  Echo.

**30 populares** del modo:

- **Specials** (7): Archrival, Dragon's Roar, Gust, Logic, Nimble Beast, Shatter
  Slash y Sturdy Beast.
- **A** (7): Atk/Spd Aria, Atk/Spd Excel, Blue Skies 4, Blue-Sky Gust, Certain
  Blow, D Bonus Doubler y Swift Specter.
- **B** (8): A/S Taker Burst, Atk/Res Havoc, Full Disarm, Impetus Guard, Pair Up
  4, Slick Fighter 4, Spd/Res Shackle y Speedtaker 4.
- **C** (8): A/D Briar F Save, A/D Far Save 3, A/S Incite Hone, Dream Deliverer
  (exclusiva), Odd Spd Wave 4, Pulse Up: Ploy (solo de mapa), Shadow Shift 4 y
  Thunder Specter.

Y las primeras, que sirven para probar cada mecánica:

- **Armas** (15): Brave Sword+, Brave Lance+, Brave Axe+, Brave Bow+,
  Killing Edge+, Silver Sword+, Silver Lance+, Silver Axe+, Armorslayer+,
  Ruby Sword+, Wo Dao+, Firesweep Bow+, Missiletainn (tomo; su efecto del
  turno 1 es de mapa), Urvan y Wyvern Ono. Solo las versiones
  sin refinar.
- **A** (29): Atk/Spd Scowl 4, Remote Sparrow, Bonus Doubler 3 (S), Death Blow 3 (S), Sturdy Blow 2 (S), Swift Sparrow 2 (S),
  Darting Blow 3 (S), Armored Blow 3 (S), Warding Blow 3 (S),
  Fierce Stance 3 (S), Steady Stance 3 (S), Warding Stance 3 (S),
  Mirror Stance 2 (S), Close Def 3 (S), Distant Def 3 (S),
  Brazen Atk/Spd 3 (S), Fire Boost 3 (S), Water Boost 3 (S),
  Distant Counter, Close Counter, Fury 3 (S), Triangle Adept 3,
  Heavy Blade 3 (S), Flashing Blade 3 (S), Life and Death 3 (S),
  Fortress Def 3 (S), Attack +3 (S), Speed +3 (S), HP +5 (S).
- **B** (38): Potent 4, Potent Finish, Atk/Def Tempo 3, Spd/Res Tempo 4,
  Mag. Null Follow, Flow Guard 4, Counter Fighter, Special Fighter 4,
  Assassin's Strike, Conjuring Breath, Special Spiral 4, Wild at Heart, Close Call 4, Dragon Wall 3, Dragon's Wrath 4,
  Shield Pulse 3, Lull Atk/Spd 3, Null Follow-Up 3 (S), Vantage 3, Desperation 3 (S), Quick Riposte 3 (S),
  Wary Fighter 3, Poison Strike 3 (S), Guard 3 (S), Bold Fighter 3 (S),
  Vengeful Fighter 3, Special Fighter 3 (S), Swordbreaker 3, Lancebreaker 3,
  Axebreaker 3, Bowbreaker 3, Daggerbreaker 3, R/B/G Tomebreaker 3,
  Windsweep 3, Watersweep 3, Cancel Affinity 3.
- **Solo sello** (4): Hardy Bearing 3, Deflect Magic 3, Deflect Melee 3 y Deflect Missile 3
  (`data/skills/seals.json`).
- **C** (2): Twofold Pulse y Fatal Smoke 4. Las C más usadas (Spur, Drive,
  Hone, Threaten, Smoke…) dependen de aliados o del mapa: están en `data/effects/`.
- **Specials** (38): Lunar Flash II, Ruptured Sky, Armored Beacon, Moonbow, Luna, Aether, Glimmer, Night Sky, Astra, Bonfire,
  Ignis, Iceberg, Glacies, Draconic Aura, Dragon Fang, Reprisal, Vengeance,
  Noontime, Sol, Buckler, Pavise, Escutcheon, Holy Vestments, Aegis,
  Sacred Cowl, Miracle, y Rising / Blazing / Growing Flame, Light, Thunder y
  Wind.

Notas sobre algunas:
- **Lecturas del texto** (`TODO(verificar)` con partidas):
  Silver Spoon cuenta siempre al rival del combate entre los rivales cercanos;
  en Atk/Spd Favor y Atk/Def Favor la propia unidad entra siempre en "el mayor
  entre los que tienen Empathy"; "una vez por turno" (All for One en los
  aliados) usa "Primer combate del turno".
- **Armored Flames** da HP +7: la tabla de la wiki lo deja en blanco, pero lo
  dice su página y lo confirma la ficha real de Edelgard.
- **Bowbreaker 3 / Daggerbreaker 3**: según su descripción en la wiki, solo
  contra arcos y dagas **incoloros**.
- **Close Def / Distant Def**: se basan en el tipo de arma del rival (espada,
  lanza, hacha, aliento o bestia / arco, daga, tomo o bastón).
- **Windsweep / Watersweep**: comparan la Spd en combate (con todos los bonus).
- **Fire Boost / Water Boost**: comparan los HP actuales al empezar el combate
  (después del Special de área), según la nota de su página.
- **Lull Atk/Spd 3**, **Null Follow-Up 3** y **Bonus Doubler 3**: sirven para probar neutralizar y los valores calculados
  (`estados.md` §4 y §5).
- **Urvan, Wyvern Ono, Remote Sparrow, Close Call 4, Dragon Wall 3,
  Dragon's Wrath 4, Shield Pulse 3 y los tres Deflect**:
  prueban el daño extra y las reducciones. Partes que quedan para el mapa:
  el retroceso de Close Call 4 al iniciar y la carga del turno 1 de Shield
  Pulse 3. Spurn 4 no se cargó: tiene partes que dependen de que se active
  el Special.
- **Potent 4, Potent Finish, Atk/Def Tempo 3, Spd/Res Tempo 4, Mag. Null
  Follow, Flow Guard 4, Counter Fighter, Special Fighter 4, Assassin's
  Strike, Conjuring Breath, Special Spiral 4, Wild at Heart, Atk/Spd Scowl
  4, Twofold Pulse, Fatal Smoke 4, Hardy Bearing 3, Lunar Flash II,
  Ruptured Sky y Armored Beacon**: prueban los dobles
  modernos, el Special moderno y la curación. Partes que quedan para el
  mapa: el movimiento de Flow Guard 4 y Wild at Heart, la carga del turno de
  Twofold Pulse y la parte de Fatal Smoke 4 sobre los rivales cercanos.

## Pendiente

- `TODO(verificar)`: si una misma skill en A y en sello cuenta dos veces para
  el balance de "doble garantizado / impedido" (hoy cuenta dos).
- **Leído así por falta de una fuente mejor** (`TODO(verificar)` con un caso
  real; el detalle, en un comentario junto a cada pieza del motor o en
  `combate.md` §3 y §5):
  - "Un bonus de una skill como Rally o Hone" (textos antiguos) = solo bonus de
    stats; 【Bonus】 = cualquier efecto Bonus.
  - "+N de daño cuando se activa el Special" cuenta también con Specials de área,
    salvo que el texto lo excluya o diga "en combate".
  - "Al empezar el combate, si su Def ≥ …" compara los stats de antes del combate;
    si el texto no lo dice, los del combate.
  - "Daño que ha recibido" = los HP que le faltan.
- **Ninguna skill tiene ya `mapPart` ni `pending`** (lo vigila `tests/data/effects.test.ts`). Reglas en `mapa.md` §7 a §11 y pruebas en `tests/engine/skills-terminadas.test.ts` y
  `skills-terminadas-2.test.ts`. Cómo se leyeron las 10 más difíciles, siempre con el texto de la wiki y sin casos del juego:

  | Skill | Héroe | Qué hace ahora |
  |---|---|---|
  | Entombment | Veronica: Closing Miracle | la Cadenza de un aliado también sale si las skills de los aliados del rival están anuladas por una skill, no solo por el estado Feud. No vale lo que solo anula las de un color; Red Feud contra un rival rojo las anula todas y sí vale (`TODO(verificar)`) |
  | Mighty Roar | Eikþyrnir: Resolved to Train | no da Res ni Magic Twin Save si lleva otra skill de Savior que no sea P Save. Los estados que dan Savior no cuentan: el texto habla de lo equipado |
  | Firm Canto Curb | Dagr, Lucia y Medeus (se hereda) | a la unidad y a sus aliados a 3 casillas no les llega el estado que acaba la acción después del inicio de turno |
  | Requiem Prayer | Marianne: Cursed Blessing | con el Canto de otra skill puede usar Sing/Dance, active o no su Special; con el suyo, no. Si otra skill ya le da algo así, vale la otra. `TODO(verificar)`: con los dos Canto a la vez, aquí también puede |
  | Light Is Time | Kvasir | sin un único aliado con más HP de los que ya actuaron a 2 casillas (nadie, o empate), Time's Gate para ella. Las dos opciones comparten una vez por turno |
  | Hippity-Hop Axe | Framme | 1 de daño a quien la lleva cuando el rival de su aliado llegó a dar un golpe, aunque ese aliado caiga (`TODO(verificar)` esto último) |
  | Constant Dagger | Leila | después del combate que inicia, se cambia de sitio con su pareja de apoyo si está a 2 casillas (`combate.md` §9) |
  | Tome of Favors | Oliver | se teletransporta junto a una bestia que *pueda llevar* Sing o Dance, aunque no la tenga puesta: Leanne, Rafiel y Reyson (`dancer` en `data/units.json`) |
  | Flower of Ease | Mirabilis: Daydream | su penalización llega a todos los combates de los rivales con algún Penalty en sus 3 columnas |
  | Múspell Fireposy | Tharja: Obsessive Bride | su penalización también llega a los combates de sus aliados, contando a los aliados de quien la lleva |
- **105 skills tienen algo en `otherModes`**: Experience y Valor (66), las de Aether Raids A/R-D y A/R-O (29), Disarm
  Trap 1 a 3, Live for Bounty, Live for Honor, la parte de trampas de Full Disarm y 4 armas que solo llevan los enemigos. En Summoner Duels no hacen nada, y la
  pantalla lo dice.
- **De dónde salen**: del texto de la wiki. Con el juego solo está comprobada una parte.
- **Leído así por falta de una fuente mejor** en los efectos de mapa (`TODO(verificar)`):
  - Pure Dragon Wall y True Dragon Wall: si cuentan los aliados dragón o bestia que ya cayeron.
  - Torrential Roar: sin un aliado objetivo cerca, el hielo se pone solo alrededor de la unidad.
  - Las que bajan "el stat más alto": si dos empatan en el último puesto, bajan los dos.
  - Tactics: primero la distancia y después "el que más tiene".
- **Skills exclusivas**: el motor no mira quién las lleva, a propósito: así se puede probar cualquier combinación. La página avisa de que en el juego
  ese héroe no puede llevarla. Los dueños salen de la tabla `UnitSkills` de la wiki (campo `owners` del catálogo): 1.577 exclusivas, 79 de ellas
  con más de un dueño. 15 no son de ninguna unidad jugable, sino de enemigos o de Kiran (los 7 Breidablik, Glitnir, Élivágar, Valaskjálf…).
