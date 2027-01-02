# Estados, situación del combate, valores calculados y neutralizar

Reglas reescritas con nuestras palabras. Fuente:
Fire Emblem Heroes Wiki (CC BY-NC-SA), consultada el 2026-12-19:

- https://feheroes.fandom.com/wiki/Status_effects (y la tabla Cargo
  `StatusEffects`: nombre, tipo Positive/Negative y descripción de cada estado)
- https://feheroes.fandom.com/wiki/Template:Bonus_effect_order_list y
  https://feheroes.fandom.com/wiki/Template:Penalty_effect_order_list
- https://feheroes.fandom.com/wiki/Bonuses, https://feheroes.fandom.com/wiki/Penalties
- https://feheroes.fandom.com/wiki/Skill_interaction (apartados *Bonuses and
  penalties* y *Combat*)
- https://feheroes.fandom.com/wiki/Temporary_buffs,
  https://feheroes.fandom.com/wiki/Temporary_debuffs
- La página de cada estado citado abajo (Panic, Null Panic, Null Follow-Up,
  Guard, Exposure, Atk Shackle, Atk Liberate, Empathy…)

Lo que no está confirmado se marca `TODO(verificar)`. Los resultados reales
del juego mandan sobre esta documentación.

## 1. Estados (`data/statuses.json`)

- Un **estado** (status effect) es un efecto que queda sobre una unidad un
  tiempo. Hay dos clases:
  - **Bonus** (positivos): duran hasta el inicio de la siguiente fase de su
    equipo. En el formato: `kind: "bonus"`.
  - **Penalty** (negativos): duran hasta la siguiente acción de la unidad. En
    el formato: `kind: "penalty"`.
- Los **bonus y penalizaciones de stats** (Rally, Hone, Threaten…) también son
  estados en la wiki ("Bonuses"/"Penalties"), pero se dan aparte, como hasta
  ahora (`BattleUnit.bonuses` y `penalties`: el mayor de cada stat). Por eso
  `statuses.json` tiene 122 estados y no los 124 de la tabla.
- Cada estado lleva:
  - `combat`: si cambia un combate 1 contra 1. `none` = no (solo actúa en el
    mapa, o solo sirve para activar otras skills, como Bonded o Coax);
    `implemented` = sí, y sus `effects` lo describen entero; `pending` = sí,
    pero el motor todavía no lo sabe aplicar (`pending` dice qué falta).
  - `effects`: bloques con el mismo formato que las skills (`skills.md`).
    "Unidad" es quien tiene el estado.
  - `description`: descripción propia; también están en `glosario.md`.
- **Divine Veins** (`kind: "vein"`): 9 más (Ice e Icicle, solo de mapa), que no son efectos
  Bonus ni Penalty (no cuentan para Empathy, Shackle…). Se ponen a la unidad que
  **está en la casilla**: las que perjudican (Flame, Green, Haze, Hell, Vert,
  Water), si la casilla es del rival; Stone, si es de su equipo. Fuente: página
  "Divine Vein". Comprobada en el juego: Vert.
- En el motor, los estados se pasan en `BattleUnit.statuses`, ya buscados en
  los datos (como las skills). Sus bloques se evalúan **después de las
  skills** de la unidad. `TODO(verificar)`: el orden de los estados frente a
  las skills; solo importa si una condición de stats depende de él.
- Los estados **no se acumulan** consigo mismos: o se tienen o no.
- Un estado que actúa sobre "los rivales a N casillas de la unidad" (Anathema,
  N = 3) alcanza al rival del combate si está a N casillas o menos **de verdad**: con Cadenza o un Style
  puede estar más lejos (visto en el juego). Lo que hace en los combates de sus aliados lo calcula el mapa.

### Estados implementados

Los **95** que cambian un combate (los otros 27 solo actúan en el mapa). No
queda ninguno `pending`. Cinco parecen solo de mapa, pero también dan algo en combate:
Time Dilation (+5 a todo y 10 de daño), Dosage (+5 a todo y curación), Drain
Cancel (+4 a todo), Inevitable Death (−5 a todo y 10 de daño del rival) y Essence
Drain (cura 10 HP si derrota al rival). Por tipos:

