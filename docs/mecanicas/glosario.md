# Glosario de estados y términos

Las descripciones propias del catálogo (`data/catalog/descriptions/`) nombran
estos estados sin repetir su definición. Definiciones escritas con nuestras
palabras a partir de la wiki (feheroes.fandom.com, consultada el 2026-12-18 y el 2026-12-19).
Los nombres quedan en inglés, como en el juego y en la wiki.

## Convenciones de las descripciones

- **"En combate"**: solo mientras dura el combate; no cambia los stats del mapa.
- **"A N casillas o menos"**: distancia en casillas (sin diagonales), como en el juego.
- **"En línea recta"**: en las cuatro direcciones (arriba, abajo, izquierda, derecha).
- **"Dentro de las 3 filas o 3 columnas centradas en la unidad"**: la cruz de
  3 casillas de ancho que pasa por la unidad, en todo el largo del mapa.
- **"Primer ataque"**: el primer golpe; si la unidad ataca dos veces (Brave y
  similares), los dos primeros golpes.
- **"Ataques seguidos"** (Urvan, Deflect): desde el segundo golpe que la unidad
  recibe sin un contraataque suyo en medio.
- **"Daño extra"**: se suma después de restar la Def/Res, así que no lo frena
  la defensa, pero sí las reducciones de daño (`combate.md` §3).
- **"Carga de Special ±X"** (por ataque): cuánto baja el contador de Special
  con cada golpe dado o recibido. **"El contador baja / sube X"**: cambio
  directo del contador.
- **"No aplica a Specials de área"**: el efecto no cuenta para el daño de un
  Special que se activa antes del combate (Blazing, Rising, Growing…).
- **"Reducciones de daño en % que no vienen de un Special"**: las que dan armas,
  skills A/B/C, etc. Varios Specials las anulan o las reducen a la mitad.
  Al reducirlas a la mitad, el % que queda se redondea hacia arriba (45 % →
  23 %; nunca quedan decimales; `combate.md` §3).
- **"Anula la carga +X del rival y la −X propia"** (Tempo): esos efectos de
  carga no cuentan; el resto se compensa como siempre (`combate.md` §8).
- **"Al empezar el combate"** (daño o curación): después del Special de área
  y antes del primer golpe; ese daño nunca deja en 0 HP (`combate.md` §3).
- **"Sobrevive con 1 HP"** sin ser Special: una vez por combate, antes que
  Miracle y sin gastar su contador (`combate.md` §8).
- **"Mientras el Special está listo o tras activarse"**: golpes en los que
  el contador está en 0 o el Special ya se activó en ese combate.
- **"Rival más cercano"**: el o los rivales a menor distancia de la unidad
  (si hay empate, todos).

## Efectos Bonus y Penalty

- **Bonus**: todo efecto que dura "1 turno" o "ese turno" (bonus de Rally o
  Hone y estados positivos, como movimiento extra o Dominance).
- **Penalty**: todo efecto que dura "hasta la próxima acción" del rival
  (penalizaciones de Panic o Threaten y estados negativos, como no poder
  contraatacar, movimiento limitado, Guard o los efectos tipo Triangle Adept).
- Muchas skills cuentan "efectos Bonus/Penalty sin contar bonus/penalizaciones
  de stats": cuentan estados, no los +X a stats.

## Estados positivos

- **Anathema**: en combate, los rivales a 3 casillas o menos de la unidad
  tienen Spd/Def/Res −4.
- **Assign Decoy** (ese turno): si un rival con el mismo alcance que la unidad
  inicia combate contra un aliado a 2 casillas o menos de ella, la unidad activa
  Savior. Solo funciona si no tiene equipada otra skill que active Savior.
- **Assign Decoy Twin**: lo mismo que Assign Decoy, pero tampoco funciona si la
  unidad tiene varios estados que activan Savior. Además, si un rival con su
  mismo alcance inicia combate, las reducciones de daño en % de su Special que
  solo pueden activarse una vez por combate pueden activarse dos veces. Esto no
  vale para el refuerzo de Engage, y solo cuenta el valor más alto.
- **Atk/Spd/Def/Res Liberate**: bonus en combate a ese stat = número de efectos
  Bonus activos en la unidad (sin contar bonus de stats) + 4, máximo 8.
- **Bonded**: estado de 1 turno que activa efectos de ciertas skills.
- **Bonus Doubler** (1 turno): en combate, cada stat gana un bonus igual al
  bonus que ya tiene. Cada stat se calcula por separado.
