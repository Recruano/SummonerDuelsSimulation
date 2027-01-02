# Summoner Duels

Reglas del modo. Lo que no está confirmado se marca `TODO(verificar)`.

Fuentes:
- La **pantalla de ayuda del modo** dentro del juego (botón "?"),
  consultada el 2026-12-19.
- El **aviso oficial** del juego "Summoner Duels Has Begun!", en la wiki (página
  "Summoner Duels Has Begun! (Notification)", consultada el 2026-12-23).
- **26 partidas reales** enteras, comparadas acción por acción con el motor (no están en el repositorio).
- Tres videos públicos (`tests/golden/web.json`).

Las reglas están escritas con nuestras palabras.

## 1. Bonus de rango 1 (afecta al combate)

- Si una unidad de **rango 1** (cuerpo a cuerpo) combate contra una de
  **rango 2** (a distancia), la de rango 1 tiene **Def/Res +7** durante ese
  combate. Da igual quién inicie.
- También cuenta contra los **Specials de área** (el +7 reduce ese daño).
- No se aplica si la unidad usa **Savior** (protege a un aliado y combate en
  su lugar). El mapa lo sabe solo; en la calculadora se marca "Savior activado"
  (`situation.flags: ["savior"]`).
- Confirmado en el juego: lo tiene la unidad de rango 1 contra rango 2, y nadie
  en los combates de igual rango.
- En el motor: `runBattle(atacante, defensor, { summonerDuels: true })`. Se suma
  a los stats con los que empiezan las skills de combate, así que el
  pronóstico lo muestra en la fila de cambios en combate.
- `TODO(verificar)`: si alguna skill que anula bonus de combate del rival lo
  anula también.

## 2. Turnos y acciones

En el código: `src/engine/map/match.ts`.

- Partida de hasta **5 turnos**. En cada turno los jugadores se **alternan**: después de
  cada acción, actúa el rival.
- **6 acciones por jugador y turno** (los rombos del marcador). Vuelven a ser 6 al
  empezar **cada** turno, aunque falten héroes (aviso oficial).
- **Qué gasta una acción**: mover, atacar, asistir o esperar con un héroe. Canto va
  dentro de la misma acción, y también el combate de Cadenza. Los rombos del marcador lo
  confirman.
- **Duo o Harmonized** cuenta como una acción, y solo se usa **uno por turno** en cada
  equipo. Se puede usar aunque todos los héroes ya se hayan movido.
- **Volver a actuar** (Sing, Perform…) gasta otra acción, y no se puede usar en la
  misma fase: primero juega el rival.
- El **primer turno lo empieza el azul**. Cada siguiente, quien terminó con **más
  acciones sin usar**; si empatan, no cambia el orden. Quick Draw cambia las dos cosas (§4).
- **Fin del turno**: cuando ninguno puede actuar. Un equipo deja de actuar si termina su
  turno, si gasta las 6 acciones o si todos sus héroes actuaron y no le queda un
  Duo/Harmonized que usar. Mientras, el otro sigue solo.
- Las skills que dicen "en el primer combate de la unidad en fase de jugador
  o fase enemiga" solo se activan **una vez por turno**, en el primer combate
  de ese turno (porque el turno incluye las dos fases).

### Qué pasa de una acción a otra

| Qué | Hasta cuándo dura | Fuente |
|---|---|---|
| HP y contador de Special | Toda la partida | Visto en el juego |
| Bonus y estados positivos | Se van al empezar el turno, en los dos equipos | Aviso oficial |
| Penalizaciones y estados negativos | Se van cuando la unidad termina su acción | Aviso oficial |
| …si le llegan después de actuar | Siguen en el turno siguiente | Visto en el juego: un −7 Def/Res pasa del turno 1 al 2 |
| …si acaba el turno y aún podía actuar | Se van **en ese momento**, como si hubiera esperado. Las que le lleguen después siguen | Visto en el juego: si el rival acaba su turno pronto, al atacarlo después solo tiene lo que recibió desde entonces |
| …si usa Cadenza | Se van **antes** del combate de Cadenza | Visto en el juego: con ellas puestas, los números no salen |
| Divine Veins | Los turnos que diga la skill, contando el actual (1 o 2) | mapa.md §7 |
| Marcas de "una vez por turno" | Se van al empezar el turno; las de "una vez por mapa", nunca | Texto de cada skill |
| Great Talent y muros rotos | Toda la partida | Wiki (glosario.md y mapa.md) |

