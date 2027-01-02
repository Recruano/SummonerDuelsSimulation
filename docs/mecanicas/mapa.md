# El mapa: tablero, terreno, movimiento y alcance

Reglas del tablero de Summoner Duels. Lo que no está
confirmado se marca `TODO(verificar)`.

**Fuentes** (wiki, consultadas el 2026-12-23): páginas "Terrain", "Infantry",
"Armored", "Cavalry", "Flying", "Pass", "Mobility increased", "Gallop", "Stall",
"Gravity (status effect)", "Traverse Terrain", `Module:MapLayout`, las de los 21
mapas (ZR001 a ZR021) y dos avisos oficiales del juego: "What's in Store for the
2.1.0 Update" (trincheras) y "Regarding an Issue with Canto 3" (Gravity).
**Lo que se ve en el juego manda sobre la wiki**: se comparó con 24 movimientos y 4 zonas de
peligro de partidas reales.

En el código: `src/engine/map/` (`board.ts`, `movement.ts`, `range.ts`, `area.ts`,
`savior.ts`, `situation.ts`, `aftermath.ts`, y para §7 a §11 `format.ts`, `effects.ts`,
`moments.ts`, `mobility.ts` y `match.ts`).

## 1. Tablero

- **8 columnas × 10 filas**. Las casillas se nombran como en la wiki: columna `a`
  a `h` de izquierda a derecha y fila `1` a `10` **de abajo arriba**.
- **Dos esquinas de 2 × 2 no se juegan**: a9, b9, a10 y b10 (marcador) y g1, h1, g2
  y h2 (tiempo). En el juego, la zona de peligro las deja fuera.
- **Zona de captura**: 6 × 4 casillas, de b4 a g7. La wiki la dibuja en el mismo
  sitio en todos los mapas del modo; en Underwater, vista en el juego.
- **Salidas**: 5 casillas por equipo, numeradas del 1 al 5 en los mapas de la wiki. El héroe
  número *i* del menú sale en la casilla *i*. **Antes del primer turno** cada jugador puede
  cambiar de sitio a sus héroes entre esas 5 casillas (confirmado jugando); del rival
  solo se ven sus casillas de salida.
- **El capitán es el primero del menú, no quien esté en la casilla 1**: sigue siéndolo aunque
  cambie de sitio (visto en el juego).

## 2. Los 21 mapas

- Los 21 son **iguales para los dos equipos** (girados 180°), con muros, terreno y
  salidas incluidos. Hay una prueba que lo comprueba.
- La wiki guarda aparte las versiones antiguas de Bridges (ZR004) y Open Plain
  (ZR011): no están.
- Los muros y las salidas vienen de los datos de la wiki. **El terreno solo está en
  la imagen de fondo**: se pasó a letras mirándola. Las imágenes no se guardan.
- `TODO(verificar)`: el nombre de ZR016 aparece como "Towering Walls" y como
  "Towering Wall".

## 3. Movimiento

| | Infantería | Acorazado | Jinete | Volador |
|---|---|---|---|---|
| Casillas que mueve | 2 | 1 | 3 | 2 |
| Llano y puente | 1 | 1 | 1 | 1 |
| Bosque | 2 | 1 | no entra | 1 |
| Trinchera (escalones con postes) | 1 | 1 | **3** | 1 |
| Agua y montaña | no entra | no entra | no entra | 1 |
| Muro | no entra | no entra | no entra | **no entra** |

- **Trinchera y jinetes**: la página "Cavalry" dice 2, pero el aviso oficial dice
  que solo pueden moverse una casilla en ellas, y el juego lo confirma (un
  jinete con 4 de movimiento no llega a g5 pasando antes por dos casillas).
- **El coste nunca supera el movimiento de la unidad**: con 1 de movimiento, una
  infantería entra en el bosque de al lado.
- **Mobility Increased** da +1 y **Gallop** +2. No se suman: vale el mayor.
- **Gravity**: 1 casilla, aunque tenga movimiento de más o el terreno frene.
- **Stall**: el +1 de Mobility Increased se convierte en "solo 1 casilla" (§9).
- **Traverse Terrain**: el terreno que frena cuesta 1; lo que no puede pisar, sigue
  sin poder (`unslowed`).
- Se **pasa por encima de los aliados**, pero no de los rivales. Con **Pass**,
  también de los rivales. No se puede acabar en una casilla ocupada.
- **Muros**: hay tres (confirmado con los dibujos del juego). El **entero** no se
  puede romper y no lo pisa nadie; el **un poco roto** se rompe con 2 golpes, y el **medio
  derruido**, con 1. El último es el habitual: de los 21 mapas, 7 tienen de 1 golpe y solo
  On Slopes (ZR007), de 2. La pantalla los dibuja distintos, con el número en los que se rompen.
- Los **bosques no se rompen** nunca (confirmado jugando).
- Golpear un muro **gasta la acción** de la unidad, y roto queda como llano. También **activa Canto**, y
  con él lo que se haga al acabar (Reposition a un aliado). Visto en un video público con un muro de 1
  golpe (`tests/golden/web.json`, torneo, 2:28:03 a 2:28:13).