- Sin cálculo: Counterattacks disrupted, Guard, Triangle Adept (afinidad
  +20 %, como Triangle Adept 3), Anathema, Cancel Affinity (como Cancel
  Affinity 3, pero sin anular la afinidad propia: `combate.md` §5), Dark Emblem, Desperation, Foe Cannot
  Follow-Up, Guaranteed Follow-Ups, Guaranteed follow-ups during combat,
  Paranoia, Resonance: Blades, Special Cooldown Charge +1, Time's Grip y
  Vantage.
- Con valores calculados (§4): Atk/Spd/Def/Res Shackle, Atk/Spd/Def/Res
  Liberate, Discord y Bonus Doubler.
- De neutralizar (§5): Panic, Null Panic, Neutralize Bonuses, Neutralize
  Penalties y Null Follow-Up.

- De daño extra y reducciones (`combate.md` §3):
  - Exposure (+10 de daño en los golpes del rival y en sus Specials de área, antes de las reducciones;
    confirmado con un combate real, `combate.md` §8).
  - Dodge (diferencia de Spd × 4, máx. 40 %, también en el área).
  - Reduces damage when initiating (40 % del primer ataque del rival si
    la unidad inicia).
  - Reduce AoE damage taken (80 % del área).
  - Halves non-Special damage reduction (rebaja a la mitad las reducciones
    del rival).
  - Treachery y Dominance (daño extra = total de bonus propios /
    penalizaciones del rival, también en el área).
  - Share Spoils y Share Spoils+ (−5 a todo y se anulan sus reducciones %;
    lo de volver a actuar es del mapa: Share Spoils, por cada rival derrotado que lo tenga; Share
    Spoils+, una vez por turno en el equipo).
  - Change of Fate (+5 a todo y daño extra = 3 × efectos Bonus y Penalty,
    máx. 15; Canto es del mapa).
  - Hexblade (menor entre Def y Res, también en el área).
  - Reflex (−7 al primer ataque del rival y se devuelve en el siguiente
    ataque).
  - Collapsed Star (primer ataque del rival a 1 como máximo), Deep Star y
    Fallen Star (80 % del primer ataque del rival). Los tres dependen del
    "primer combate del turno" (§2).

- De dobles, Special y curación (`combate.md` §7–§9):
  - Potent Follow (golpe extra 40 % / 80 %, como Potent 4), Frozen y
    "Spd difference necessary for foe follow-up attack +10" (diferencia de
    Spd para el doble).
  - Preempt Pulse (contador −1 antes de su primer ataque), Pulse Follow
    (−2 antes de su primer doble), Creation Pulse, Rally Spectrum y Hush
    Spectrum (cambios fijos del contador con condición).
  - Future Witness, Radiant Hero y Prof's Guidance Skill (stats, daño
    extra y reducciones; el último, contador −1 después del combate).
  - Resonance: Shields (Def/Res +4 y, en el primer combate del turno, el
    rival no dobla).
  - Deep Wounds (sin curación en combate ni después), Imbue (cura 40 % de
    los HP máximos al empezar y reduce a la mitad el efecto de Deep
    Wounds), Divine Nectar (cura 20 al empezar, anula Deep Wounds y −10 en
    el primer combate) y En Garde (sin daño de fuera del combate, salvo el de área).
  - "Neutralizes non-Special 'unit survives with 1 HP' effects" (lo deja
    Fatal Smoke 4).

- Los 28 últimos:
  - Anulan otros estados o skills: Feud (las skills de sus aliados), Ploy
    (Bonus Doubler y los demás de su texto) y Schism.
  - Un aliado con Schism no cuenta para Triangle Attack ni Dual Strike. Con To Conquer Fate en el equipo, Dual Strike vale también a 2 casillas.
  - Según aliados con el mismo estado: Triangle Attack, Dual Strike, Union,
    Laws of Sacae y Divinely Inspiring.
  - Según bonus y penalizaciones, propios o cercanos: Draconic Hex, Foe
    Penalty Doubler, Grand Strategy, Fringe Bonus, Sabotage y Relax (solo
    mira a los aliados).
  - Según las casillas: Incited y Truly Incited.
  - Empathy (tipos de efectos Bonus y Penalty en los dos equipos, sin repetir
    y sin contar los de stats).
  - Physical / Magic Twin Save, Fell Spirit y Prof's Guidance (la reducción
    "una vez" del Special puede actuar dos), Assign Decoy Twin, Goddess of
    Fate (el tope de 1, una vez por turno en todo el equipo) y Fire Emblem.
  - Efectividad: Effective against dragons y los tres Neutralize Effective
    Against….