- `TODO(verificar)`: si, cuando un equipo gasta su sexta acción, a los que se quedan sin actuar también se les van
  en ese momento. En el motor se les van al empezar el turno siguiente.
- `TODO(verificar)`: que la penalización que alguien recibe **en el combate que él mismo
  inicia** le dure hasta su próxima acción. Es lo que hace el motor.
- Los botones Duo y Harmonized se usan una vez por partida, salvo los que se recargan (`mapa.md` §11).
- **Qué pasa al empezar el turno, y en qué orden**: `mapa.md` §8. Las dos fases son una y los dos
  equipos van a la vez (confirmado jugando).

### Mapas
- Tablero, zona de captura, terreno y movimiento: `docs/mecanicas/mapa.md`.
- La wiki tiene **21 mapas** del modo: categoría "Summoner Duels map layouts" (ZR001
  a ZR021, consultada el 2026-12-23). Están los 21 en `data/maps/`.

## 3. Puntos y victoria

- **Victoria**: derrotar a todos los rivales en 5 turnos o menos, o sobrevivir
  los 5 turnos con más puntos. Con los mismos puntos, **empate** (aviso oficial).
- **Puntos por KO**: +2 por derrotar a un rival; +1 más si lo derrota tu
  capitán; +1 más si el derrotado es el capitán rival. Ejemplo: tu capitán
  derrota al capitán rival = 2 + 1 + 1 = 4.
- **Puntos por captura**: al final de cada turno, si tienes en la zona de
  captura del centro del mapa **al menos 2 héroes más** que el rival, ganas
  2 puntos. Si la partida acaba porque cae el último rival, esa captura ya no se suma
  (visto en el juego).
- **Confirmado jugando**: si se acaban los 5 turnos y los dos conservan al menos una unidad,
  gana quien sume más puntos entre KO y captura, y con los mismos es empate; derrotar a todo el equipo rival gana
  sin mirar los puntos; la captura da siempre 2 puntos, por muchas unidades que sobren, y vale en cualquier turno.
  Lo único que cambia esa cuenta es Turmoil (§4). En el turno 1 es raro que alguien llegue a la zona, pero también
  cuenta (visto en el marcador).
- **Turnos 1 a 5**, vistos en tres videos públicos
  (`tests/golden/web.json`, 2026-12-24): la zona da 2 puntos en los turnos 2, 3 y 4 con la misma cuenta (2 héroes
  de más bastan y 1 no), empieza el turno quien acabó el anterior con más acciones sin usar y, si
  empatan, el mismo equipo que antes. Las dos partidas que llegan al turno 5 las gana quien
  tiene más puntos, con las dos partes aún en pie.

## 4. Capitán

- El jugador elige un héroe como capitán (en el equipo se marca con una
  corona). El capitán puede llevar una **Captain Skill**.
- El capitán es siempre **el de más a la izquierda** en el menú del equipo (aviso
  oficial), salga en la casilla que salga: mapa.md §1.
- `TODO(verificar)`: cómo se eligen las Captain Skills disponibles.

### Las 28 Captain Skills

Fuente: la página de cada una en la wiki, consultada el 2026-12-22. Datos en
`data/skills/captain.json` (ranura `captain`); solo actúan si quien la lleva
es el capitán (`situation.isCaptain`). Qué hace cada una está en su
`description`.

- **Con efecto en combate** (15): Adroit Captain, Decisive, Effulgence,
  Eminence, Enterprising, Erosion, Fault, Flash of Steel, Mass Confusion,
  Might of Myriads, Perfect Order, Reversal, Secret Maneuver, Storm of Blows
  y Tandem Form.
- **Solo de mapa** (13): Betterment, Dauntless, Earth Rendering, Flyting
  Talent, Headlong Rush, Heavy Burden, Impregnable, Piercing Cold, Quick
  Draw, Rallying Cry, Tenderhearted, Toxic Remedy y Turmoil. Dan estados,
  movimiento, acciones o puntos.