- **Cancel Affinity** (1 turno): si la unidad tiene desventaja de triángulo, la
  ventaja de triángulo que el rival obtiene de sus skills se invierte. La que
  da la propia unidad sigue igual.
  `TODO(verificar)`: ver la nota de Cancel Affinity en combate.md §5.
- **Change of Fate**: activa Canto (2). En combate, Atk/Spd/Def/Res +5 y daño
  extra = 3 × (efectos Bonus + efectos Penalty activos en la unidad, sin contar
  bonus ni penalizaciones de stats), con máximo 15. El daño extra también se
  aplica a los Specials de área.
- **Charge**: puede moverse hasta 3 casillas en línea recta (no atraviesa
  rivales, terreno bloqueado ni efectos tipo Obstruct; cuenta como teletransporte).
- **Coax**: estado sin efecto propio. Sirve para que se activen efectos de
  ciertas skills.
- **Collapsed Star**: si es el primer combate de ese turno que un rival inicia
  contra la unidad, el primer ataque del rival hace como máximo 1 de daño.
- **Creation Pulse** (1 turno): si el ataque de la unidad puede activar su
  Special, el contador de Special baja X antes de su primer ataque. X = efectos
  Penalty activos en el rival, sin contar penalizaciones de stats, máximo 2.
- **Dark Emblem**: Atk/Spd/Def/Res +5 en combate.
- **Deep Star** (1 turno): si es el primer combate de ese turno que un rival
  inicia contra la unidad, el primer ataque del rival hace 80 % menos de daño.
- **Desperation** (1 turno): si la unidad inicia combate, hace su ataque doble
  antes del contraataque del rival.
- **Divine Nectar**: anula Deep Wounds en combate. Recupera 20 HP al empezar el
  combate, después de los efectos que hacen daño en ese momento; solo cuenta el
  valor más alto. Si es su primer combate de ese turno, sea iniciado por el
  rival o por ella, los ataques del rival hacen 10 menos de daño (salvo
  Specials de área).
- **Divinely Inspiring**: Atk/Spd/Def/Res + X × 3 en combate, el contador de
  Special baja X antes del primer ataque del rival y recupera X × 4 HP cada
  vez que hace daño (X = aliados con este estado a 3 casillas o menos, sin
  contarse, máximo 2).
- **Dodge**: si su Spd supera la del rival, reduce el daño en combate y de
  Specials de área (salvo los de Røkkr) un % = diferencia × 4, máximo 40 %.
- **Dominance** (1 turno): daño extra = suma de las penalizaciones del rival.
- **Dosage**: Atk/Spd/Def/Res +5 en combate y recupera 10 HP después del
  combate. Si un rival intenta copiarle y anularle sus efectos Bonus (como hace
  Essence Drain), no lo consigue con la unidad ni con los demás objetivos, y en
  cambio pierde sus propios Bonus. No pierde los que recibe en ese mismo
  momento.
- **Draconic Hex** (1 turno): en combate, el rival tiene Atk/Spd/Def/Res −5 y
  una penalización extra en cada uno de esos stats = 5 − la penalización que ya
  tiene, mínimo 0. Cada stat se calcula por separado.
- **Drain Cancel**: Atk/Spd/Def/Res +4 en combate; además, si un rival intenta
  copiar y anular sus efectos Bonus (como Essence Drain), se impide y se anulan
  los Bonus de ese rival.
- **Dual Strike** (ese turno; no se acumula): si la unidad inicia combate
  estando al lado de otro aliado con Dual Strike, ataca dos veces.
- **Empathy**: Atk/Spd/Def/Res + número de tipos distintos de efectos Bonus y
  Penalty (sin contar los de stats) activos en los dos equipos, máximo 7.
- **En Garde**: anula el daño fuera de combate, como el de Poison Strike o el de
  estructuras como Bolt Tower. No anula el daño de los Specials de área.
- **Essence Drain**: después de un combate en que atacó, la unidad y los
  aliados con Essence Drain reciben los efectos Bonus del objetivo y de los
  rivales a 2 casillas o menos de él, y esos rivales los pierden (salvo los que
  reciben en ese mismo momento). Si derrotó al rival, la unidad y esos aliados
  recuperan 10 HP.
- **Fallen Star** (1 turno): en el primer combate de la unidad en la fase de
  jugador y en el primero en la fase enemiga, el primer ataque del rival hace
  80 % menos de daño.
