# Stats de las unidades (nivel 40)

Fuente principal: Fire Emblem Heroes Wiki (comunidad, CC BY-NC-SA), consultada el
2026-12-18. Las fórmulas están reescritas con nuestras palabras. Lo que no está
confirmado por una fuente se marca `TODO(verificar)`.

Páginas consultadas:
- https://feheroes.fandom.com/wiki/Stat_growth
- https://feheroes.fandom.com/wiki/Merge_Allies
- https://feheroes.fandom.com/wiki/Use_Dragonflowers
- https://feheroes.fandom.com/wiki/Module:MaxStatsTable (máximo de flores por fecha)
- https://feheroes.fandom.com/wiki/Level_40_stats_table (y su versión `/with_Dragonflowers`)
- https://feheroes.fandom.com/wiki/Summoner_Support
- https://feheroes.fandom.com/wiki/Resplendent_Heroes
- https://feheroes.fandom.com/wiki/Engage (2026-12-22)

## Datos que guardamos por unidad
- Stats de **nivel 1 a 5★, sin ventaja ni desventaja** (HP, Atk, Spd, Def, Res).
  Son los que muestra la wiki en la página de cada héroe (valor del medio de
  cada trío "flaw/neutral/asset").
- **Tasas de crecimiento "puras"** en % (las de la página de cada héroe).
- **Fecha de salida** (`releaseDate`, AAAA-MM-DD) y **tipo de movimiento**: de
  ellos sale el máximo de flores.
- Si tiene **traje Resplendent** (`hasResplendent`).
- Todo lo demás (nivel 40, ventaja/desventaja, merges, flores…) se calcula.

Por ahora solo se admite rareza 5★ y nivel 40. `TODO(verificar)`: si Summoner
Duels admite unidades de menor rareza o nivel.

**Niveles 2 a 39: no se pueden calcular** con lo que hay en la wiki ("Stat growth", 2026-12-24). El nivel 1 y el 40 salen de una
fórmula, pero los de en medio siguen unos patrones ("growth vectors") y un número oculto de cada héroe que están en los archivos del
juego, y de ahí no se saca nada. Por eso todo es a nivel 40.

## 1. Ventaja y desventaja (Asset / Flaw)
- Una unidad tiene una ventaja y una desventaja en stats distintos, o ninguna
  ("neutral"). Hay 21 combinaciones.
- **Ventaja:** +1 al stat de nivel 1 y **+5 %** a su tasa de crecimiento.
- **Desventaja:** −1 al stat de nivel 1 y **−5 %** a su tasa de crecimiento.
- Por cómo redondea la fórmula de crecimiento, a veces la diferencia en nivel 40
  es de ±4 en lugar de ±3 (lo que la comunidad llama "superboon/superbane").
  No hace falta tratarlo aparte: sale solo de la fórmula.
- **Ventaja ascendida** (Ascended Asset), la segunda ventaja: §3.

## 2. Stats de nivel 40
Para cada stat:

```
tasaAplicada  = trunc(tasaPura × factorRareza)      // 5★: factor 1,14
valorCrecim.  = trunc(39 × tasaAplicada / 100)
stat40        = stat1 + valorCrecim.
```

- `tasaPura` ya incluye el ±5 % de ventaja/desventaja.
- Factores por rareza: 1★ 0,86 · 2★ 0,93 · 3★ 1,00 · 4★ 1,07 · 5★ 1,14.
- Ejemplo de la wiki: tasa 60 % a 5★ → trunc(68,4) = 68 → trunc(39 × 0,68) =
  trunc(26,52) = 26.
- **Implementación:** con enteros, sin decimales:
  `tasaAplicada = floor(tasaPura × 114 / 100)`,
  `valor = floor(39 × tasaAplicada / 100)`.
- **Comprobado** en `tests/engine/stats.test.ts` contra las tablas de nivel 40
  (desventaja/neutral/ventaja) de las páginas de Alfonse: Prince of Askr y
  Nowi: Eternal Youth, y contra los ejemplos resueltos de "Stat growth".
- **Ojo:** la tabla de ejemplo de la sección *Traits* de "Stat growth" no cuadra
  con la fórmula (da a Nowi Def 33 neutral y Res 24 con desventaja). La página
  de la propia Nowi da Def 30 y Res 23, que sí coinciden con la fórmula. Se
  toma como errata de la wiki.

## 3. Merges (+1 a +10)
- Se ordenan los stats según su **valor de nivel 1 a 5★, ya con ventaja y
  desventaja aplicadas**, de mayor a menor. Empates: HP > Atk > Spd > Def > Res.
- Cada merge suma +1 a los **dos siguientes stats** de ese orden, en ciclo.
  Resultado: +2 a todo en +5 y +4 a todo en +10.
- **Bonus del primer merge** (desde la versión 3.2.0):
  - Con ventaja y desventaja: el stat con desventaja recibe +3 o +4 extra, lo
    justo para **anular la desventaja** (queda igual que si fuera neutral).
  - Neutral: los **tres** stats más altos de nivel 1 reciben +1 extra cada uno.