- **Las 28 actúan solas en el mapa**, también la parte de mapa de las que cambian el
  combate. Tres cambian reglas de la
  partida:
  - **Quick Draw**: su equipo mueve primero en todos los turnos, y el rival tiene una acción menos en el 2 y
    el 4. Si la llevan los dos, el orden es el normal y los dos pierden esa acción. `TODO(verificar)`: si
    sigue valiendo cuando el capitán ya cayó (aquí no).
  - **Earth Rendering**: al empezar los turnos 2 a 4, si el capitán está en la zona de captura, la zona se
    mueve una fila hacia su equipo. Si pasa en los dos equipos a la vez, no se mueve.
  - **Turmoil**: el capitán cuenta como dos en la zona de captura.
- Lo que una Captain Skill hace en los combates de **los aliados** del capitán
  (a 2 casillas o menos…) es un aura (`skills.md` §Auras): se pone la skill en
  ese aliado de la lista de aliados. En el mapa sale solo.

## 4a. Temporada

- En cada temporada cuentan los legendarios de **dos elementos**: dan stats a su equipo y
  tienen los de Pair Up (aviso oficial). Reglas, en `stats.md` §6c.
- Se elige en la pantalla de Equipos.

## 4b. Duo, Harmonized y Engage

- **Duo y Harmonized**: sus botones son acciones de mapa (daño, estados,
  mover…): `mapa.md` §11. No cambian un combate por sí mismos.
- **Engage** (anillos): `skills.md` §Anillos de Engage. La página "Engage" de
  la wiki no menciona ninguna excepción para Summoner Duels, y los
  anillos sí actúan en este modo (confirmado jugando).
- **Orden de los botones** (página "Style"): Duo, Harmonized, Pair Up y Style usan
  el mismo sitio. Mientras una unidad puede usar un Style, su botón Duo o
  Harmonized no sale hasta que actúe.
- **Cadenza**: en Summoner Duels, una sola vez por turno para todo el equipo
  (página "Cadenza"), también con las skills que dicen "hasta dos veces por turno". Va después de los efectos de después del combate y de que se
  quiten las penalizaciones de quien actuó (§2), y antes de Canto.
- **Una vez por turno**: varias skills recientes lo dicen ("la primera vez que
  la atacan en el turno"). El mapa sabe qué combates hubo antes; en la calculadora
  se marca con la casilla "Primer combate del turno" (`first-combat`).

## 5. Modos de partida y opciones de reglas

- **Favor Battles**: contra otros jugadores; suben el nivel de Favor (+10 al
  ganar, más los puntos de KO y captura, hasta 10).
- **Free Duel**: no cuenta para el Favor; permite códigos de batalla (solo te
  empareja con quien puso el mismo código) y reglas personalizadas.
- **Practice Duel**: no cuenta para el Favor; contra un equipo generado
  automáticamente (los "bots"). Permite reglas personalizadas.
- **Reglas personalizadas**: las eliges tú o las deja el rival; solo te
  empareja con quien eligió las mismas o las dejó al rival.
- Los ajustes habituales del jugador pueden cambiar por los propios del modo.

### "Lv.40, No Support"
- Fuente: la pantalla de ayuda (se puede elegir los
  fines de semana, en los periodos marcados).
- Las unidades juegan a nivel 40, **sin Summoner Support**, **sin merges** y **sin
  desventajas**; las flores de dragón se quedan. Qué cambia en cada stat y con qué se
  comprobó: `stats.md` §6d.
- Sin esta opción, Summoner Support **sí se aplica** en Summoner Duels.
- En la pantalla se elige en **Equipos**, en "Reglas", y vale para los dos equipos.
- Resplendent y los merges del Emblem Hero siguen; el Ally Support deja de dar stats, pero la pareja
  sigue contando para las skills que la piden (combate.md §10).

## Resumen
- Equipos de 5 héroes; el de más a la izquierda es el capitán y puede llevar una
  Captain Skill (§4).
- En la fase de acción solo se mueve un héroe a la vez (§2).
- Puntos de KO: 2 por derrotar a un héroe, más si participa un capitán (§3).
- Zona de captura que también da puntos (§3).