- **Fell Spirit** (1 turno): en combate, el rival tiene Atk/Spd/Def/Res −4; se
  anula lo que impide contraatacar a la unidad; las reducciones de daño en %
  de su Special que solo pueden activarse una vez por combate pueden activarse
  dos veces; con Engage, el rival tiene otro −2 en todo.
- **Fire Emblem**: anula la efectividad contra todos los tipos de movimiento;
  en combate, cada stat tiene un bonus igual al mayor bonus de ese stat entre
  la unidad y los aliados a 2 casillas o menos, y el primer ataque del rival
  hace 10 menos de daño.
- **Foresight Snare**: si un rival inicia el primer combate del turno (la fase
  de jugador y la enemiga cuentan aparte), se cancela su ataque y termina su
  acción. Además recibe Isolation y queda sin poder contraatacar hasta su
  próxima acción, y el equipo pierde Foresight Snare. Se resuelve después de
  las trampas de Aether Raids y antes de Savior. No se activa en Pawns of Loki.
- **Fringe Bonus** (1 turno): en combate, cada stat tiene un bonus igual al
  mayor bonus de ese stat entre la unidad y los aliados a 2 casillas o menos.
  Cada stat se calcula por separado.
- **Future Witness**: activa Canto (2). En combate, Atk/Spd/Def/Res +5 y el
  primer ataque del rival hace 7 menos de daño. Si la unidad inicia combate y
  el ataque del rival puede activar su Special, el contador de Special del
  rival sube 1 antes de su primer ataque, sin pasar de su máximo.
- **Gallop**: puede moverse 2 casillas más (ese turno; no se acumula).
- **Goddess of Fate**: en combate, Atk/Spd/Def/Res +5 y el primer ataque del
  rival hace como máximo 1 de daño. Esa reducción solo se aplica una vez en la
  fase de jugador y una vez en la enemiga, contando todo el mapa, y solo cuando
  la unidad recibe el ataque en combate.
- **Grand Strategy** (1 turno): en combate, cada stat gana un bonus = su
  penalización actual × 2. Por ejemplo, con Atk −7 gana +14, así que queda en
  +7 neto. Cada stat se calcula por separado. Mientras dure, los efectos
  negativos de la unidad que duran "hasta su próxima acción" no se quitan hasta
  que se anule Grand Strategy.
- **Great Talent +X**: suma X a los stats indicados hasta el final de la
  batalla (no es un efecto Bonus; cada skill tiene su propio máximo y ningún
  stat pasa de 99).
- **Hexblade** (1 turno): calcula el daño con la menor entre la Def y la Res
  del rival, también con Specials de área.
- **Imbue** (1 turno): en combate, el efecto de Deep Wounds sobre la unidad se
  reduce a la mitad. Además recupera el 40 % de su HP máximo al empezar el
  combate, después de los efectos que hacen daño en ese momento; solo cuenta el
  valor más alto.
- **Incited** (ese turno): si la unidad inicia combate, Atk/Spd/Def/Res + la
  distancia entre su casilla de salida y la de llegada, máximo 3.
- **Laws of Sacae**: en combate, Atk/Spd/Def/Res + X × 2, X × 3 de daño extra y
  X × 3 menos de daño recibido, todo salvo Specials de área. X = aliados del
  mapa con Laws of Sacae, contando la unidad, máximo 3. Si la unidad inicia
  combate, después del combate el objetivo y los rivales a 2 casillas o menos
  de él reciben Share Spoils+ hasta su próxima acción.
- **Leap**: puede pasar por casillas que normalmente no puede atravesar pero
  que sí pueden atravesar los voladores, siempre que no sean contiguas.
- **Magic Twin Save**: si un rival mágico, de bastón o dragón inicia combate
  contra un aliado a 2 casillas o menos, la unidad se interpone (Savior), salvo
  que tenga otra skill de Savior. Contra esos rivales, anula sus efectos de
  "calcular el daño con la menor entre Def y Res" y deja que sus reducciones
  de Special de una vez por combate se activen dos veces.
- **Null Follow-Up**: si su Spd supera la del rival, anula lo que garantiza el
  ataque doble del rival y lo que impide el suyo.
- **Null Foresight Snare**: anula la Foresight Snare del rival.
- **Null Panic**: si tiene Panic, anula su efecto (el estado Panic sigue
  activo y cuenta como Penalty).
