# Pruebas golden: batallas reales del juego

Son la referencia final del motor: si el motor no da lo mismo que el juego, el
motor está mal. Solo se guardan los números; **ni imágenes ni videos del juego
entran en el repositorio** (tienen arte oficial).

- `casos.json`: batallas reales, una por caso. **Está vacío, esperando los tuyos**: abajo está cómo añadir uno.
- `batallas.test.ts`: corre cada caso con `runBattle` y lo compara con el juego.
  Un caso que usa skills aún no implementadas aparece como pendiente (`todo`)
  con la lista de lo que falta; al implementarlas, pasa a probarse solo.
- `cases.ts` y `formato.test.ts`: lectura, validación y comparación.
- `origenes.test.ts`: lo que la página explica de cada número, sumado, da lo que calcula el motor.
- `trailer.test.ts`: los combates del tráiler oficial de Camilla: Of Revelation (abajo).
- `trailers.json` y `trailers.test.ts`: combates y movimientos de otros tráileres y videos públicos (abajo).
- `web.json` y `web.test.ts`: lecturas de tres videos públicos (abajo).
- `gameData.ts`: los datos del juego como los pide una partida.
- `teams/*.json`, `teams.ts` y `teams.test.ts`: tres equipos inventados. Solo son para las pruebas: la
  página arranca vacía y no los lleva. `supports` (opcional) son sus parejas de apoyo: `heroes` (dos puestos
  del menú, de 0 a 4), `rank` (de C a S+) y `bouquet` (dos stats). Las bendiciones no se escriben: salen de la
  temporada.

## Lo más cómodo: el modo comparar de la calculadora

1. En la calculadora (`npm run dev`) arma el mismo combate: las dos unidades
   con su build y skills, y la situación de antes del combate.
2. En **Comparar con el juego** (botón **Feedback**) escribe solo lo que viste: la fila de cambios
   en combate del pronóstico, el daño de los golpes (`32 ×2`), los HP, la
   ficha… La tabla marca con ✗ lo que no coincide con el motor.
3. Pulsa **Copiar reporte**: su última línea es el caso, y se pega en la lista
   `cases` de `casos.json`.

Si la calculadora avisa de skills sin implementar, el caso queda pendiente
(`todo`) hasta implementarlas, y entonces se prueba solo.

## Qué hace falta de cada batalla

1. **Ficha de cada unidad** (la pantalla de stats): nombre y título, merges
   (+N), skills equipadas (arma, Special, A, B, C, Sacred Seal) y stats.
   Además, lo que la ficha no muestra:
   - ventaja/desventaja (o neutral),
   - flores (dragonflowers),
   - si lleva traje Resplendent,
   - rango de Summoner Support,
   - si el arma está refinada y con qué ruta.
2. **Situación antes del combate**: quién ataca, HP de cada uno si no están
   llenos, contador del Special, bonus y penalizaciones visibles y si alguno está en
   una casilla defensiva.
3. **Las dos unidades tocadas en el mapa justo antes del combate**: el panel
   muestra los stats con los bonus y penalizaciones de ese momento (lo que
   la ficha no tiene). Y la Captain Skill de cada capitán.
4. **El resultado**, preferentemente las dos cosas:
   - la **pantalla de pronóstico** (HP antes → después, daño × golpes),
   - y lo que pasó: HP final de cada uno y, si se puede, el daño de cada
     golpe en orden.

Conviene empezar con combates simples (sin bonus ni terreno, HP llenos) y
luego ir agregando una sola cosa por vez: así, si algo no coincide, se sabe
qué fue.

## Cómo leer lo que enseña el juego

Más en `docs/mecanicas/combate.md` §4:
- **Para que un caso quede completo**: el panel de estados de las dos unidades
  justo antes del combate, el mapa entero (posiciones de los diez héroes, quién
  ya actuó y los iconos de estado), desde qué casilla ataca y cuántas se movió.
- En el pronóstico, `99×3` = daño de cada golpe (máximo 99) y golpes previstos;
  `89+99×3` = Special de área y golpes; `4+0` = daño al empezar y golpe;
  `−` = no contraataca. Los cambios de stats se cortan en ±99.
- El número de cada golpe en la animación es el daño completo, aunque al rival
  le quede menos HP.
- Las penalizaciones de una unidad se quitan cuando actúa (con Cadenza, ya no
  están en ese segundo combate).
- Si se cambia de casilla antes de confirmar, el pronóstico cambia: vale el
  último.
- Iconos fáciles de confundir: triángulo amarillo con «!» = Panic; dos cabezas =
  Discord; círculo con barras de colores = Exposure; flecha tachada = no puede
  sobrevivir con 1 HP; remolino verde = Sabotage.