- El juego pinta de rojo los muros que se rompen y el hielo del rival; los enteros, nunca.
- No hay **terreno defensivo** (−30 % de daño) en ninguno de los 21 mapas.
- **Bosque**: a la infantería le cuesta 1 casilla más, la caballería no puede entrar, y a voladores y
  acorazados no les afecta. Confirmado jugando; la wiki dice lo mismo, y en
  videos públicos se ve con infantería, caballería y voladores.

## 4. Alcance y zona de peligro

- El alcance es **exacto**: 1 para espada, lanza, hacha, aliento y bestia; 2 para
  tomo, arco, daga y bastón. Un arco no ataca a la casilla de al lado.
- Se puede atacar desde cualquier casilla en la que la unidad pueda acabar, y desde
  la suya.
- **Nada corta el ataque a distancia**, ni el agua (visto en el juego) ni un **muro entero**: en Yawning
  Gulf, un volador con tomo tiene a tiro g5, a la que solo llega desde e5 por encima del muro de f5
  (`web.json`, `golfo-3`). A ese mismo volador el muro sí le corta el paso.
- **Zona de peligro**: todo lo que puede atacar alguna unidad de un equipo, contando
  dónde están ahora las demás. **También cuenta a las que ya actuaron**
  (visto en el juego).
- El juego no pinta de rojo las casillas de los aliados.

## 5. Zona de los Specials de área

Fuente: página de cada Special en la wiki (2026-12-23). El dibujo es un dato del
Special (`special.area`): `t` es el rival atacado y `x`, las demás casillas.

| Zona | Specials |
|---|---|
| `xxtxx` en horizontal | Rising y Blazing Flame |
| La misma, más las 4 esquinas de alrededor | Growing Flame |
| Las 4 esquinas de alrededor | Rising y Blazing Light |
| Rombo a 2 casillas, sin las de al lado | Growing Light |
| 5 en vertical | Rising y Blazing Thunder |
| 7 en vertical y las 2 de los lados | Growing Thunder |
| Cruz: las 4 de al lado | Rising y Blazing Wind, Gift for Magic, Gifted Magic y Gifted Magic II |
| Las 8 de alrededor | Growing Wind y Nine-Sky Strike |
| Según desde dónde se ataca: 3 filas de 3 hacia delante | Crusader's Heir, Holy Knight Glow y Override |

- Las del último grupo **giran** con el ataque y tienen otro dibujo para el ataque en
  diagonal (`straight` y `diagonal`). Las demás son siempre iguales.
- Alcanza a los rivales, nunca a los aliados. El daño: `combate.md` §8.
- **Holy-Knight Glow** deja además Frozen, después del combate, al objetivo y a los rivales que alcanzó la zona. Con Savior lo recibe
  quien protege, que combate en la casilla del objetivo, y no el protegido (página "Savior": no le afecta lo de después del
  combate).
- Comprobado en el juego: el área deja a 1 HP a los que alcanza y no toca a quien protege desde fuera.

## 6. Qué calcula solo el tablero para cada combate

`prepareBattle` (`situation.ts`) monta la situación de `estados.md` §2 y llama a
`runBattle`:

- **Aliados y rivales**: distancia, filas y columnas y separación, vistos por cada uno de
  los dos que combaten. Quien ataca ya está en la casilla desde la que ataca.
- **Lo que llevan**: skills que alcanzan a otros, estados, bonus, penalizaciones, HP, stats,
  Great Talent, si ya actuaron o combatieron, su juego de origen y si llevan anillo.
- **Ally Support**: pareja, rango y ramo (`combate.md` §10).
- **Lo que ya pasó** en el turno y en los anteriores: combates propios y del equipo, y
  aliados caídos.
- **El terreno**: Divine Vein de la casilla y terreno especial a 2 casillas o menos.
  `TODO(verificar)`: los muros no cuentan como "intransitable para quien no vuela".
- **"Ya actuó"**: basta con haber actuado una vez en el turno, aunque la unidad recupere su acción, sea
  por un efecto propio o porque se la devuelva otro (texto oficial; visto en el juego con Jam Session).
- **"Su aliado objetivo"**: la pareja de apoyo o, si no está en el equipo, el que más tiene del
  stat que diga la skill al empezar la batalla. `TODO(verificar)`: si empatan, cuentan todos.
- **Savior**: `combate.md` §11. **Temporada**: `stats.md` §6c.

En los ajustes a mano se pueden corregir además las dos marcas de `HAND_FLAGS`: si una bestia está
transformada (el mapa lo calcula al empezar el turno, §8) y si gastó su efecto de "una vez por mapa".

**Comprobado**: en 43 combates reales, quién rodea a cada uno, a qué distancia y
con qué arma sale igual que en el juego.

## 7. Divine Veins

Fuentes: página "Divine Vein" de la wiki y The Summoning Stone (§8).

- Son de la casilla. **Stone** ayuda al equipo que la puso; las demás perjudican al
  rival. **Una puesta después sustituye siempre a la que hubiera**, sea de quien sea y
  con su propia duración (confirmado por quien juega, 2026-12-25). Lo que sigue es solo para las puestas a la vez: si **dos skills ponen a la vez dos
  distintas en la misma casilla, no queda ninguna, aunque sean del mismo equipo** (texto de las skills y página
  "Divine Vein"; visto en una partida, al empezar el turno 2: la Haze de Camilla y las Icicle y Vert de
  Emblem Corrin, las dos en el rojo, se borran entre sí). **Dos iguales del mismo
  equipo no se borran**: queda una. La de un equipo y la del otro cuentan como distintas aunque sean la misma, y se
  borran (las dos cosas, confirmadas por quien juega, 2026-12-25).