- **Guard** y **Special Cooldown Charge +1**: "por golpe" = en los golpes que
  da y en los que recibe (`all-attacks`), igual que Guard 3 y Special
  Fighter 3 (`skills.md`).
- **Paranoia**: la condición es "HP ≤ 99 % al empezar el combate". Si inicia el
  rival, da Vantage cuando los dos tienen el mismo alcance o el rival tiene 3
  efectos Penalty o más (sin contar los de stats), salvo que combata por Savior.
- **Time's Grip** y **Discord** quitan stats a quien **tiene** el estado
  (efecto `unit-stat-penalty`), no al rival.

### Lo que un estado hace en combates de otros

- **Anathema** alcanza a los rivales a 3 casillas o menos de quien lo tiene, también cuando
  pelean contra sus aliados: su bloque lleva `aura`.
- **Time's Grip** calla las skills de quien lo sufre en los combates de sus aliados
  (`silencesAuras`). No calla su Savior.
- **Essence Drain** cura también a los aliados con el mismo estado. Robar los Bonus es
  del mapa (§6).
- **Assign Decoy, Twin Save, Undefended y Null Undefended** dan o impiden Savior con el
  campo `savior` (`combate.md` §11).
- `TODO(verificar)`: que Feud anule también lo que llega por un estado del aliado, y no
  solo por sus skills.

## 2. Situación del combate

Lo que las skills preguntan sobre el tablero va en cada lado
(`BattleUnit.situation`). **En el mapa lo calcula `prepareBattle`** (`mapa.md` §6);
en la calculadora y en los casos de `tests/golden/` se da a mano:

| Campo | Qué es |
|---|---|
| `allies` | aliados cercanos: `{ distance, moveType?, weaponType? }` |
| `foes` | otros rivales cercanos, **sin** contar al rival del combate |
| `isCaptain` | si la unidad es el capitán de su equipo (Summoner Duels) |
| `firstCombatThisTurn` | es su primer combate del turno: el primero que inicia (si ataca) o el primero en que la atacan (si defiende) |
| `flags` | otras cosas del mapa: `transformed`, `savior`, `second-combat`, `terrain-nearby`, `own-divine-vein`, `acted`, `style`, `cadenza`, `fought` (ya combatió este turno), `team-fought`, `fought-before` (combatió en un turno anterior), `area-hit` (le alcanzó un Special de área en este turno), `foe-in-line` (rival en su fila o columna), `ally-pair-nearby`, `ally-pair` y `s-plus-pair` (parejas de apoyo entre aliados), `partner-in-team`, `team-lost` y `team-lost-twice` (cayó alguien, o dos o más, de su equipo este turno), `team-lost-before` (en un turno anterior), `team-fought-twice` (su equipo ya hizo dos combates este turno) y `map-effect-used` (gastó su efecto de "una vez por mapa"), `out-of-area` (entró por Savior y no estaba en la zona del Special de área), `foe-in-3-lines` (rival en sus 3 filas o 3 columnas) y, solo fuera del combate, `other-savior` (lleva una skill de Savior que no es P Save), `used-assist`, `got-assist`, `used-special`, `just-fought`, `special-hit-many` y `canto` (`types.ts` explica cada una) |

Cada unidad cercana acepta además, solo si alguna skill lo
mira:

| Campo | Qué es |
|---|---|
| `rowsColumns` | las menos filas o columnas (impar) centradas en la unidad en las que está: 1 = la misma, 3, 5… Sin el dato se deduce de la distancia si no hay duda |
| `statuses`, `bonuses`, `penalties`, `hpPercent`, `acted` | sus estados, bonus, penalizaciones, % de HP y si ya actuó |
| `skills` | (aliados) skills suyas que alcanzan a otros: `skills.md` §Auras |
| `foeDistance`, `foeRowsColumns` | (aliados) su distancia al rival del combate, para las que afectan a rivales |
| `stats`, `greatTalent` | (aliados) para las que comparan sus stats (Detect) y para Instruct |
| `position` | casillas de separación `[vertical, horizontal]`, para las zonas de "R filas y C columnas"; sin el dato, solo cuenta si por la distancia está dentro seguro |
| `partner`, `target`, `engaged`, `titles` | (aliados) es su pareja de apoyo, es el aliado que elige la skill, lleva un anillo, juegos de origen |
| `mythic` | es un héroe Mythic (Wings of Light) |
| `allySupport`, `bouquet` | (la pareja de apoyo) rango de Ally Support y los dos stats del ramo o del héroe Entwined: `combate.md` §10 |
| `hp`, `marked` | (aliados) sus HP actuales, para las skills que usan ese número (Ymir, Everliving; Hippity-Hop Axe), y si cumple lo que pide la skill cuando no se puede saber por lo demás (Tome of Favors: puede llevar Sing o Dance) |

Y tres datos más del combate: `spacesMoved` (regla de `runBattle`: casillas
entre donde empezó y donde acabó quien inicia), `distance` (casillas entre los
dos si no es el alcance del arma: Style de alcance o Cadenza, `combate.md` §7) y
`greatTalent` de cada unidad.

Comprobado en el juego: las casillas movidas se cuentan hasta la
casilla **desde la que ataca**, y el combate de Cadenza conserva las de esa
acción.

- `distance` es la distancia en casillas (1 = adyacente). "A N casillas o
  menos" incluye todas las distancias de 1 a N.
- `moveType` y `weaponType` solo hacen falta si alguna skill filtra por
  ellos ("aliados de caballería a 2 casillas"). Si una skill filtra y el
  dato no está, esa unidad **no cuenta** (mejor contar de menos que
  inventar).
- El **turno** es una regla del combate: `runBattle(..., { turn })`, por
  defecto 1.
- En la calculadora: el turno va arriba, junto a "Reglas de Summoner Duels";
  cada lado tiene "Situación y estados" (capitán, primer combate del turno,
  estados y unidades cercanas). En los casos de prueba: `turn` en el caso, `statuses` (ids) y
  `situation` en cada lado (`tests/golden/README.md`).

### Primer combate del turno (Collapsed, Deep y Fallen Star)

Según sus páginas en la wiki:
- Collapsed Star y Deep Star actúan en el primer combate del turno en que
  **un rival inicia** contra la unidad.
- Fallen Star actúa en el primer combate del turno de la unidad.

Sin mapa, la calculadora no sabe qué combates hubo antes: se marca a mano
con "Primer combate del turno" (`firstCombatThisTurn`). Collapsed y Deep
Star piden además que inicie el rival.

`TODO(verificar)`: el texto de Fallen Star distingue la fase del jugador y la
del enemigo. En Summoner Duels los dos bandos son jugadores, así que no está
claro qué combate cuenta como "el primero". Por ahora cuenta cualquiera.
En el mapa se calcula solo.

## 3. Condiciones nuevas

Se suman a las de `skills.md`. `who` es `unit` (por defecto) o `foe`.

| `type` | Campos | Se cumple si… |
|---|---|---|
| `allies-within` / `foes-within` | `who?`, `distance`, `op`, `count`, `moveTypes?`, `families?` | el número de aliados (rivales) a `distance` casillas o menos `op` `count` |
| `turn` | `op`, `value` | el turno actual `op` value |
| `is-captain` | `who?` | la unidad (o el rival) es capitán |
| `first-combat` | `who?` | es su primer combate del turno (`situation.firstCombatThisTurn`) |
| `has-status` | `who?` y `status` o `kind` | tiene ese estado, o algún efecto Bonus / Penalty |
| `compare` | `left`, `op`, `right` | compara dos valores calculados (§4) |
| `flag` | `flag`, `who?` | está marcada esa cosa del mapa (§2); con `who: "owner"`, en quien lleva el aura |
| `weapon-triangle` | `is`, `who?` | tiene ventaja (o desventaja) de color |
| `special-ready` | `who?` | su Special está listo al empezar, o ya se activó antes (área) |
| `has-assist` | `kinds` | quien lleva la skill tiene una asistencia de esa clase |
| `engaged` | `who?` | lleva un anillo de Engage |
| `turn-parity` | `is`: `odd` / `even` | turno impar o par (Odd Spd Wave 4) |
| `combat-distance` | `op`, `value` | casillas de verdad entre las dos unidades: el alcance de quien inicia, salvo con un Style o en Cadenza |
| `carries-savior` | `who?` | lleva una skill, o un estado, que le deja proteger con Savior, se active o no en ese combate (Loving Nurturer) |