## Formato de un caso

```json
{
  "id": "2027-01-05-ophelia-vs-alfonse",
  "description": "Ophelia +3 ataca a Alfonse +0, sin buffs",
  "source": "result",
  "attacker": {
    "unit": "ophelia-dramatic-heroine",
    "asset": "atk", "flaw": "res", "merges": 3, "dragonflowers": 0,
    "resplendent": true, "summonerSupport": "none",
    "skills": { "weapon": "missiletainn-tome", "assist": "rally-attack",
                "special": "blazing-light", "a": "sturdy-blow-2", "b": "chill-res-3" },
    "outOfCombat": ["chill-res-3"]
  },
  "defender": { "unit": "alfonse-prince-of-askr", "...": "igual que arriba" },
  "expected": {
    "attacker": { "stats": { "hp": 42, "atk": 58 }, "hpFinal": 42 },
    "defender": { "hpAfterCombat": 0 },
    "strikes": [{ "side": "attacker", "damage": 31 }, { "side": "attacker", "damage": 31 }]
  }
}
```

(Los números del ejemplo son ilustrativos, no de una batalla real.)

- Los ids de unidades y skills son los de `data/units.json` y
  `data/catalog/skills/`. Un arma refinada va como `"arma#ruta"`
  (ej. `"missiletainn-tome#atk"`).
- `source`: `"forecast"` (pantalla de pronóstico) o `"result"` (lo que pasó).
- Campos opcionales de cada lado: `hp`, `specialCount`, `bonuses`,
  `penalties` (solo el mayor de cada stat), `defensiveTerrain`,
  `statuses` (ids de `data/statuses.json`: `["guard", "panic"]`) y
  `situation` (`{ "allies": [{ "distance": 1, "moveType": "cavalry" }],
  "foes": [...], "isCaptain": true, "firstCombatThisTurn": true }`; ver
  `docs/mecanicas/estados.md` §2; `firstCombatThisTurn` = primer combate
  del turno, para Collapsed/Deep/Fallen Star).
- También opcionales: `ascended` (ventaja ascendida),
  `vignettes`, `aidesEssence`, `engageMerges` (merges del Emblem del anillo),
  `chosenMerges` (merges del Chosen Hero que lo eligió: el número de la mano junto al retrato) y `greatTalent`. El anillo va en `skills.emblem` (`"emblem-marth"`), la X en
  `skills.x` y la Captain Skill en `skills.captain` (con `isCaptain`).
  En `situation`: `flags` y, en cada unidad cercana, `skills` (ids de las que
  alcanzan a otros), `statuses`, `bonuses`, `penalties`, `hpPercent`, `acted`,
  `rowsColumns`, `position` (`[casillas en vertical, en horizontal]`),
  `foeDistance`, `foeRowsColumns`, `stats`, `greatTalent`, `partner` (su pareja
  de apoyo), `target` (el aliado objetivo de la skill), `engaged`, `mythic`, `titles`, `hp`
  (sus HP actuales) y `marked` (cumple lo que pide la skill).
- `spacesMoved` (en el caso, opcional): casillas entre donde empezó y donde
  acabó quien inicia; por defecto 0.
- `noSupport` (en el caso, opcional): `true` si se jugó con "Lv.40, No Support". Los merges,
  la desventaja y el Summoner Support se escriben igual: los quita el motor (`stats.md` §6d).
- `turn` (en el caso, opcional): turno del combate; por defecto 1.
- `distance` (en el caso, opcional): casillas entre los dos, si no
  es el alcance del arma del atacante (Style de alcance, Cadenza).
- `blessingBonus` (en cada lado): stats de la bendición, `{ "hp": 3, "spd": 3 }`.
- `pairUp` (en cada lado): stats de Pair Up de un legendario en su temporada, de 0 a 4.
- `allySupport` y `bouquet` (en el aliado que es la pareja): su rango
  (`"S+"`) y los dos stats del ramo (`["atk", "spd"]`).
- Un estado cuyo efecto en combate aún no está en el motor deja el caso
  pendiente, igual que una skill con `pending` (las demás del catálogo ya
  tienen sus efectos en `data/effects/`).
- `outOfCombat`: skills que no actúan en este combate (por ejemplo, un Chill
  ya aplicado). Si dejaron un debuff, va en `penalties`. Una asistencia que
  no está implementada se ignora, salvo que otra skill equipada pregunte por
  ella: entonces el caso queda pendiente.