- **Con ventaja ascendida y neutral**, el +1 extra a tres stats del primer
  merge salta el stat de la ventaja ascendida: va a los tres siguientes. Visto
  en una ficha real.
- `TODO(verificar)`: si la ventaja ascendida cuenta para el orden de los merges
  (el motor dice que sí, como en las flores y los anillos).

### Ventaja ascendida (Ascended Asset)
- Una segunda ventaja, en un stat distinto de la primera y sin desventaja a
  cambio (`UnitBuild.ascended`). Sube el nivel 1 y el crecimiento igual que la
  ventaja normal.

## 4. Flores de dragón (Dragonflowers)
- Cada flor suma +1 a un stat: la **1.ª siempre a HP**, luego a los stats no-HP
  de mayor a menor valor de nivel 1 a 5★ (ya con ventaja, Ascended asset y
  desventaja). Empates: Atk > Spd > Def > Res. Se repite cada 5 flores.
- El **máximo** depende de la fecha de salida y sube +5 en cada aniversario
  (agosto). Tabla del módulo `MaxStatsTable` de la wiki (diciembre de 2026):

  | Salida | Máximo |
  |---|---|
  | Infantería antes del 2019-02-07 (versión 3.2.0) | 45 |
  | Resto, antes del 2020-08-18 | 40 |
  | antes del 2021-08-17 | 35 |
  | antes del 2022-08-17 | 30 |
  | antes del 2023-08-16 | 25 |
  | antes del 2024-08-16 | 20 |
  | antes del 2025-08-15 | 15 |
  | antes del 2026-08-17 | 10 |
  | Más nuevas | 5 |

  El texto de la página "Use Dragonflowers" está desactualizado (habla de un
  máximo de 20), pero su tabla de costos ya llega a 45. Se calcula con
  `maxDragonflowers(unidad)` en `src/engine/stats.ts`.
  `TODO(actualizar en cada aniversario)`: añadir la fecha nueva a la tabla.
- Comprobado con **las 1451 unidades** de `data/units.json`: sin flores dan lo
  mismo que la tabla "Level 40 stats table" de la wiki, y con el máximo de
  flores lo mismo que "Level 40 stats table/with Dragonflowers"
  (`tests/data/units.test.ts`).
- Las flores se aplican en todos los modos de juego.

## 5. Resplendent
- **+2 a todos los stats.**
- Solo las unidades que tienen traje Resplendent (propiedad `resplendent` en la
  tabla Units de la wiki). Una build con Resplendent en otra unidad no es válida.

## 6. Summoner Support
| Rango | Bonus |
|---|---|
| C | HP +3, Res +2 |
| B | HP +4, Def/Res +2 |
| A | HP +4, Spd/Def/Res +2 |
| S | HP +5, Atk/Spd/Def/Res +2 |
| S+ (solo Entwined) | HP +7, Atk/Spd/Def/Res +2 |

- **Sí se aplica en Summoner Duels** (confirmado jugando).
- La opción **"Lv.40, No Support"** de Summoner Duels lo quita: §6d.

No confundir con el **Ally Support** (apoyo entre dos héroes): no cambia la
ficha, solo da bonus en combate (combate.md §10).

## 6b. Vignettes, Aide's Essence y anillos de Engage
- **Vignettes**: +2 a todos los stats cada una, hasta dos por héroe
  (`vignettes`).
- **Aide's Essence**: +1 a todos los stats (`aidesEssence`). Los **Aided Heroes** (`aided` en `units.json`: Alear: And Sommie!, Anna: Covert
  Command, Dagr: Sunny Bloom, Lute: Limitless Curiosity, Reginn: Dvergr Heir y Yunaka: Hidden Mask) lo traen de serie y no suman otro (página
  "Aided Heroes"; visto en el tráiler oficial "Mythic Fimbulvetr & Chosen Líf"). Los **Vista Heroes** (`vista`: Dietrich: Alluring Killer, Gullveig: Seer
  Reborn y Leda: Rose of Caelus) traen de serie la primera **Vignette**: +2 a todo, y +4 si se les pone otra (categoría "Vista Heroes"). Visto en el juego: la Gullveig
  neutral del tráiler oficial de Dimitri y Edelgard tiene 42 HP, Atk 63 con su arma, Spd 51, Def 35 y Res 23, y los de Dietrich y Leda llevan el mismo +2.
- **Anillo de Engage** (`engageMerges`, 0 a 10): los merges del **Emblem Hero**
  dan stats a quien lleva su anillo, uno por merge y en el mismo orden que las
  flores (HP y luego los demás de mayor a menor): +1 a todo con +5 y +2 a
  todo con +10. Con el Emblem a +0 no da stats.