`allies-within` y `foes-within` aceptan los filtros `rowsColumns`, `status`,
`hpAtMost` y `acted`; sin `distance` cuentan todo el mapa. Aceptan
también (y los mismos en los conteos de §4):

| Filtro | Cuenta solo a… |
|---|---|
| `area: [filas, columnas]` | los que están dentro de esas filas **y** esas columnas centradas en la unidad |
| `hpAtLeast` | los que tienen ese % de HP o más |
| `hasBonus` / `hasPenalty` | los que tienen algún efecto Bonus / Penalty (también de stats) |
| `bonusTotalAtLeast` | los que tienen bonus que suman eso o más |
| `partner` | su pareja de apoyo (Ally Support) |
| `target` | el "aliado objetivo" de la skill: su pareja si está en el equipo; si no, el que se marque |
| `engaged` | los que llevan un anillo |
| `mythic` | los héroes Mythic que siguen en el tablero. `TODO(verificar)`: si para "3 Mythic o menos en el equipo" cuentan los que ya cayeron |
| `statIs` | los que tienen ese stat por encima (o debajo) de un valor, o del mismo stat de la unidad (`plus`: "Atk ≥ el suyo − 4") |
| `marked` | los que se marcan a mano como que cumplen lo que pide la skill (§2) |
| `notOwner` | (en un aura) todos menos quien la lleva (Dour Baton) |

- `has-status` con `kind`: cuenta un estado de esa clase **o** un bonus
  (penalización) de stats mayor que 0, porque en el juego los bonus de stats
  también son efectos Bonus. `TODO(verificar)`: si un bonus invertido por
  Panic o neutralizado sigue contando.
- `foes-within` cuenta solo `situation.foes`: el rival del combate se pide
  aparte. `TODO(verificar)` caso por caso: las skills que dicen "rivales a N
  casillas" a veces incluyen al rival del combate; cada skill lo declarará
  al pasarla a datos.

## 4. Valores calculados (`Amount`)

Donde antes había un número fijo (bonus de `stat-boost`, penalización de
`foe-stat-penalty` y `unit-stat-penalty`), ahora puede ir un valor
calculado:

```json
{ "base": 4, "terms": [ { "count": "penalty-effects", "who": "unit" } ], "max": 8 }
```

Valor = `base` + suma de los términos, acotado a [`min`, `max`]. Términos:

| Término | Valor |
|---|---|
| `{ stat, who, moment, percent? }` | un stat de la unidad o del rival |
| `{ diff, foeStat?, moment, percent? }` | stat de la unidad − stat del rival (el mismo, o `foeStat`) |
| `{ count: "bonus-effects" \| "penalty-effects", who, percent? }` | nº de estados de esa clase (sin los bonus/penalizaciones de stats) |
| `{ count: "allies" \| "foes", who?, within, moveTypes?, families?, percent? }` | unidades cercanas (§2) |
| `{ bonus: stat \| "total", who, percent? }` | bonus de stats (o la suma de todos) |
| `{ penalty: stat \| "total", who, percent? }` | penalización de stats (o la suma) |
| `{ maxOf: [términos], percent? }` | el mayor de varios términos ("el mayor entre la Spd y la Res del rival") |
| `{ specialCooldown: "max", who, percent? }` | cooldown máximo del Special (0 sin Special; Twofold Pulse, Radiant Hero) |
| `{ bonus / penalty, among, alliesOnly? }` | el mayor valor entre la unidad (o el rival) y sus aliados que cumplan los filtros; acepta una lista de stats, que se suman |
| `{ topAllyBonuses: N }` | suma de bonus de los N aliados con más (Binding Barrier) |
| `{ allyGreatTalent: stat }` | el mayor Great Talent de ese stat entre los aliados (Instruct 4) |
| `{ count: "effect-types" }` | tipos distintos de efectos Bonus y Penalty en los dos equipos (Empathy) |
| `{ turn: true }`, `{ spacesMoved: true }`, `{ maxHp: true, who }` | turno, casillas recorridas y HP máximos |
| `{ combatDistance: true }` | casillas entre las dos unidades (Pair Up 4: "X × 2, X = distancia al rival") |
| `{ of: valor, dividedBy? }` | otro valor calculado, con su mínimo y máximo |
| `{ hp: "start", who }` | HP al empezar el combate ("daño que ha recibido" = HP máximos − esto) |
| `{ hpPercent: "start", who, percent? }` | % de HP al empezar, sin redondear antes de aplicar `percent` (Chivalry: 50 % de 75 % = 37) |
| `{ hp: "start", who: "owner" }` | (en un aura) los HP actuales de quien la lleva (Hippity-Hop Axe); también `hpPercent` |
| `{ allyHp: N, percent? }` | HP actuales del aliado que ocupa el puesto N empezando por el que menos tiene (Ymir, Everliving: el segundo) |
| `{ allyStat: stat, among, nearest?, lessOwn?, percent? }` | el stat más alto entre esos aliados, al empezar el combate; `nearest`, solo los más cercanos; `lessOwn`, menos el de la unidad (puede ser negativo) |
| `{ specialCount: "start", who }` | contador del Special al empezar el combate (0 sin Special) |
| `{ greatTalent: stat, who? }` | Great Talent de ese stat de la unidad o del rival |
| `{ dragonflowers: true }` | Dragonflowers usadas |
| `{ count: "titles", … }` | juegos de origen distintos entre los aliados que cumplan los filtros |

`among` también vale en `bonus-effects` / `penalty-effects`, donde **suma**
los de la unidad y los de esos aliados (Obsidian Tactics), y en
`topAllyBonuses`, donde elige entre ellos.

`percent` puede ser también un valor calculado. `moment: "battle"` son los
stats de la ficha (sin bonus del mapa ni Great Talent), y `who: "owner"`,
los de quien lleva el aura.