- **Null Undefended**: anula el estado Undefended. No anula otros efectos
  parecidos, como "en combate, los Savior de los rivales no se activan".
- **P Save**: activa Savior cuando un rival de espada, lanza, hacha, arco,
  daga o bestia inicia combate.
- **Paranoia**: si al empezar el combate su HP es ≤ 99 %, tiene Atk +5 en
  combate y, si inicia combate, hace su ataque doble antes del siguiente ataque
  del rival. Con la misma condición de HP, si el rival inicia combate y tiene su
  mismo alcance o 3 o más efectos Penalty (sin contar penalizaciones de stats),
  la unidad contraataca antes del primer ataque del rival. Esto no se aplica
  cuando se activa su Savior.
- **Pathfinder**: cuando un aliado pasa por su casilla, cuenta 0 de movimiento.
- **Perform**: después de actuar (y de Canto), puede actuar otra vez y recupera
  Canto; al activarse se quita Perform al resto del equipo; no se da a unidades
  con Sing o Dance.
- **Physical Twin Save**: versión física de Magic Twin Save. Si un rival de
  espada, lanza, hacha, arco, daga o bestia inicia combate contra un aliado a 2
  casillas o menos, la unidad activa Savior. No funciona si tiene otra skill de
  Savior ni si tiene varios estados que lo activan. Contra el daño de esas
  armas, anula los efectos del rival de "calcular el daño con la menor entre
  Def y Res" (también en Specials de área). Además, las reducciones de daño en %
  del Special de la unidad que solo pueden activarse una vez por combate pueden
  activarse dos veces. Esto no vale para el refuerzo de Engage, y solo cuenta el
  valor más alto.
- **Preempt Pulse**: el contador de Special baja 1 antes del primer ataque de
  la unidad en combate.
- **Prof's Guidance Skill**: SP doble tras combates y Assists; en combate,
  Atk/Spd/Def/Res +5, +7 de daño, −7 al daño recibido (salvo Specials de área)
  y el contador de Special baja 1 después del combate.
- **Pulse Follow**: el contador de Special baja 2 antes del primer ataque doble
  de la unidad en combate.
- **Radiant Hero**: puede contraatacar a cualquier distancia; en combate,
  Atk/Spd/Def/Res +5, el primer ataque del rival hace 10 menos de daño y, al
  activar su Special, hace daño extra = su cooldown máximo de Special × 4
  (salvo Specials de área).
- **Rally Spectrum** (ese turno): Atk/Spd/Def/Res +5 en combate. Si el ataque
  de la unidad puede activar su Special, el contador baja X antes de su primer
  ataque. X = 1 si puede activar "atacar dos veces" o si tiene el cooldown
  máximo reducido; si no, X = 2.
- **Reflex**: el primer ataque del rival hace 7 menos de daño y el siguiente
  ataque de la unidad hace daño extra = todo el daño reducido de ese primer
  ataque por cualquier fuente.
- **Relax**: en combate, Atk/Spd/Def/Res +4. Cada stat gana además un bonus
  igual a la mayor penalización de ese stat entre los aliados a 2 casillas o
  menos, calculado por separado. Se anulan las penalizaciones de la unidad y
  los ataques del rival hacen 7 menos de daño, también los Specials de área
  salvo los de Røkkr.
- **Resonance: Blades / Shields** (1 turno): *Blades* da Atk/Spd +4 en combate.
  *Shields* da Def/Res +4 en combate y, en el primer combate de la unidad en la
  fase de jugador o en la enemiga, el rival no puede hacer ataque doble.
- **Salvage**: activa Canto (2). Con Canto Control, mejora el Canto: con alcance
  1 mueve 2 casillas en vez de 1, y con alcance 2 mueve 1 casilla en vez de 0.
- **Time Dilation**: en combate, Atk/Spd/Def/Res +5 y +10 de daño (salvo
  Specials de área). Si la unidad inició el combate, después puede hacer
  Cadenza contra un rival a X casillas o menos (X = su alcance + 1). No se
  activa después de otro Cadenza, y este efecto solo da Cadenza una vez por
  turno, contando todo el mapa.
- **Time's Gate**: los aliados a 4 casillas o menos pueden moverse a una
  casilla al lado de la unidad (ese turno).
- **Treachery** (1 turno): daño extra = suma de los bonus de la unidad.
- **Triangle Attack** (ese turno; no se acumula): si la unidad inicia combate
  con 2 o más aliados con Triangle Attack a 2 casillas o menos, ataca dos veces.