- **Chosen Hero** (`chosenMerges`, 0 a 10): un Chosen Hero elige a otro héroe ("Grant Powers") y le da stats por
  sus merges, uno por merge y en el orden de las flores, hasta +2 a todo con +10. Vale en cualquier temporada y se
  suma al del anillo. En el juego es el icono con una mano junto a la bendición; su número son los merges, y sin
  número no da stats. Fuente: aviso oficial "What Are Chosen Heroes?" (2025-12-04). Visto en una partida: con +10, +10,
  +9 y +2, las cuatro fichas solo salen con estos stats. Lo demás que da (20 de daño más y 20 menos con
  ventaja de color) es solo de Arena, Arena Assault y Allegiance Battles.
- Comprobado con **19 fichas reales** a nivel 40: salen iguales, incluidas las
  que llevan anillo.
- **Great Talent**: no es parte de la ficha. Se gana en el mapa, sube el stat
  hasta un máximo de 99 y se da a mano (`BattleUnit.greatTalent`).

## 6c. Bendición y bestias transformadas
- **Bendición** (`blessingBonus`): lo que dan los legendarios de la **temporada** a su
  equipo. Fuente: aviso oficial del modo (`summoner-duels.md`) y tabla Cargo
  `LegendaryHero`, 2026-12-23.
  - La temporada son **dos elementos** (Fuego, Agua, Tierra o Viento) y cambia con el
    tiempo. En la pantalla se elige; de inicio, Fuego y Viento.
  - En Summoner Duels la reciben **todos los del equipo, lleven o no esa
    bendición**, menos los legendarios.
  - A un **mítico** le llegan solo los de los legendarios de la temporada cuyo elemento es el
    de la bendición que se le puso (aviso oficial "About Mythic Heroes"; visto en una partida:
    un Alfaðör con Alear de Fuego tiene HP +3 y Def +4). Es `blessing` en su build; sin ella,
    ninguno. Se elige al editar el equipo; en la calculadora, esos stats se escriben a mano.
  - Comprobado en el juego: con Dimitri (Viento), los demás tienen HP +3 y Spd +3.
  - **Dos legendarios de la temporada se suman** (confirmado jugando).
  - En la calculadora se sigue dando a mano.
- **Pair Up** (`pairUp`): en este modo no se puede usar, pero el legendario de la
  temporada sí tiene los stats que le daría su compañero, hasta **+4** en Atk, Spd, Def y
  Res (aviso oficial). Se escriben a mano en su build.
- **Bestia transformada**: el Atk +2 del arma se ve en la **ficha del mapa**, no
  en los cambios de stats del combate (visto en el juego). El motor lo suma a los stats de
  antes del combate, así que lo ven las skills que comparan.

## 6d. Opción "Lv.40, No Support" de Summoner Duels
Fuentes: avisos oficiales del modo y de la versión 6.10.0 (en la wiki, 2026-12-24) y las
fichas del juego con la opción y sin ella. En el código,
`noSupport` (`heroStats`).

| | Con la opción | De dónde sale |
|---|---|---|
| Merges | Se quitan | aviso oficial, fichas |
| Summoner Support | Se quita | aviso oficial, fichas |
| Desventaja | **Se quita a todos**, tengan merges o no | aviso 6.10.0, fichas |
| Unidad neutral | Tiene el **+1 en tres stats** del primer merge, también a +0 | fichas |
| Flores de dragón | Se quedan | fichas |
| Ventaja, ventaja ascendida, Vignettes y Aide's Essence | Se quedan | fichas |
| Stats de la temporada | Se quedan | fichas |
| Resplendent y merges del **Emblem Hero** del anillo | Se quedan | confirmado jugando |
| Ally Support | Sus stats se quitan; la pareja sigue contando para las skills que la piden | confirmado jugando |

- Es decir: como a +0, pero con lo que da el primer merge aparte de sus dos +1.
- Comprobado en el juego con un equipo entero: HP y ficha salen iguales.

## 7. Stats visibles
- Al stat de nivel 40 (con todo lo anterior) se suman los **bonus fijos de las
  skills equipadas** (campo `statModifiers`, igual que StatModifiers en la base
  de datos de la wiki).
- En las armas, esos bonus **ya incluyen el poder (Mt)** en Atk: Missiletainn
  de tomo (poder 14) figura con `0,14,0,0,0`, y un refinamiento de Atk con
  `5,18,0,0,0` (HP +5 y poder 16 + 2). No hay que sumar el poder aparte.
- **Verificado con una ficha real** (Ophelia: Dramatic Heroine con Missiletainn).
- Estos "stats visibles" son la base de la fórmula de daño (ver `combate.md`).
- **Tope de 99** (página "Bonuses" de la wiki, consultada el 2026-12-24): fuera del combate, ningún bonus sube un
  stat de 99, y tampoco el Great Talent. Lo que suma el combate va encima y no tiene tope. Visto en el juego:
  91 de Atk + 5 de Great Talent + 7 de bonus = 99, y + 38 en combate = 137. Las skills que miran cuánto bonus hay
  lo cuentan entero, y anularlo en combate lo quita entero desde 99.
  `TODO(verificar)`: si una penalización se resta antes de aplicar el tope (en el motor, sí).