- En `expected` va solo lo que se vio; todo es opcional, pero tiene que haber
  algo: `stats` (ficha), `hpAfterCombat` (al terminar los golpes),
  `hpFinal` (con el daño o la curación de después del combate),
  `specialCountEnd`, `aoeDamage` y `strikes` (golpes en orden).
- Además, en cada lado de `expected`:
  - `combatChanges`: la fila de cambios en combate del pronóstico (`Atk +6`,
    `Def −5`…), es decir, stats en combate − stats de antes del combate
    (ficha + bonus − penalizaciones visibles). Incluye el Def/Res +7 de rango 1.
  - `hits`: el daño de cada golpe de ese lado, en orden (`32 ×2` → `[32, 32]`).
    Sirve cuando no se sabe el orden de los golpes de los dos lados juntos.
  - `plannedStrikes`: golpes previstos del pronóstico (`99×3` → 3;
    `−` → 0), aunque el combate termine antes.
- Un arma refinada que está implementada sin refinar vale si el refinado no
  cambia su efecto (no tiene descripción propia); si lo cambia, el caso queda
  pendiente.

`TODO(verificar)`: si el HP del pronóstico incluye el daño y la curación de después del
combate. Hasta saberlo, se anota como `hpAfterCombat`.

El número de daño del golpe final es el **completo**: no se corta en los HP que quedaban.

## El tráiler de Camilla (`trailer.test.ts`)

Cuatro combates de Camilla: Of Revelation y uno con su anillo, leídos en su tráiler oficial. Todos los héroes llevan sus skills de serie,
neutrales y sin mejoras, así que se sabe todo de los dos lados; las fichas que se ven coinciden. Es Aether Raids: sin el +7 de Summoner Duels, y
los que defienden no han tenido su inicio de turno. En la secuencia de daño, de quien sobrevive con 1 HP el juego enseña los HP que pierde.

## Los demás tráileres (`trailers.json`)

Combates y movimientos leídos en videos públicos, casi todos tráileres oficiales, con enlace y minuto y sin imágenes. `trailers.test.ts` monta cada escena y compara:

- `blue` y `red`: héroe, casilla al empezar el turno y, si se movió, la del combate (`fila,columna`; fila 1, la de arriba).
- `waits`: el equipo cuya fase no ha empezado; `enemyPhase`, las skills suyas que dicen "después del inicio de turno, en la fase enemiga" y sí actúan (Sun Sword). `changes`: lo que ya tenían de antes (HP, contador, bonus, estados, Great Talent) y lo que hacen los edificios.
- `helped`: una asistencia de antes en el mismo turno, con su Canto y su botón armonizado. `spent`: efectos "una vez por mapa" que ya se gastaron. `broken`: casillas de hielo que ya rompieron otros.
- `deduced`: stats de bendiciones o edificios, que no se ven; se deducen del HP y del pronóstico.
- `seen`: solo lo que pinta el juego. `sequence`, `forecast` (daño por golpe), `planned`, `changes`, `hp`, `count`, `others`, `area`, `veins`, `talents`, `had` (todos los
  estados de una unidad antes de atacar, como los enseña su ficha), `start` (contadores al empezar el turno) y `begins` (bonus y penalizaciones al empezarlo).
- `moves`: las casillas en azul de una unidad en un mapa de `maps`.

Para añadir uno: leer los nombres, el HP y el arma de los que están en el mapa (los iconos: un arco y una bestia se confunden), y si los cambios de stats no cuadran, buscar el estado que falta por
su número antes de sospechar del motor.

## Lecturas de videos públicos (`web.json`)

Lecturas de tres videos públicos, con su enlace y minuto; sin imágenes ni nombres de jugadores. Las comprueba
`web.test.ts` con el motor de la partida (estados, hielo y muros incluidos):

- `moves`: 15 movimientos en Tight Passage, Desert Trees, Central Garden y Yawning Gulf, con bosque, muros
  enteros y rompibles y hielo. `move` son las casillas en azul y `attack`, las rojas; donde el rojo se confunde
  con la zona de peligro solo hay `reaches` (seguro que sí) y `misses` (seguro que no).
- `turns`: 16 finales de turno, del 1 al 5: quién está dónde, el marcador antes y después de contar la zona,
  y, donde se ve, las acciones sin usar, quién empieza el siguiente y quién gana.
- En `web.test.ts`, el golpe a un muro de 1 golpe con Canto y Reposition en la misma acción.

**Ojo**: `read: false` quiere decir que los estados de movimiento (Movimiento +1, Air Orders, Charge) **no se
vieron en el panel**: se dedujeron de las casillas. Esos casos prueban el terreno, no el estado.