- **True Charge**: como Charge, puede moverse hasta 3 casillas en línea recta,
  pero sin que la afecten los efectos de skills que obstruyen el movimiento.
  Sigue sin poder atravesar rivales ni terreno bloqueado, y cuenta como
  teletransporte.
- **Truly Incited**: Atk/Spd/Def/Res + casillas recorridas por quien inició
  el combate × 2, máximo 8.
- **Union**: en combate, Atk/Spd/Def/Res + X, con X = (aliados del mapa con
  Union, contando la unidad) × 2, máximo 8. Union se pasa a otros así, siempre
  por 1 turno:
  - Si la unidad usa un Assist de Rally o de movimiento sobre un aliado, o es el
    objetivo de uno, ese aliado recibe Union.
  - Si la unidad inicia combate, los aliados a 3 casillas o menos reciben Union
    después del combate.
  - Si un aliado a 3 casillas o menos inicia combate, ese aliado recibe Union
    después de su combate.
- **Vantage** (1 turno): si el rival inicia combate, la unidad contraataca
  antes del primer ataque del rival.
- **Warp Bubble**: los rivales no pueden teletransportarse a casillas a 4 o
  menos de la unidad. No afecta a los rivales con Pass ni a los teletransportes
  de estructuras, como los campamentos y fortalezas de Rival Domains.

## Estados negativos

- **Atk/Spd/Def/Res Shackle**: penalización en combate a ese stat = efectos Penalty
  activos en la unidad (sin contar penalizaciones de stats) + 4, máximo 8.
- **Canto Control**: si tiene alcance 1, su Canto es de 1 casilla; si tiene
  alcance 2, su acción termina en vez de usar Canto.
- **Deep Wounds**: no puede recibir curación hasta su próxima acción.
- **Discord**: Atk/Spd/Def/Res − (2 + aliados a 2 casillas o menos), máximo 5,
  en combate.
- **Exposure**: los ataques del rival le hacen +10 de daño, también sus Specials de área.
- **False Start**: hasta su próxima acción, no activa efectos de inicio de
  turno. Sí se transforma y sí se renuevan sus Duo o Harmonized Skills. Si se
  le anula al inicio del turno (con Even Recovery, Odd Recovery, etc.), los
  efectos que debían activarse en ese momento, como curación o daño, sí se
  activan.
- **Feud**: en combate se desactivan las skills de todos sus aliados (no las suyas).
- **Foe Penalty Doubler** (1 turno): en combate, cada stat recibe una
  penalización extra igual a la penalización que ya tiene. Cada stat se calcula
  por separado.
- **Frozen**: necesita X más de diferencia de Spd para su ataque doble y su
  rival X menos (X = 10 + diferencia de Def × 2 si el rival tiene más Def; si
  no, X = 10).
- **Gravity**: solo puede mover 1 casilla.
- **Guard**: carga de Special −1 por ataque en combate (no se acumula).
- **Hush Spectrum**: en combate, Atk/Spd/Def/Res −5. Si el ataque de la unidad
  puede activar su Special, su contador sube 1 antes de su primer ataque, sin
  pasar del máximo. Si además la unidad tiene el cooldown máximo reducido y el
  ataque del rival puede activar el Special del rival, el contador del rival
  baja 1 antes del primer ataque de la unidad.
- **Inevitable Death**: los rivales a 5 casillas o menos pueden moverse a las
  casillas más cercanas desde las que la unidad queda a su alcance. No vale
  para terreno intransitable, y a ese movimiento no lo frenan las obstrucciones
  de skills. En combate, la unidad tiene Atk/Spd/Def/Res −5 y recibe +10 de
  daño (salvo Specials de área).
- **Isolation**: hasta su próxima acción, no puede usar Assists ni ser objetivo
  de ellos (por ejemplo Dance, Sing o los que quitan penalizaciones, como
  Restore o Harsh Command+).
- **Panic**: sus bonus se convierten en penalizaciones.
- **Ploy**: hasta su próxima acción, en combate se le anulan Bonus Doubler,
  Treachery y Grand Strategy.
- **Sabotage**: en combate, cada stat tiene una penalización igual a la mayor
  penalización de ese stat entre la unidad y sus aliados a 2 casillas o menos.
- **Schism**: hasta su próxima acción, se le anulan Triangle Attack, Dual Strike
  y Pathfinder, y no cuenta para los Triangle Attack ni los Dual Strike de sus
  aliados que se calculan por número de aliados. Si se anula Schism, también se
  anulan esos tres efectos.