- **Redondeo**: cada término con `percent` se redondea por separado hacia
  abajo (`Math.trunc`). Fuente: Template:BonusStatDamage ("1 de diferencia
  × 70 % redondea a 0"). `TODO(verificar)`: el redondeo de un término
  negativo; los datos acotan con `min: 0` cuando la skill lo dice.
- **`moment`**: `start` = stats de **antes del combate** (ficha + bonus −
  penalizaciones, con Panic ya aplicado; los "outside stats" de la wiki);
  `current` = el valor del momento de la evaluación (`combate.md` §2).
  Las skills "X = 20 % de Spd al empezar el combate" usan `start`.
- **Valor negativo**: un bonus calculado que da menos de 0 no resta (se
  queda en 0), salvo que la skill lo diga.
- **Bonus y penalizaciones neutralizados no existen** para estos términos
  (§5; visto en el juego con D Bonus Doubler y Fringe Bonus, que sí ven los de sus aliados: `trailers.json`, "alfador-machyua"): con Lull Atk/Spd, el Bonus Doubler del rival no ve sus bonus de Atk
  y Spd (ejemplo de la wiki con Dull Close).
- Ejemplos con datos: Shackle (= 4 + nº de efectos Penalty, máx. 8),
  Liberate (= 4 + nº de efectos Bonus, máx. 8), Discord (= 2 + aliados a 2
  casillas, máx. 5) y Bonus Doubler (+ cada bonus).

## 5. Neutralizar

Efectos (en `then`, como cualquier otro):

| `type` | Campos | Efecto |
|---|---|---|
| `neutralize-bonuses` | `stats?`, `of?` | quita en combate los bonus de stats del **rival** (todos o los dados); con `of: "unit"`, los suyos (Divine Vein Haze) |
| `neutralize-penalties` | `stats?` | quita en combate las penalizaciones de stats de la **unidad** |
| `reverse-bonuses` | — | Panic: los bonus de la unidad cuentan en negativo |
| `neutralize-status` | `status: "panic"` | anula Panic en la unidad |
| `neutralize` | `what`, `of` | anula los efectos que garantizan (`guarantee-follow-up`) o impiden (`prevent-follow-up`) el doble de la unidad (`of: "unit"`) o del rival (`of: "foe"`) |

Reglas (página "Skill interaction", apartado *Bonuses and penalties*, y las
páginas de cada estado):

- **Neutralizar bonus** = una penalización de combate igual al bonus.
  **Neutralizar penalizaciones** = un bonus de combate igual a la
  penalización. Solo tocan los bonus/penalizaciones de stats de fuera del
  combate: los bonus de combate (Death Blow, el +7 de rango 1 de Summoner
  Duels) y las penalizaciones de combate no se tocan.
- **Panic**: los bonus de stats cuentan en negativo (stat = visible − bonus
  − penalización). Se aplica **fuera** del combate (ficha y "stats de antes
  del combate"), así que Shackle, Liberate y demás ya lo ven.
  - Con Panic, **neutralizar bonus no hace nada**: actúa sobre bonus "sin
    invertir", y ya no los hay.
  - **Null Panic** (o un efecto `neutralize-status`) anula el efecto de
    Panic, pero el estado Panic **sigue contando** como efecto Penalty
    (para Shackle, por ejemplo).
  - Los bonus invertidos **cuentan como penalización**: con Atk +6, Atk −7 y
    Panic, la penalización de Atk es 13. Así la usan Sabotage y parecidos
    (plantilla "TemporaryDebufffromPenalty": la penalización total de cada
    stat), también la de los aliados; y dejan de contar como bonus para quien
    mira los bonus del rival. Confirmado en el juego.
  - **Neutralizar penalizaciones devuelve también los bonus invertidos**
    (visto en el juego con Light and Dark II). La wiki dice que con otras skills
    puede no ser así: `TODO(verificar)` si aparece un caso.
  - `TODO(verificar)`: según la wiki, neutralizar penalizaciones no baja lo que
    quitan los efectos que miran la penalización total; en el motor, lo
    neutralizado no cuenta.
- **Null Follow-Up** (skill B y estado):
  - anula los efectos del **rival** que garantizan su doble, y
  - anula **todos** los efectos que impiden el doble de la unidad, sean del
    rival (Swordbreaker) o propios (Windsweep, Wary Fighter).
  - No anula lo que garantiza el doble propio ni lo que impide el del rival.
    No toca Potent Follow ni los ataques extra.
  - El **estado** Null Follow-Up solo actúa si la Spd en combate de la
    unidad es mayor que la del rival.
  - Ejemplo: Null Follow-Up 3 contra Swordbreaker 3 → el garantizado del
    rival y lo que impide el propio se anulan; decide la Spd.
- **En un Special de área** aún no se neutraliza nada, pero Panic (sin Null Panic) ya cuenta: los bonus invertidos son penalizaciones para Dominance y
  dejan de ser bonus para Treachery (plantillas "EffectfromPenalties" y "EffectfromBonuses").
- **Eficacia por estado** ("Effective against dragons"): cuenta desde el principio para lo que la mira: Loptous y Dark Scripture no actúan contra quien
  lo tiene, y Divine Breath cuenta a los aliados que lo tienen (plantillas "NoDragonEffectveness" y "Effective against dragons note").
- **Orden**: los bloques que neutralizan bonus o penalizaciones, o que dan o
  anulan Panic, se evalúan **antes** que todo lo demás (fase 0,
  `combate.md` §2). Al terminar esa fase se decide qué bonus y
  penalizaciones cuentan, y lo que se calcula después ya lo ve.
  `TODO(verificar)`: la wiki no da el momento exacto; con esta regla salen
  todos sus ejemplos.
- Los efectos contradictorios **se cancelan uno a uno** (garantizar contra
  impedir el doble, `combate.md` §7); neutralizar no es cancelar: lo
  neutralizado deja de contar del todo.
- **Los stats no bajan de 0**, ni por penalizaciones de fuera del combate ni
  por las de combate (páginas "Penalties" y "Temporary debuffs").

Skills de prueba con datos: **Lull Atk/Spd 3** (Atk/Spd −3 al rival y
neutraliza sus bonus de Atk/Spd), **Null Follow-Up 3** y **Bonus
Doubler 3**. Pruebas: `tests/engine/neutralize.test.ts`,
`tests/engine/amount.test.ts` y `tests/engine/situation.test.ts`.

## 6. Orden de los estados y lo que hacen en el mapa

Reglas del mapa: `mapa.md` §7 a §11.

- "Quita los dos primeros efectos Bonus" sigue el **orden fijo** en que el juego enseña los
  estados, no el orden en que llegaron. Fuente: **The Summoning Stone**, "The effects dictionary"
  (https://thesummoningstone.wordpress.com/the-effects-dictionary/), una guía no oficial de la
  comunidad. En los datos es el campo `order`.
- Los bonus y penalizaciones de stats no cuentan entre esos N.
- **Al quitar Schism** neutralizando penalizaciones, se van también Triangle Attack, Dual Strike y Pathfinder de esa unidad (página "Schism").
- **Todos los estados que hacen algo en el mapa están escritos** (el teletransporte de Inevitable Death, en `mapa.md` §9). Undefended, Null
  Undefended y Assign Decoy actúan por Savior (`combate.md` §11); Bonded y Coax solo sirven para que otras
  skills los miren; Foresight Snare y el robo de Essence Drain, en `mapa.md` §8.

**Bonus**, del primero al último:

Resonance: Blades · Resonance: Shields · Atk Liberate · Spd Liberate · Def Liberate ·
Res Liberate · Rally Spectrum · Incited · Truly Incited · Bonus Doubler · Fringe Bonus ·
Foe Penalty Doubler · Grand Strategy · Future Witness · Dosage · Empathy ·
Divinely Inspiring · Salvage · Anathema · Draconic Hex · Fire Emblem · Fell Spirit ·
Prof's Guidance · Prof's Guidance Skill · Change of Fate · Radiant Hero · Drain Cancel ·
Dark Emblem · Relax · Union · Laws of Sacae · Time Dilation · Goddess of Fate · Treachery ·
Dominance · Reduce Area-of-Effect Special Damage Taken · Dodge ·
Reduces damage when initiating · Fallen Star · Deep Star · Collapsed Star · Reflex ·
Neutralize Bonuses · Neutralize Penalties · En Garde · Null Panic · Null Follow-Up ·
Null Foresight Snare · Null Undefended · Halves non-Special damage reduction · Warp Bubble ·
Divine Nectar · Imbue · Effective against dragons · Neutralize Effective Against Dragons ·
Neutralize Effective Against Flying · Neutralize Effective Against Armored ·
Mobility increased · Gallop · Charge · True Charge · Pathfinder · Canto (1) ·
Traverse Terrain · Air Orders · Time's Gate · Perform · Hexblade ·
Special Cooldown Charge +1 · Preempt Pulse · Creation Pulse · Pulse Follow ·
Guaranteed Follow-Ups · Guaranteed follow-ups during combat · Foe Cannot Follow-Up ·
Spd difference necessary for foe follow-up attack +10 · Potent Follow · Desperation ·
Vantage · Paranoia · Bulwark · Assign Decoy · Assign Decoy Twin · Physical Twin Save ·
Magic Twin Save · Cancel Affinity · Triangle Attack · Dual Strike · Essence Drain · Bonded ·
Coax · Foresight Snare · Range: 2 Style

**Penalty**, del primero al último:

Panic · Exposure · Sabotage · Discord · Atk Shackle · Spd Shackle · Def Shackle ·
Res Shackle · Hush Spectrum · Share Spoils · Share Spoils+ · Inevitable Death · False Start ·
Counterattacks disrupted · Isolation · Deep Wounds ·
Neutralizes non-Special "unit survives with 1 HP" effects · Undefended · Feud · Ploy ·
Schism · Time's Grip · Gravity · Stall · Canto Control · Guard · Frozen · Triangle Adept ·
After Start-of-Turn Skills Trigger, Action Ends Immediately