- **A la vez** quiere decir en el mismo momento: al empezar el turno, los dos equipos; después de un combate, todas las
  skills de los dos que pelean (también si son del mismo héroe) y las de los aliados de quien cae (The Human Heart).
  Donde chocan se va también la que hubiera antes. "Después del combate" es justo al acabar el combate; "después de
  actuar", al terminar la acción, tras Canto: es otro momento, y tapa lo del combate (confirmado por quien juega, 2026-12-25).
- The Human Heart, al empezar el turno, va "después de los efectos de inicio de turno": pone su hielo cuando ya están las demás
  Divine Veins, sobre una del rival o en una casilla vacía, pero no si ya hay una de su equipo (texto de la skill).
  Así se ve en el tráiler oficial de Camilla: Of Revelation: su Haze cubre lo que hay a 2 casillas de Ike, menos la casilla de
  Fimbulvetr, que tiene su hielo (`trailer.test.ts`).
- **Cuánto duran**: el número de turnos que dice la skill, contando el actual. "1 turno" =
  hasta que empieza el siguiente; "2 turnos" = ese y el siguiente, también las de un botón Duo o
  Harmonized (confirmado jugando).
- **Dónde no se ponen**: en un muro que no se rompe ni fuera del tablero (página "Divine Vein").
- **"5 casillas en línea centradas en el rival"** (y "las 5 de detrás"): la fila es perpendicular al ataque. Si el ataque es en
  diagonal, la fila también va en diagonal, y la segunda, una casilla más allá en esa diagonal (dibujos de "Flared Mirror", "Fell War
  Tome" y "Blazing Lion"). **Confirmado** en el juego: Roy ataca de `e4` a `f3` y el fuego queda
  en `d1`, `e2`, `f3`, `g4` y `h5`, y detrás en `f1`, `g2` y `h3`; lo demás cae fuera del tablero. Las que tienen una sola fila ponen solo la
  primera. Se pone también en agua, debajo de otras unidades y aunque el rival caiga. **Todo ataque que no sea recto** las pone así, en
  esquina y mirando hacia donde se atacó, aunque no sea una diagonal exacta (de `e8` a `d6`, lo mismo que de `e7`): es una
  lectura, sin ningún caso del juego.
- **Blazing Lion**: si su Special se activó, la pone aunque la unidad caiga en ese combate. Sin activarlo, solo si sobrevive.
- **En el combate**: `estados.md` §1.
- **En el movimiento**, solo a los rivales de quien la puso:

| Divine Vein | Qué hace en el mapa |
|---|---|
| Flame | Entrar cuesta 1 más a los de alcance 2. Al empezar el turno, 7 de daño a quien esté encima, aunque la casilla la pierda entonces |
| Water | Entrar cuesta 1 más a los de alcance 2 |
| Hell | Entrar cuesta 1 más a todos. Al empezar el turno, 10 de daño |
| Green, Vert | No se pueden teletransportar desde ella ni hacia ella |
| Vert | Además, quien activa Canto en ella recibe Canto Control |

- **Ice e Icicle** (hielo) no hacen nada en el combate. Los **rivales** de quien las puso no pasan, no se
  paran en ellas ni se teletransportan a ellas, y las rompen con un golpe desde su alcance, que gasta la
  acción como romper un muro. Los aliados pasan y se quedan encima.
  - No se ponen donde hay un rival ni sobre un muro. El hielo que pone una skill no lo tapan las demás
    Divine Veins de esa misma skill (Emblem Corrin: Icicle a 2 casillas y Vert en las demás).
  - Al romper una **Icicle** queda una Divine Vein (Vert) del mismo equipo; al romper una Ice, nada.

## 8. Efectos de mapa: momentos y orden

Fuentes de §8 a §11: las páginas "Skill interaction", "Galeforce", "Canto", "Cadenza", "Style",
"Assists", "Beast" y la de cada estado, en la wiki; los avisos oficiales del modo; **The Summoning
Stone** (https://thesummoningstone.wordpress.com/the-effects-dictionary/), una guía de la
comunidad, no oficial, y lo visto en el juego. El formato, en `skills.md` §Efectos de mapa.

### Al empezar el turno

En Summoner Duels las dos fases son una, así que lo de "al empezar la fase del jugador", "la fase
enemiga" y "el turno" pasa **todo a la vez, en los dos equipos**, también en el turno 1 (visto en
el juego). Los pasos son:

1. Se van los bonus y los estados positivos, y las Divine Veins que ya cumplieron sus turnos.
2. Se recargan los botones que tocan y se transforman las bestias: quien no tiene aliados al
   lado, o solo bestias y dragones.
3. **Todos los bonus, penalizaciones, estados, curaciones y daños** de los dos equipos. Cada
   condición mira cómo estaba todo **antes** de este paso: nadie ve lo que da otra skill.
4. Lo que dice "después de los efectos de inicio de turno", que ya ve lo anterior.
5. **Todas las Divine Veins** de los dos equipos (confirmado jugando).

- De cada stat cuenta el bonus mayor y la penalización mayor; no se suman. Los cambios del contador de
  Special sí se suman. Si hay empate en "el rival con más Atk" o "los más cercanos", valen todos.
- **False Start** calla lo de "al empezar el turno", pero no lo de "al empezar la fase", ni la
  transformación, ni la recarga de los botones. Si le llega **en ese mismo momento**, solo frena su daño, su
  curación y sus Divine Veins. Si se lo quitan entonces (Odd Recovery), después actúan su daño y su
  curación, y nada más (página "False Start"). **Tampoco frena lo que acaba una acción después de los efectos de inicio de turno**
  (Future-Sighted y parecidas, con lo que va en su mismo bloque, y el estado que se la acaba a quien lo tiene): lo dice la plantilla "EndAction".
  `TODO(verificar)`: si frena lo demás de ese momento (Divine Strength, Sun Sword…); aquí sí.
- **El estado "después de los efectos de inicio de turno, acaba su acción"** (los dos Lyon, Alvíg, Salem) dura hasta su próxima acción: se gasta
  con la que le quita, así que cuesta un turno y no más. `TODO(verificar)`: si se le van a la vez las demás penalizaciones, como al
  actuar; aquí siguen.
- **Inmunidades**: a quien lleva Dew Dragonstone refinada no le llega nunca ningún efecto Penalty, tampoco de stats; con Guardian's Talon,
  ni la unidad ni sus aliados en 3 filas o 3 columnas pueden recibir Feud (texto oficial de las dos). Vale al empezar el turno, con
  asistencias y botones, y después del combate.
- **Tactic** ("si en el equipo hay 2 o menos de ese movimiento") cuenta solo a los que siguen en el tablero: al caer uno puede empezar a
  cumplirse (plantilla "Tactic Passive notes").
- **Thief**: si dos rivales empatan a efectos Bonus, roba al que tiene uno de más arriba en la lista del juego; con los mismos, a los dos (sus notas).
- **El daño y la curación van después de los estados** al empezar el turno y con los botones: Odd Recovery cura a
  quien le quita Deep Wounds. Con una asistencia (Restore+), no (página "Deep Wounds"). `TODO(verificar)`: que cuenten
  también Deep Wounds y En Garde si llegan en ese momento.
- **En Garde** anula el daño de las skills del mapa, el de Divine Vein Flame y el de después de los combates de otros.
- **Grand Strategy**: mientras la unidad lo tenga, sus penalizaciones no se van al actuar. Se van con él (al empezar el
  turno siguiente, o cuando se lo quiten), menos las que le llegaron después de actuar (páginas "Grand Strategy" y "Penalties").
- **Quitar N efectos** ("los dos primeros Bonus") sigue el **orden fijo** de la lista del juego, no el
  de llegada: `estados.md` §6. No quita los que llegan a la vez.
- **Great Talent** no es un efecto Bonus: no se neutraliza ni se comparte. Cada skill tiene su
  tope, y no baja lo que ya hubiera. Sacaen Hunter tiene dos: +24 para quien la lleva y +12 para los demás, derrote quien derrote.
- **Bonus protegidos** (Awakening Voice): a la unidad y a sus aliados a 3 casillas, los rivales no les pueden neutralizar los
  Bonus con lo que actúa al empezar el turno, justo después o con un botón (Divine Deceit, Thief, los de Freyja y Thórr).
  Copiarlos sí se puede, y también lo que pasa en el combate o después. `TODO(verificar)`: que Sun Sword, que los convierte en
  penalizaciones, siga valiendo.

**En los modos con fases separadas** (Arena, Aether Raids…) cada equipo tiene su inicio de turno. Solo lo usa la calculadora, con
«Start player phase» y «Start enemy phase» (`src/ui/calculator/phases.ts`):

- **"Al empezar el turno" es solo al empezar la fase propia**; "al inicio de la fase del jugador o enemiga", en las dos. Lo dicen los
  textos del juego: once skills actúan "al empezar el turno, y al empezar la fase enemiga (excepto en Summoner Duels)" (Quicken
  Null, Blue Lion Reign…). Las bestias se transforman al empezar su fase.
- **Los bonus duran hasta que vuelve a empezar la fase de quien los tiene, y las penalizaciones, hasta que actúa** (páginas
  "Bonuses", "Penalties" y "Status effects"; la guía oficial de estados dice lo mismo de las penalizaciones). Por eso, desde el turno 2, el enemigo conserva
  en la fase del jugador lo que recibió en la suya; en el turno 1 no ha tenido ninguna. Comprobado con
  combates de arena del juego.
- **"Al empezar la fase enemiga"** (Piercing Glare, Veteran's Axe…) es la fase del otro equipo: actúa en quien va a ser atacado.
- Lo que solo pasa al defender en Aether Raids (transformarse en la primera fase enemiga, Divine Veins) no está.

### Los demás momentos

- **Alcance de una asistencia**: 1 casilla, salvo las que dicen otro (`assist-range`: 2 en Physic, Ice Lock, Guardian y
  Songful Essence; 3 en Foul Play). Es la columna de alcance de la tabla de la wiki, y una prueba compara todas.
- **Asistencia**: cuando los dos ya están en su sitio. Las cantidades ("50 % del Atk") y la
  comparación de stats de **Great Talent** (Instruct 4) cuentan las penalizaciones que aún tiene
  quien asiste; después se le quitan. Visto en una partida: Leonie, con 62 de Atk por una
  penalización de 7, no da Great Talent de Atk a Dimitri, que tiene 75 (sin ella serían 69 y sí).
- **Después de actuar**: al terminar la acción y tras Canto, desde la casilla donde acabó.
- **Después del combate** que inicia la unidad: cuando ya se movió quien tenía que moverse. Así,
  Raging Storm II cuenta a los aliados desde la casilla nueva.
- **Al caer un aliado**: en cuanto cae. **Al pulsar un botón**: §11.
- **Después del combate o de la asistencia de un aliado**: con todos ya en su sitio. A quién vale se mira
  donde estaba ese aliado al combatir o asistir. `TODO(verificar)`: que valga también con Cadenza.
- **Después de la acción de un aliado** (Philanderer): al terminar del todo la acción de otro, con Canto incluido y lo que venga
  después. `TODO(verificar)`: que "a 3 casillas o menos" se mida donde acabó, y que cuente también si ese aliado puede volver a actuar.
- **Se cambian los HP** (Reciprocal Aid): cada uno, sin pasar de su máximo. Con Deep Wounds no sube, y el otro baja igual (plantilla de la
  skill). `TODO(verificar)`: Sacrifice y Maiden's Solace con Deep Wounds en el aliado; aquí quien asiste no pierde HP.
- **Rehabilitate** cura 7 + (HP máximos del aliado − 2 × sus HP actuales), y nunca menos de 7. **Rehabilitate+**, el
  50 % del Atk − 10 (mínimo 7) más esa misma resta si sale positiva (páginas "Rehabilitate" y "Rehabilitate+",
  2026-12-23).

### Cuántas veces
- **Una vez por turno** y **una vez por mapa**: por unidad o por equipo, según el texto.
- **"No se activa durante 2 turnos"**: el turno en que se usa ya cuenta. Usado en el turno 1, no está en el 2 y vuelve
  en el 3. **Confirmado** en el juego (Style de Vengeful Desire), que enseña entre los
  estados de la unidad los turnos que faltan, 2 al usarlo y 1 en el turno siguiente. `TODO(verificar)` en las skills que
  se activan solas, como la otra acción de Quietus Gullveig: la guía de Game8 dice "cada tres turnos".
- **"Una vez por turno" en el combate** (confirmado jugando): el efecto puede actuar en cualquier combate del turno,
  ataque o defienda, mientras no lo haya hecho ya; si en uno no se cumple lo que pide, no se gasta. El de Supreme Astra
  se gasta cuando se activa el Special. Solo es "el primer combate del turno" si el texto lo dice así (Fallen Star).
  **Para todo el equipo**: el tope de 1 del estado Goddess of Fate protege a uno solo por turno, y no se gasta si el rival no llega a atacar.
  Hirsute Lance e Invincible Sister dicen "en la fase del jugador y en la enemiga": también es una vez en todo el turno, porque
  aquí las dos fases son una (confirmado jugando).
- **Una vez por mapa**: Sacrifice Staff (Maria: Ritual Sacrifice), como dice su texto (confirmado jugando).
- **Dentro del combate** (Emblem Roy, All for One, Hirsute Lance): el mapa le dice a `runBattle` lo que
  cada unidad ya gastó, y `runBattle` devuelve lo que se usó. Sobrevivir con 1 HP solo se gasta si hizo
  falta. Si el efecto alcanza a los aliados, la cuenta es de quien lleva la skill. `TODO(verificar)` esto último.
- El botón de Fir reactiva los límites de su Special; el de Baldr (Eternal Shimmer), los de su arma, y el de
  Kurt, el Style de su arma.

- **Sobrevivir con 1 HP para los aliados** (Godly Infusions): "una vez por mapa" en total, contada en quien lleva la skill.
- **"Una vez por turno" y las dos opciones de un texto**: cada efecto lleva su cuenta. Philanderer da "otra acción" por dos sitios
  (tras su Canto y tras la acción de un aliado con Bonded), y se cuentan aparte.
- **Dos veces por turno**: Share Spoils+, si alguien del equipo lleva Fight and Flight.
- **Curaciones que no se suman**: dos Live to Serve (en B y en el sello) valen lo que la mayor; con Martyr sí se suman (página "Skill
  interaction"). Heavenly Light no cura a la unidad ni al aliado que curó (sus notas).
- **Sin otra acción, tampoco lo que va con ella**: si a una skill ya no le quedan usos, no reactiva Canto ni da lo demás de ese mismo
  efecto. Perform no tiene límite por turno: se quita al usarlo y, si se lo vuelven a dar, vale otra vez (página "Perform").

### Foresight Snare
- Si el equipo aún no ha iniciado ningún combate en el turno y ataca a quien tiene este estado, **no hay
  combate**: la unidad pierde su acción en la casilla desde la que atacaba y se queda con Isolation y
  Counterattacks Disrupted. El estado se quita de todo el equipo atacado.
- Se mira a quien se ataca, antes que Savior. **Null Foresight Snare** lo evita.
- `TODO(verificar)`: que la unidad pierda las penalizaciones que traía, como al acabar cualquier acción.

### Robar los Bonus (Essence Drain)
- Después de un combate que inicia la unidad, el rival y los que estén a 2 casillas de él pierden sus
  efectos Bonus, y los reciben la unidad y sus aliados con Essence Drain. Los bonus que Panic tiene invertidos ni se quitan
  ni se dan (plantillas "Bonus effect removal" y "CopyBonus"); con Null Panic no están invertidos, así que sí. Lo mismo vale para todo lo que
  quita, copia o convierte bonus.
- Si el rival tiene **Dosage** o **Drain Cancel**, no se roba nada y la unidad pierde los suyos.

## 9. Lo que cambia el movimiento

- **Casillas de más** (Movilidad +1, Gallop +2): vale la mayor, no se suman. **Gravity** manda sobre
  ellas y deja 1. **Stall** deja 1 solo si la unidad tenía "1 casilla de más";
  con Gallop (2 de más) no hace nada: lo dice la wiki y se ve en el juego.
- **Bulwark**: se puede entrar en sus casillas, pero no seguir. Cuentan las que están a tantas de
  distancia como **el alcance de quien se mueve**: a Chrom (alcance 2) lo para a 2 casillas; a Sigurd y
  Dimitri (alcance 1), a 1. Visto en el juego. Las skills que solo frenan en
  las casillas de al lado (Obstruct) usan la misma pieza. **Con un Style de alcance 2 o 3**, Bulwark frena a esa distancia y Obstruct sigue
  frenando solo al lado: lo dice el texto de cada Style (menos los de Wind Sword y Echo, que no lo mencionan).
- **Teletransportes**: junto a un aliado (Air Orders, Wings of Mercy), junto a quien guía a los demás
  (Time's Gate) o en línea recta (Charge). Llegan aunque haya rivales en medio.
  - **Warp Bubble** los impide a 4 casillas o menos. Las Divine Veins Green y Vert, en sus casillas.
  - **Pass** se salta lo que frena el paso y lo que impide teletransportarse; True Charge, también.
  - El juego pinta en celeste las casillas a las que solo se llega así.
  - **Charge** se para en agua y montañas, salvo con Leap, y ante los rivales, salvo con Pass (plantillas de Charge y True Charge).
- **Emblem Celica**: por cada rival a 5 casillas o menos, puede ir a la casilla más cercana desde la que lo
  alcanza. Si está ocupada no se busca otra más lejos, como con Inevitable Death.
- **Inevitable Death** (`lure`): los rivales a 5 casillas o menos de quien lo sufre pueden ir a la casilla más cercana a ellos desde la que lo
  alcanzan, sin que nada lo frene. **Visto en el juego** (tráiler oficial "Mythic Fimbulvetr & Chosen Líf", 1:47, 2:35, 3:02 y 3:20;
  `trailers.json`, "lif-warp"): las casillas en azul son las mismas que da el motor. A 3:02 se ve además que, si las más cercanas
  están ocupadas, no se ofrece otra más lejos.
- **Junto a cada rival** (`approach`): igual que Emblem Celica; hay skills que solo miran a los rivales que ya combatieron en el
  turno. **Junto al terreno** (`warp-terrain`): a una casilla con un aliado, una Divine Vein o que frene, o cerca de
  ella. `TODO(verificar)`: que "frena" sea bosque y trinchera, también para quien vuela.
- **Guiar "al activarse Canto"**: solo entonces, y sin límite de distancia.
- **Pathfinder**: los aliados pasan por la casilla de quien lo tiene sin gastar movimiento. **Schism** lo anula.
- **Leap** (Brio y Black Eagle Claw; página "Leap"): la unidad pasa por encima de una casilla que solo pisan los voladores (agua,
  montaña), sin quedarse en ella y sin cruzar dos seguidas. No vale con muros ni con hielo. Entrar en ella cuesta 1, como a un volador, y salir,
  lo de siempre: visto en el juego con Edelgard y dos montañas (`trailers.json`, `moves`). `TODO(verificar)`: que la caballería cruce así un bosque.
- **Comprobado**: 24 movimientos reales salen iguales, 4 de ellos con Bulwark o Air Orders.

## 10. Canto, otra acción, Cadenza y Styles

### Canto
- Se activa después de atacar, asistir o romper un muro, no por solo moverse. **Una vez por turno**, y
  si hay varios vale **el que da más casillas**.
- "Rem." = las casillas que no gastó, contando el rodeo que obligue a dar Bulwark; "Dist." = las que se movió. Con Gravity valen 1, y con Stall también si la unidad tenía Movilidad +1.
- **Sin moverse antes** (confirmado jugando): el de casillas fijas y el "Rem." sirven igual, con el tope que diga la skill. El
  "Dist." sin "+1" se queda en 0, y **la acción acaba ahí**. Lo mismo pasa con Canto Control a alcance 2 o si no hay a dónde
  teletransportarse.
- **Canto Control**: con alcance 1 deja 1 casilla; con alcance 2, ninguna. Con Salvage, una más.
- Un teletransporte en Canto no llega más lejos que las casillas de Canto. `TODO(verificar)`: que
  tampoco pase del movimiento normal de la unidad.
- Si algo da otra acción a la unidad, Canto espera a esa otra acción.
- **Canto que teletransporta**: junto a un aliado, a la casilla de la que salió la unidad o dentro de un cuadro
  a su alrededor. No gasta casillas y lo frena lo mismo que a un teletransporte. `TODO(verificar)`: con un Canto de
  cada clase, aquí valen los dos.
- **Asistencias con Canto**: al llegar a su casilla, la unidad puede mover a un aliado (Reposition, Swap, Smite…). No
  cuenta como usar una asistencia.
- **Sing/Dance con Canto** (Icy Fimbulvetr refinada, y Requiem Prayer con el Canto de otra skill): lo mismo, pero da otra acción a un aliado, una vez por turno. `TODO(verificar)`: que
  valgan las reglas de Sing (que ya haya actuado y no lleve Sing ni Dance); el texto no lo dice.
- **Canto Curb**: deja Canto Control a los rivales que activan Canto cerca.

### Otra acción
- La unidad vuelve a poder actuar, pero gasta otra de las 6 del equipo y primero juega el rival.
- **Emblem Edelgard** anula las demás skills que dan otra acción a quien lleva el anillo; no los estados
  (Perform) ni lo que le den otros, ni las que llegan por haber usado una asistencia (Dragon's Twirl, Blue Lion Reign; plantilla
  "Galeforce notes"). Con la acción que anula se va también lo que hiciera a la vez.
- Si se activan varias a la vez **solo cuenta una**, en este orden (plantilla "Galeforce notes"): Cadenza → Style → Share Spoils →
  Share Spoils+ → las que tienen prioridad → las de skills → la del Special (Galeforce) → las de "después
  de Canto" (Light Eternal), y al final Perform. Las que no se usaron siguen disponibles, salvo las que dicen que
  se gastan igual. **A la que no sale tampoco le cuenta lo que hace a la vez** (Gravity, Isolation) ni gasta su "una vez por turno" o su descanso:
  "se tratan como si no se hubieran activado" (texto de Future and Past). Así Gullveig: Hidden in Time puede actuar tres veces en un turno, nadie pierde Perform si
  la acción la dio otra skill, y Glaðsbók y sus parecidas guardan su vez si el aliado ya tenía la suya.
- **Lone Wolf** y las que son como ella, "sin combatir", van antes que Canto (su texto). Solo se nota al romper un muro: Canto queda para la acción siguiente.
- **Specials que actúan después del combate** (Galeforce, Galeforce Mist, los dos Njörun's Zeal y Requiem Dance; plantilla "Galeforce notes",
  leída el 2026-12-27). Se activan si, después de un combate que inició la unidad, su contador está a 0, contando ya lo que lo cambia tras el combate
  (Prof's Guidance, Pulse Smog…). **El contador solo vuelve al máximo si la acción la da el Special**: si la da antes otra skill, o ya se usó en ese turno,
  sigue a 0 y sirve en el combate siguiente. Requiem Dance igual, si hay un solo aliado con más HP al que dársela. No cuentan como "se activó antes o
  durante el combate". La Gravity de Njörun's Zeal y la de Requiem Dance (al aliado) llegan con esa acción (`slows`).
  **Visto en el juego** con Njörun's Zeal (video oficial de Leif: Unifier of Thracia, https://www.youtube.com/watch?v=BalXKRYXWO4, 1:57 a 2:25): acaba el combate con el
  contador a 0, llega el daño de después, puede volver a actuar, el contador está otra vez en 3 y solo mueve 1 casilla. **Y con Galeforce** (tráiler de Nerþuz: God of the Land,
  https://www.youtube.com/watch?v=A1q-_WVkTLw, 0:24 a 1:17): la segunda vez que llega a 0 en el turno no recibe otra acción, el contador se queda en 0 y le sale su Canto.
  `TODO(verificar)`: que tampoco valgan para otras skills que dicen "si activó su Special" después del combate.
- **Perform**: después de actuar, si ningún otro efecto le dio ya otra acción. Se quita de todo su
  equipo.

- **Que un rival acabe la acción de alguien** (Time's Grip): solo a quien aún no ha actuado. **Firm Canto Curb** lo impide a
  la unidad y a sus aliados a 3 casillas, y tampoco les llega el estado que la acaba en su próximo turno.

### Cadenza
- Otro combate dentro de la misma acción, **una vez por turno y equipo**. Va después de los efectos de
  después del combate y de quitar las penalizaciones, y antes de Canto.
- También las que dicen "up to twice per turn" (Moving Shadow, Full-Bloom Scroll, Crusader's Heir): en los demás modos son dos; en Summoner Duels, siempre una.
- **Crusader's Heir**: llega a la zona de su Special de área, puesta como en el combate de antes (tres filas de tres hacia delante), aunque otro protegiera al
  rival con Savior. Comprobado con el juego.
- Sin Special de área, sin Style y sin movimientos de después del combate.
- **Canto llega después**: mientras se puede usar Cadenza no hay casillas de Canto. Se activa al usarla o al terminarla sin atacar
  («End Cadenza» en el juego). Comprobado con el juego.
- **Decisive Strike 4** solo la da contra rivales que ya combatieron en este mapa, en cualquier turno, o a los que alcanzó un Special
  de área en este turno, lo activara quien lo activara (`foughtOnly`). El objetivo del combate siempre cuenta: acaba de combatir.
  Comprobado con el tráiler oficial de Camilla: Of Revelation (`trailer.test.ts`).
- Si no hay ningún rival a su alcance, no se activa: la acción pasa directamente a Canto y el equipo conserva la Cadenza del turno.

### Styles
- Se elige al atacar. Cada uno dice a qué distancia ataca, desde qué turno sirve y cuántos turnos
  descansa. Sin movimientos de después del combate **si el Style cambia el alcance**: los que no lo cambian (Truth Seeker, Isaach's Brand,
  Lionheart Axe, Godly Devices, Godly Infusions, Masterful Aura, Oath Dagger y Light Eternal) no lo dicen en su texto. El Special de área solo lo impiden los que atacan de lejos sin moverse
  (`combate.md` §8).
- **Emblem Lyn**: solo con alcance 2 y desde el turno 2; a 5 casillas o menos, en sus 3 filas o 3 columnas, sin
  moverse antes, y descansa 2 turnos (el del uso cuenta: del 2 al 4). A su Canto (Rem.) no le queda movimiento; los demás Canto no cambian (visto en el juego
  con Yours to Climb y un Canto por distancia: `trailers.json`, "azura-canto-2").
- **Styles de asistencia**: se eligen al asistir, no al atacar.
  - **Yours to Climb**: su asistencia llega a 5 casillas, dentro de sus 3 filas o 3 columnas, si la unidad no se mueve. Una vez por turno, sin
    descanso. A su Canto (Rem.) no le queda movimiento.
  - **Song of Angels** (Improviso): además de lo normal, el aliado de al lado con más HP que ya actuó recibe otra acción. No vale
    para quien lleva Sing o Dance, y si empatan a HP no la recibe nadie. Si la dio, el Style descansa 2 turnos, y mientras descansa la
    unidad no recupera su propia acción con Improviso; en la acción en que lo usa, sí.
- **Alcance 2** (estado): lo usan los de alcance 1, no sirve contra quien está al lado ni si la unidad
  tiene otro Style, y se pierde al usarlo.
- **Dos Styles a la vez**: no se puede usar ninguno, salvo que uno ceda. El de un arma Arcane (Dessert, Lantern, Nin-Axe y Silverhail) cede ante el
  de otra de sus skills, pero no ante un estado (texto oficial de las cuatro).

## 11. Asistencias y botones

### Asistencias
- **Movimientos**: Swap, Reposition, Draw Back, Pivot, Shove y Smite. Solo se pueden usar si los dos
  acaban en casillas libres que puedan pisar. Smite empuja 1 si la segunda está ocupada.
- **Isolation** impide darlas y recibirlas.
- **Sing, Dance y parecidas**: solo sobre un aliado que ya actuó y que no lleve otra igual. El anillo de
  Byleth cuenta como llevarla. **Sobre quien aún puede actuar no sale ni la opción**, salvo en las que dicen qué le
  hacen: Yours to Climb e Improviso le dan Perform (confirmado jugando).
- **Harsh Command y Harsh Command+** no se pueden usar sobre un aliado sin nada que quitar; los bonus que Panic tiene invertidos no cuentan (página
  "Harsh Command"). `TODO(verificar)`: si la regla es de todas las asistencias (un Rally que no sube nada, curar a quien está al máximo); aquí esas
  sí se pueden usar.
- **Conquering Fate** es un Reposition que además intercambia los efectos Bonus de los dos, también los de
  stats que Panic no tenga invertidos.
- **Bastones**: curar baja 1 el contador del Special. Si estaba listo y es de los que actúan al curar (Balm),
  se activa y vuelve al máximo. Lo primero se ha visto en el juego. `TODO(verificar)`: que esa misma
  curación no lo cargue ya otra vez.

### Botones Duo y Harmonized (`data/buttons.json`)
- Gastan una de las 6 acciones, y cada equipo usa **uno por turno** (aviso oficial). La unidad puede
  actuar después.
- Se usan una vez por partida, salvo los que se recargan: en los turnos impares o cada tres turnos
  (1 y 4).
- Mientras la unidad pueda usar un Style y no haya actuado, el botón no sale.
- **Están los 105** (62 Duo y 43 Harmonized; textos de las tablas `DuoHero` y `HarmonizedHero`, consultadas
  el 2027-01-01). Con el juego solo están comprobados unos pocos.
- **Algunos piden algo** para usarse, casi siempre que la unidad ya haya combatido en el turno. La pantalla
  dice por qué no se puede.
- **"El aliado con más HP de los que ya actuaron"**: si empatan, nadie. Si no hay ninguno, la unidad misma
  cuando el texto lo dice.
- **Sigurd (Destined Duo)**: los aliados de al lado pasan todos a la vez al lado contrario. Quien no cabe
  se queda: con un aliado a cada lado no se mueve ninguno. Si nadie puede moverse, el botón no se puede usar
  (confirmado jugando).