- **Share Spoils+**: Atk/Spd/Def/Res −5 en combate y se anulan sus reducciones
  de daño en % que no vienen de un Special; si cae en un combate que inició
  el rival, ese rival puede actuar otra vez (una vez por turno en todo el mapa).
- **Stall**: si tenía "1 casilla más de movimiento", pasa a "solo 1 casilla". A Gallop (2 más) no le afecta.
- **Time's Grip**: en combate, Atk/Spd/Def/Res −4. Hasta su próxima acción, sus
  skills no funcionan en los combates de sus aliados.
- **Triangle Adept** (hasta su próxima acción): con ventaja de triángulo, su
  Atk sube un 20 % extra; con desventaja, baja un 20 % extra. Ver combate.md §5,
  "Afinidad".
- **Undefended**: hasta su próxima acción, ningún Savior puede protegerla.

## Canto (movimiento después de actuar)

Reglas comunes: después de atacar, usar un Assist o destruir una estructura,
la unidad puede moverse otra vez según su tipo de movimiento; una vez por turno;
no puede atacar ni asistir; solo cuenta el valor más alto; si otra skill le da
otra acción (como Galeforce), Canto se usa después de esa acción; el movimiento
base no influye; no puede teletransportarse más lejos de lo que podría moverse.

- **Canto (Ally 2, 2)**: a una casilla a 2 o menos de un aliado que esté a 2 o
  menos (cuenta como teletransporte).
- **Canto (Ally N)** (Ally 2, Ally 5): se mueve a una casilla al lado de
  cualquier aliado que esté a N casillas o menos. Cuenta como teletransporte.
- **Canto (Dist.…)**: se mueve la distancia entre la casilla donde empezó a
  moverse y la casilla donde actuó, más un extra y con un tope. Variantes:
  **Canto (Dist.; Max 3)**: la distancia, hasta 3. **Canto (Dist.; Max 3,
  Min 1)**: igual, con mínimo 1 (si se teletransportó con una skill de
  movimiento, 1). **Canto (Dist. +1; Max 4)**: la distancia + 1, hasta 4.
  **Canto (Dist. +1; Max 4, Min 2)**: igual, con mínimo 2 (si se
  teletransportó, 2). **Canto (Dist. +2; Max 5)**: la distancia + 2, hasta 5.
- **Canto (N)**: N casillas.
- **Canto (Recall)**: vuelve a la casilla desde la que se movió. Cuenta como
  teletransporte.
- **Canto (Rem.…)**: se mueve lo que le quedó de movimiento ese turno.
  Variantes: **Canto (Rem.)** sin mínimo (si se teletransportó con una skill
  de movimiento, lo que le queda es 0); **Canto (Rem.; Min 1)**, con mínimo 1
  (si se teletransportó, 1); **Canto (Rem. +1)**, lo que le queda + 1 (si se
  teletransportó, lo que le queda cuenta como 0, así que mueve 1);
  **Canto (Rem. +1; Min 2)**, lo que le queda + 1, con mínimo 2 (si se
  teletransportó, 2).
- **Canto (Unit 3×3)**: se mueve a cualquier casilla del cuadrado de 3×3
  centrado en la unidad, es decir, de las 3 filas y las 3 columnas a la vez.
  Cuenta como teletransporte.

## Combate

- **Beast (Armored / Cavalry / Cavalry 2)**: transformación de las unidades
  bestia. Al inicio del turno se transforma si solo tiene al lado aliados
  bestia o dragón, o si no tiene ningún aliado al lado; si no, vuelve a su
  forma normal. Transformada tiene Atk +2 y, según la variante:
  - *Armored*: puede contraatacar a cualquier distancia.
  - *Cavalry*: si inicia combate, el rival tiene Atk/Def −4 en combate y no
    puede hacer ataque doble.
  - *Cavalry 2*: el rival tiene Atk/Def −X en combate. X = distancia entre la
    casilla de salida y la de llegada de quien inició el combate + 3, máximo 6.
    Si X ≥ 5, el primer ataque del rival hace 30 % menos de daño.
- **Cadenza**: después de un combate que inició la unidad, puede atacar otra
  vez a un rival a cierta distancia, sin importar su alcance. Recibe
  contraataque si el rival puede contraatacar a cualquier distancia, si tienen
  el mismo alcance o si el alcance del rival es igual a la distancia. No puede
  moverse, usar estilos ni atacar estructuras; no se activan Specials de área
  ni movimientos después del combate. **En Summoner Duels, una vez por turno
  para el equipo.**
- **Dagger N** (Dagger 5, 6, 7): después del combate, si la unidad atacó, el
  objetivo y los rivales a 2 casillas o menos de él tienen Def/Res −N hasta su
  próxima acción.
- **Neutralizar** (bonus, penalizaciones, Panic, efectos de dobles…): en ese
  combate, lo neutralizado deja de contar del todo. No es lo mismo que
  cancelar, donde un efecto a favor y otro en contra se anulan uno a uno
  (`estados.md` §5).
- **Phantom**: cuando una skill compara los stats de la unidad con los de un
  rival o un aliado, se cuentan como si tuviera +X (X lo indica la skill). Vale también
  para las skills que actúan en el mapa.
- **Potent Follow X%**: un ataque extra justo después del ataque doble normal
  (o donde iría, si no hay ataque doble), que hace el X % del daño normal, ya con las
  reducciones del rival restadas.
  Cuenta como ataque doble para las reducciones de daño, pero no le afectan
  los efectos que impiden el ataque doble ni los de "atacar dos veces". Solo
  cuenta el valor más alto.
- **Savior**: la unidad se interpone y combate en lugar del aliado atacado.
  El Special de área del atacante va antes: a quien entra solo le hace daño si
  estaba en la zona.
- **Bendición**: stats fijos que los héroes legendarios o míticos dan a los
  aliados que llevan su bendición (HP +3 y Spd +3, por ejemplo).
- **Ramo (Bouquet)** y **héroe Entwined**: suben el Ally Support hasta S+ y dan a
  la pareja otros +2 en dos stats en combate (`combate.md` §10).

## Terreno (Divine Vein)

Efectos que se ponen sobre casillas. No se acumulan: uno nuevo reemplaza al
anterior, y dos aplicados a la vez se cancelan. No cuentan como terreno defensivo.

- **Divine Vein (Flame)**: terreno difícil (+1 de movimiento) para rivales de
  alcance 2; al inicio de la fase enemiga hace 7 de daño al rival que esté en
  ella y otros 7 al empezar un combate (no lo deja por debajo de 1 HP).
- **Divine Vein (Green)**: los rivales no pueden teletransportarse desde ni
  hacia ella. No afecta a los que tienen Pass ni a los teletransportes de
  estructuras, como los campamentos y fortalezas de Rival Domains. En combate,
  los rivales tienen carga de Special −1 por ataque (solo cuenta el valor más
  alto).
- **Divine Vein (Haze)**: en combate, el rival tiene Atk/Spd/Def/Res −5 y se le
  anulan los bonus.
- **Divine Vein (Hell)**: terreno difícil para los rivales: pasar por ella
  cuesta 1 de movimiento más. No afecta a los efectos de "no lo frena el
  terreno", y el coste no puede superar el movimiento de la unidad. Al inicio
  de la fase enemiga hace 10 de daño a los rivales, sin bajarlos de 1 HP. En
  combate, los rivales tienen Spd −5 y reciben +10 de daño (salvo Specials de
  área).
- **Divine Vein (Ice)**: los rivales no pueden pasar por ella, pero pueden
  destruirla (tiene 1 HP). Los aliados sí pueden entrar y quedarse en ella. Si
  un aliado ocupa la casilla, los ataques contra esa casilla le dan al aliado en
  vez de romper la Divine Vein (Ice). No se activa en Pawns of Loki. A
  diferencia de Icicle, al romperse no pasa a Vert.
- **Divine Vein (Icicle)**: intransitable para los rivales, pero se puede
  destruir (tiene 1 HP) y entonces pasa a Divine Vein (Vert). Los aliados sí
  pueden ocuparla.
- **Divine Vein (Stone)**: para la unidad y sus aliados, Def/Res +6 en combate,
  −10 al daño de los Specials del rival (salvo los de área) y −50 % al daño de
  Specials de área (salvo los de Røkkr).
- **Divine Vein (Vert)**: los rivales no pueden teletransportarse desde ni
  hacia ella (salvo con Pass), reciben Canto Control si usan Canto en ella y,
  en combate, tienen Atk/Spd −5 y carga de Special −1 por ataque; además, si
  su ataque puede activar su Special, su contador sube 1 antes de su primer ataque.
- **Divine Vein (Water)**: terreno difícil para rivales de alcance 2; en
  combate, el rival tiene Spd −5 y sus reducciones de daño en % que no vienen
  de un Special se reducen a la mitad.

## Movimiento y estilos

- **Arcane Style**: estilo de las armas Arcane. Sigue las reglas de "Estilo
  (Style)", con una diferencia: si la unidad usa Pair Up o tiene otras skills
  (no estados) que dan un estilo, el estilo de esta arma no funciona, pero los
  de las otras skills sí.
- **Assists de movimiento**: se usan sobre un aliado.
  - **Shove** (alcance 1): lo empuja 1 casilla.
  - **Smite** (alcance 1): lo empuja 2 casillas.
  - **Reposition** (alcance 1): lo pasa al otro lado de la unidad.
  - **Distant Swap** (alcance 2): la unidad y el aliado intercambian casillas.
  - **Foul Play** (alcance 3): la unidad y el aliado intercambian casillas.
- **Bulwark**: los rivales de alcance 1 no pueden pasar por las casillas al
  lado de la unidad, ni los de alcance 2 a 2 casillas o menos (salvo con Pass).
- **Estilo (Style)**: modo de ataque que se elige con el botón de estilos;
  solo está activo mientras la unidad actúa. No se puede usar con Pair Up ni
  con dos skills de estilo; mientras puede actuar, no puede usar Duo ni
  Harmonized Skills.
- **Range: 2 Style**: estado que da un estilo con el que la unidad ataca a
  rivales a 2 casillas, pero no a los que tiene al lado. Solo lo pueden usar
  unidades de alcance 1. Mientras se usa:
  - No puede pasar por casillas a 2 o menos de un rival con Bulwark activo,
    salvo que tenga Pass.
  - Recibe contraataque si el rival es acorazado de alcance 1, si puede
    contraatacar a cualquier distancia o si su alcance es igual a la distancia.
  - No hay movimientos después del combate.
  - Para los efectos de skills, su alcance cuenta como 1.

  No funciona si la unidad tiene otro estilo, y después de un combate en que se
  usó, se quita el estado.
- **Range+ Style / Range+ Arcane Style**: estilos que aumentan el alcance de la
  unidad; cuánto, lo dice cada skill. Mientras se usan:
  - No puede pasar por casillas a X o menos de un rival con Bulwark activo
    (X = su alcance con el estilo), salvo que tenga Pass.
  - Recibe contraataque si el rival es acorazado y tiene el mismo alcance que
    la unidad sin el estilo, si el rival puede contraatacar a cualquier
    distancia o si el alcance del rival es igual a la distancia entre los dos.
  - No hay movimientos después del combate.
  - Para los efectos de skills, su alcance cuenta como el que tenía sin el
    estilo.

  *Range+ Style* sigue las reglas de "Estilo (Style)", y *Range+ Arcane Style*
  las de "Arcane Style".
- **Sing/Dance**: alcance 1; el aliado objetivo puede actuar otra vez.

## Engage

- **Emblem Hero**: héroe que da un anillo. **Anillo**: lo lleva otra unidad; le da
  stats según los merges del Emblem Hero y efectos extra en su Special
  (`skills.md`, "Anillos de Engage").
- **Refuerzo de Engage**: esos efectos extra del Special (en el juego, el texto
  verde).

## Objetos y otros

Objetos de mapa de otros modos de juego (los sueltan algunos sellos de enemigos).

- **Dancer's Veil**: un aliado al azar que ya actuó puede actuar otra vez.
- **Elixir**: todos los aliados recuperan 99 HP.
- **Fortifying Horn**: todos los aliados tienen Atk/Spd/Def/Res +6 durante
  1 turno.
- **Infantry Boots**: todos los aliados tienen +1 de movimiento durante 1 turno.
- **Lightning Charm**: hace 20 de daño a todos los rivales.
- **Special Blade**: todos los aliados pueden usar Specials.

## Apoyos

- **Summoner Support**: apoyo entre un héroe y el invocador. Sube los stats de
  la ficha (stats.md §6).
- **Ally Support**: apoyo entre dos héroes del jugador, que son "compañeros de
  apoyo" (support partners). No cambia la ficha: da +2 (adyacentes) o +1 (a dos
  casillas) en combate a los stats de su rango (combate.md §10). Algunas skills
  lo usan; por ejemplo, dan el estado Bonded si no hay compañero desplegado.
