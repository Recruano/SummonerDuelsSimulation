# Combate 1 contra 1

Fuente principal: Fire Emblem Heroes Wiki (comunidad, CC BY-NC-SA), consultada el
2026-12-18. Las reglas están reescritas con nuestras palabras. Lo que no está
confirmado por una fuente se marca `TODO(verificar)`. **Los resultados reales
del juego mandan sobre esta documentación.**

Páginas consultadas:
- https://feheroes.fandom.com/wiki/Damage_calculation
- https://feheroes.fandom.com/wiki/Weapon-triangle
- https://feheroes.fandom.com/wiki/Template:InteractionWeaponTriangle
- https://feheroes.fandom.com/wiki/Combat
- https://feheroes.fandom.com/wiki/Follow-up
- https://feheroes.fandom.com/wiki/Template:InteractionFollowUp
- https://feheroes.fandom.com/wiki/Skill_interaction
- https://feheroes.fandom.com/wiki/Cooldown
- https://feheroes.fandom.com/wiki/Area-of-effect_Specials
- https://feheroes.fandom.com/wiki/Template:AoE_Special_notes
- https://feheroes.fandom.com/wiki/Template:Out_of_combat_damage
- https://feheroes.fandom.com/wiki/Luna, https://feheroes.fandom.com/wiki/Blazing_Wind
- https://feheroes.fandom.com/wiki/Ally_Support
- https://feheroes.fandom.com/wiki/Counterattack, https://feheroes.fandom.com/wiki/Staff
- https://feheroes.fandom.com/wiki/Vantage, https://feheroes.fandom.com/wiki/Desperation
- https://feheroes.fandom.com/wiki/Template:InteractionPriority
- https://feheroes.fandom.com/wiki/Template:Follow-up_before_counter
- https://feheroes.fandom.com/wiki/Template:Preempt
- https://feheroes.fandom.com/wiki/Fury, https://feheroes.fandom.com/wiki/Poison_Strike
  (daño de después del combate)
- https://feheroes.fandom.com/wiki/Template:CooldownChargePlus y
  https://feheroes.fandom.com/wiki/Template:CooldownChargeMinus (carga "por golpe")
- https://feheroes.fandom.com/wiki/Template:FlatDamageBoost y Wo Dao+ (daño fijo)
- https://feheroes.fandom.com/wiki/Sacred_Seals

---

## 1. Secuencia completa de un combate
Según la página "Combat", en orden:

1. El atacante inicia el combate.
2. Si el atacante tiene un Special que se activa **antes del combate** (Specials
   de área) y está listo, se activa.
3. Se evalúan las skills que actúan **durante el combate**.
4. Ataque del atacante.
5. Contraataque del defensor, si puede.
6. Ataque doble (follow-up) del atacante, si puede.
7. Ataque doble del defensor, si puede.
8. Daño y curación **después del combate** (p. ej. Fury, Poison Strike).
9. Se aplican estados (status effects).
10. Se aplican bonus, penalizaciones y cambios de cooldown de Specials.
11. Desplazamientos (Lunge, Hit and Run…): §9.
12. Otras skills de "después del combate" (p. ej. Galeforce): `mapa.md` §10.

Las skills pueden cambiar el orden de los pasos 4 a 7 (ver §7).

Si una unidad llega a 0 HP, el combate termina en ese momento.

**La fila "Sequence" del pronóstico** enseña en orden cada daño y cada curación: Special de área, daño al
empezar el combate, curación al empezar y golpes. En los dos pasos de "al empezar" va primero lo que le pasa a
quien ataca y después lo de quien defiende; ninguna skill cambia ese orden, solo el de los golpes. El color es
el de quien hace el daño (en una curación, el de quien se cura) y la curación sale entre paréntesis, entera,
aunque pase de los HP máximos. De quien sobrevive con 1 HP salen los HP que pierde. Fuentes: la ayuda oficial
("About Combat Forecast Assist") y pronósticos del juego. El ícono de Special sale solo con el de quien golpea: con
Pavise y Shield Fighter activos no hay ninguno. Dos daños al empezar sobre la misma unidad salen sumados: 8 de una
skill y 7 de una casilla en llamas son un 15.

## 2. Stats que entran al combate
Para cada stat:

```
stat en combate = stat visible
                + bonus (buff)        ← solo el MAYOR por stat, no se suman
                − penalización        ← solo la MAYOR por stat, no se suman
                + bonus de combate    ← se suman TODOS, sin límite
```

- **Bonus y penalizaciones** ("buffs/debuffs"): se aplican fuera del combate
  (Hone, Rally, Threaten…) y se ven en la ficha del héroe. Bonus y penalización
  del mismo stat se aplican los dos a la vez; no se anulan entre sí.
- **Bonus de combate**: solo existen durante el combate (Death Blow, Spur…). Se
  ven en el pronóstico de combate, no en la ficha.
- Fuente: "Skill interaction" → *Stacking stat increases*.
- Ningún stat baja de 0 por penalizaciones (de fuera o de dentro del
  combate). Con **Panic**, el bonus se resta en lugar de sumarse; las
  neutralizaciones de bonus y penalizaciones se explican en `estados.md` §5.
- Fuente: páginas "Penalties" y "Panic" de la wiki.

### Orden de evaluación de las skills durante el combate
1. Primero las skills que dan **bonus de combate**: las de la unidad del
   jugador, luego las del rival; en cada una, por orden de ranura.
2. Después, las skills que **no** dan bonus de combate, por orden de ranura.

Orden de ranura: Arma → Asist → Special → A → B → C → Sacred Seal → efecto de
refinamiento del arma. El motor pone el anillo de Engage justo después del
Special, y la X y la Captain Skill después del sello; luego van los estados y,
al final, las skills de los aliados que alcanzan a la unidad.
`TODO(verificar)`: el lugar de estos cuatro (la wiki no lo dice).

Hay dos formas de leer stats durante el combate:
- **Valor actual** (p. ej. Heavy Blade compara el Atk ya modificado).
- **Valor de antes del combate** (algunas skills que dan y a la vez comprueban stats).

Cada skill indicará cuál usa.

**Implementación** (`src/engine/skills/resolve.ts`, formato en `skills.md`):
- Antes que nada: los bloques que desactivan las skills de los aliados (Feud,
  Secret Maneuver, Azure Impetus) o anulan estados concretos (Ploy, Schism). Solo **durante el combate**: el
  Special de área de antes no los ve (página "Treachery", de Ploy). `TODO(verificar)` en Feud y las demás.

0. Bloques que neutralizan bonus o penalizaciones de stats, o que dan o
   anulan Panic (`estados.md` §5). Al terminar se decide qué bonus y
   penalizaciones cuentan. `TODO(verificar)`: el momento exacto.
1. Bloques de efectos que dan o quitan stats en combate: primero los del
   atacante, luego los del defensor, cada uno por orden de ranura. Sus
   condiciones de stats leen el valor del momento (va cambiando).
2. El resto de bloques de combate, con los stats ya finales (así Heavy Blade
   compara el Atk con todos los bonus de los dos lados).
3. Las condiciones de los efectos de después del combate se evalúan al empezar
   el combate; el efecto se aplica al terminar (§9).

`TODO(verificar)`: la regla dice "primero la unidad del jugador". En Summoner
Duels los dos son jugadores; se toma al **atacante** como primero. Solo importa
cuando una condición de un lado depende de un bonus del otro.

`TODO(verificar)`: las skills "que dan y a la vez comprueban stats" que leen el
valor de antes del combate todavía no existen en el formato; se agregarán con
la primera skill que lo necesite.

## 3. Fórmula de daño de un golpe
Procedimiento según "Damage calculation" (⌊ ⌋ = redondear hacia abajo,
⌈ ⌉ = hacia arriba, `máx(0, x)` = los negativos pasan a 0):

```
1. x = Atk en combate del atacante
2. Si es efectivo:             x = ⌊x × 1,5⌋
3. Ventaja de triángulo:       x = ⌊x × (1 + m)⌋      (m = 0,2 normalmente)
   Desventaja de triángulo:    x = ⌈x × (1 − m)⌉
4. D = Def en combate del defensor (si el arma es física)
       o Res en combate (si es mágica)
   Si el defensor está en casilla defensiva: D = ⌊D × 1,3⌋
   x = x − D
5. DañoBase = máx(0, x)        (x sigue SIN acotar)
6. Si se activa un Special ofensivo: x = x + ⌊DañoDelSpecial⌋
   (los Specials "aumenta el daño un X %" calculan sobre DañoBase)
7. x = máx(0, x) + DañoFijo
   (DañoFijo = suma de todos los "inflige X de daño", cada uno
    redondeado hacia abajo ANTES de sumarlo; ver abajo)
8. Si el atacante usa bastón:  x = ⌊x × 0,5⌋
9. Si el defensor tiene reducciones porcentuales:
       x = ⌈x × Π((100 − pᵢ) / 100)⌉
   (las reducciones se MULTIPLICAN, no se suman: dos de 30 % = 51 %)
10. x = máx(0, x − ReducciónFija)
    (ReducciónFija = suma de todos los "reduce el daño en X", también
     redondeados uno a uno)
11. Si es un golpe de Potent Follow X %:  x = ⌊x × X %⌋
12. Tope "como máximo N de daño":  x = mín(x, N)
13. Daño = x
```

Detalles de la fuente:
- **Orden de los pasos 5 a 7** (corregido el 2026-12-18): la fórmula completa de
  la wiki es `DañoBase* = máx(0, Atk' − Def' + ⌊Special⌋)` y luego
  `+ ⌊DañoFijo⌋`. Es decir, el daño del Special se suma **antes** de pasar los
  negativos a 0 (si el Atk no supera la Def, el Special "rellena" primero ese
  déficit) y el daño fijo se suma **después**. El procedimiento paso a paso de
  la wiki dice lo mismo ("acotar y luego sumar el daño fijo").
  `TODO(verificar)` con un caso real: un Special de daño plano (p. ej. Bonfire)
  cuando el Atk no supera la Def del rival.
- En la fórmula completa de la wiki, el redondeo de los términos negativos
  (desventaja, reducciones %) va hacia 0; por eso en el procedimiento aparecen
  como `⌈ ⌉`. Los ejemplos resueltos de la wiki lo confirman (p. ej.
  `⌈49 × 0,8⌉ = 40`, `⌈15 × 0,5625⌉ = 9`).
- Ser efectivo contra el tipo de arma **y** el de movimiento a la vez no suma más.
- **Cada efecto se redondea por separado** (pasos 7 y 10; 2026-12-24). La página "Damage
  calculation" dice que se suman con decimales y se redondea una vez, pero su ejemplo sale igual de
  las dos formas. En el juego no: Dimitri tiene dos efectos de +20 % de un stat, 19,8 y 16,2, y
  suman 19 + 16 = 35, no 36 (visto en un combate real). Lo mismo vale para las reducciones
  fijas. Si un mismo efecto suma varias partes, se redondea al final de ese efecto
  (`TODO(verificar)`).
- El **DañoFijo** se divide en *constante* (no cambia durante el combate) y
  *situacional* (depende del orden de ataque, del cooldown del Special o de los
  HP actuales, p. ej. Wo Dao+). Esto importa para el pronóstico (§4).
- Las skills que infligen daño "según Atk menos Def/Res" (p. ej. Astra Blade)
  usan los stats en combate, no `DañoBase`.
- Las skills "inflige X % del daño de tu ataque normal" usan el **Daño final**
  redondeado hacia abajo.

### Daño extra y reducciones
Fuentes: páginas "Damage calculation", "Damage reduction",
"Skill interaction" y las de cada skill o estado de la wiki
(`?action=raw`, leídas el 2026-12-19). Pruebas: `tests/engine/damage-modifiers.test.ts`
y `tests/engine/cruce-dano-extra.test.ts`.

- **Daño extra** ("inflige +X de daño", Exposure, Treachery, Wyvern Ono…):
  va al paso 7. No le afectan la Def/Res del rival, pero sí las reducciones
  de los pasos 9 y 10. Cada cantidad con decimales (p. ej. 20 % de la Def) se
  redondea hacia abajo por separado.
- **Reducciones %** (paso 9): todas se multiplican, también la del Special
  defensivo (Pavise). Se redondea hacia arriba una vez, al final.
- **Reducciones fijas** (paso 10): "reduce el daño en X" (Wyvern Ono,
  Reflex, Shield Pulse…). Se redondean una a una y se suman.
- **Tope "como máximo N de daño"** (Collapsed Star, Hirsute Lance…): es **lo último**, después de las
  reducciones fijas. Por eso contra alguien con tope de 1 y reducciones fijas se ve 1 y no 0
  (visto en el juego). No se puede rebajar ni anular (wiki, "Damage reduction").
- **Alcance**: cada efecto dice en qué golpes actúa.
  - *Todos.*
  - *Primer ataque*, con dos lecturas según el texto del juego:
    - si aclara que, con "ataca dos veces", son el primer y el segundo golpe, los dos
      (`first-attack`);
    - si no lo aclara, **solo el primer golpe** (`first-strike`). Comprobado en el juego:
      contra Dimitri, que ataca dos veces, Edelgard reduce el segundo golpe con Slashing Earth,
      que lo aclara, y no con Counter Roar 3, que no.
    - `TODO(verificar)`: "el primer ataque de la unidad hace +X", sin aclaración, con quien ataca dos veces.
  - *Ataque doble*: el 2.º golpe, o el 3.º y el 4.º.
  - *Ataques seguidos*: desde el 2.º golpe seguido de quien ataca; un
    contraataque en medio corta la racha (Urvan, Deflect).
  - *Cuando se activa el Special del rival*: "reduce el daño de los Specials
    del rival en X".
  - *Cuando se activa el propio Special*: Shield Pulse, o el daño extra de
    Wo Dao+.
- **Rebajar reducciones** ("Halves non-Special damage reduction", "reduce
  la reducción de daño del rival un X %"): solo actúa sobre las reducciones
  % que no vienen de un Special. Cada reducción se rebaja por separado y
  varias rebajas se multiplican: Dodge 40 % con dos mitades → 10 %; 50 % y
  40 % a la mitad → 0,75 × 0,8 = 60 % de daño.
  - **Varias rebajas a la vez**: se multiplican todas y se
    redondea **una sola vez, al final**. Redondear después de cada una daba 1
    de daño menos que el juego.
  - **Redondeo**: el % que queda se redondea hacia arriba:
    p − ⌊p × r / 100⌋. Fuente: el texto oficial de Spd/Res Tempo 4, Mag. y
    Phys. Null Follow y otras ("una reducción del 45 % queda en 23 %").
    **Confirmado jugando**:
    en el juego siempre se redondea hacia arriba, nunca quedan decimales.
    arcticsilverfox usa 17,5 % para 35 % a la mitad y le sale 1 de daño más
    que al motor (`tests/engine/cruce-a6-a8.test.ts`): ahí se equivoca.
- **Anular reducciones** (Share Spoils): quita las reducciones % de la unidad
  que no vienen de un Special; la del Special defensivo sigue.
- **"El siguiente ataque hace + el daño reducido"** (Reflex): el daño que
  se quitó (antes − después de las reducciones) se guarda y se suma como
  daño extra al siguiente golpe de la unidad, y solo a ese.
  `TODO(verificar)`: con varios efectos de este tipo, el motor toma el mayor. **Con un Briar Save a la vez, se suman** (ver el punto siguiente).
  Si el daño del rival se calcula al 50 %, lo reducido sale también de la mitad: visto en el juego, de 81 reducidos a 0 vuelven 40.
  **Contra quien ataca dos veces vuelve lo de un solo golpe**, no la suma. Visto en el juego (2026-12-29, tráiler oficial "Mythic Fimbulvetr & Chosen Líf"):
  dos golpes de 85 reducidos a 0 y el siguiente ataque de Fimbulvetr hace 109; con la suma haría 160. La wiki
  dice "se acumula" (plantilla "DamageBoostFromDamageReduction") y el juego la desmiente. `TODO(verificar)`: si los dos golpes son
  distintos, cuál vuelve; el motor toma el mayor. Entre el ataque y el doble del rival sí se suma, en las que cuentan todo el combate (Western
  Axe: "total damage reduced during combat"; nadie lo ha medido). Lo que devuelve un Special defensivo (Ice Mirror) se suma si se activa dos veces
  antes del siguiente ataque; si además hay una skill que devuelve, cuenta el mayor de los dos totales.
  Lo que evita **sobrevivir con 1 HP** o Miracle también cuenta como reducido: vuelve el golpe menos los HP que se
  pierden de verdad. Visto en el juego: 119 contra 40 HP quita 39 y vuelven 80. La plantilla de la wiki
  ("DamageBoostFromDamageReduction") dice "todo menos 1", 118.
- **"El siguiente ataque hace + un X % del daño del rival antes de reducciones"** (los Briar Save, Brash
  Assault 4, Counter Roar 3): es otra cosa que devolver lo reducido, y se suma a ello. Entre varios de estos cuenta el mayor ("only highest value applied").
  Visto en el juego con Jörmungandr: Sleepy Celebrant, que lleva Reflex y A/D Briar N Save: vuelven 121 + 60, y 40 + 16 con el daño al 50 %. Cuenta solo el **primer ataque** del rival. Los golpes del doble no cuentan: visto en
  el juego (también en el tráiler oficial de Edelgard: Beyond Bounds, contra Celica: With Grace). Las seis Briar Save llevan el mismo texto. Si además el daño del rival
  "se calcula al 50 %" (Relaxation Fang, Black Eagle Reign…), ese 50 % ya cuenta en el daño de antes de las reducciones (nota "DamageCalculation" de la wiki): en el tráiler
  oficial de Jörmungandr: Sleepy Celebrant, de un golpe de 175 vuelven 35, no 70. Con "ataca dos veces", uno de los dos golpes si el texto lo aclara, como con Reflex.
- **Stats "fantasma"** (Close Call 4: "trata su Spd como si tuviera +7"):
  solo cuentan al comparar con otra unidad (condiciones y diferencias de stats),
  no en el daño. Comprobado con arcticsilverfox (la reducción se activa solo
  gracias al +7). Cuentan también para **quien lleva un aura** y en los efectos del **mapa** ("rivales con
  menos Res que la unidad"), visto en el juego. No cuentan contra un número fijo, al elegir "el stat
  más alto", en la diferencia de Spd de Potent Follow ni en el Great Talent.
- **"Usa la menor entre Def y Res"** (Hexblade): en combate y en el área, salvo que el texto diga "durante el combate" o
  "excepto Specials de área" (plantilla "LowerDefRes"; de las armas y skills que la dan, solo unas pocas lo dicen).
- **Cuándo se calculan**: el daño extra y las reducciones que dependen de
  stats se calculan **después** de todos los efectos de stats del combate
  (la wiki lo dice de Dominance y Treachery). Comprobado con arcticsilverfox:
  Dragon's Wrath 4 usa el Atk con Death Blow.
- No existe el "daño verdadero" como mecánica aparte: es daño extra normal.
- **Mientras el Special está listo o tras activarse**:
  alcances `special-ready` (daño extra, Potent Finish) y
  `unit-special-ready` / `either-special-ready` (reducciones, Armored
  Beacon). Cuentan los golpes en los que el contador está en 0 o en los que
  el Special ya se activó en este combate.
- **Una sola vez** (`once`): la reducción se gasta en el primer golpe en que
  actúa (Armored Beacon: "el siguiente ataque del rival").
- **Reducciones que vienen de un Special** (las del bloque de efectos de un
  Special, como Armored Beacon) no se rebajan ni se anulan, igual que la del
  Special defensivo.
- **Anular las reducciones del rival al activar el Special** (Lunar Flash
  II, Special Spiral 4): en el golpe en que se activa su Special ofensivo,
  no cuentan las reducciones % del rival que no vienen de un Special.

### Más daño extra y reducciones
Fuente: la página de cada skill en la wiki (2026-12-22). Pruebas con números a
mano: `tests/engine/piezas-b2.test.ts`.

- **Lo que cambia golpe a golpe** (`step`, ver `skills.md`): la cantidad se
  calcula al empezar el combate y en cada golpe se le suma algo por cada punto
  del contador del Special en ese momento, por cada golpe ya dado o por cada
  vez que se activó su Special.
- **"Daño que ha hecho" o "que ha recibido"** (Berserker Axe, Dosing Fang): se
  toma como los HP que le faltan a esa unidad en el momento del golpe.
  `TODO(verificar)`: si cuenta lo que ya le faltaba antes del combate.
- **Bane** ("reduce los HP del rival a 1"): el daño de antes de las reducciones
  es como mínimo HP actuales del rival − 1; las reducciones sí actúan después.
  `TODO(verificar)`.
- **Otro stat en lugar de Atk al activar el Special** (Sandstorm): "150 % de su
  Def en lugar de Atk" se redondea hacia abajo. `TODO(verificar)`.
- **Tope de 1 de daño una sola vez** (estado Goddess of Fate): una vez por turno para **todo el equipo**, y solo se
  gasta si el rival llega a atacar (tabla de su página). El mapa lleva la cuenta; en la calculadora, con la
  casilla "Ya gastó su efecto de una vez por turno".
- **Impedir Specials** (`prevent-special`): el contador sigue cargando; solo no
  se activa. Se puede limitar a los defensivos y al sobrevivir con 1 HP que
  saltarían con el golpe que activa el Special de la unidad.
- **Vital Astra**: su reducción no cuenta como de Special (lo dice su texto), así
  que se puede rebajar y anular.
- **"Calcula el daño con la Res del rival"** (Hel Scythe): es otra cosa que "con la
  menor entre Def y Res"; los efectos que anulan lo segundo (Mystic Boost…) no lo
  tocan. `TODO(verificar)`: con los dos a la vez se usa la menor, y si vale
  también con Specials de área (solo si el texto lo dice).
- **"El daño se calcula al X %"** (50 % de Black Eagle Reign, Fell Barrier, Masterful Aura y Royal Resolve; 60 % de Pious Offering;
  80 % de Hunter's Volley; 150 % de Veteran's Axe): va **después** de las reducciones, en el mismo sitio que el % de Potent Follow. Sus
  textos dicen que se combina con él, y en el tráiler oficial de Camilla: Of Revelation Fell Barrier da 23 y 30 (`trailer.test.ts`):
  158 − 40 % = 95; 95 − 49 = 46; la mitad, 23. `TODO(verificar)`: con varios a la vez, si se redondea una vez o en cada uno.
- **Tras activar Miracle, nadie hace daño** (Vengeful God): como los
  "sobrevive con 1 HP y anula el daño" (§9), pero lo dispara Miracle.

### Daño y curación al empezar el combate
Fuente: notas de Assassin's Strike, Conjuring Breath e Imbue en la wiki
(2026-12-19). Comprobado con arcticsilverfox (Assassin's Strike).
- Después del Special de área y antes del primer golpe. Primero el daño
  ("inflige X de daño al rival al empezar el combate"): no lo cambian las
  reducciones ni la Def/Res, se suma entre skills y **nunca deja en 0 HP**.
- **Las que dicen "solo cuenta el valor más alto"** (Dosing Fang, Enticing Dose, New Year Fang) no se suman a las
  demás: cuenta la mayor entre ella y la suma del resto (plantilla "CombatDamage").
- Después la curación (Imbue: "cura un X % de sus HP máximos"): no pasa del
  máximo y la bloquea Deep Wounds (§9). Con varias, cuenta la mayor.
  `TODO(verificar)`: si se suman.

### Implementación: solo enteros
JavaScript trabaja con coma flotante: `0,7 × 0,7` da `0,48999…` y un `⌈ ⌉` mal
hecho sumaría 1 de daño. El motor hará todas estas cuentas con enteros:
`⌊x × 1,5⌋ = ⌊3x / 2⌋`, `⌊x × 1,2⌋ = ⌊6x / 5⌋`, `⌈x × 0,8⌉ = ⌈4x / 5⌉`,
`⌊D × 1,3⌋ = ⌊13D / 10⌋`, y las reducciones como producto de enteros
`(100 − pᵢ)` dividido entre `100ⁿ`.

### `TODO(verificar)` en esta sección
- **Resuelto, visto en el juego (arena)**: el `DañoDelSpecial` de "trata la Def/Res del rival como si fuera X %
  menor" (Luna, Moonbow, Magic Light) es `⌊D × X %⌋` con la Def o Res en combate **sin** lo que suma la casilla
  defensiva: Res 63 en una casilla defensiva (81), Magic Light quita 31, no 40. Los mapas de Summoner Duels no tienen
  casillas defensivas.
- Fórmula y redondeo de cada familia de Specials: ver la tabla de §8.

## 4. Pronóstico de combate vs. combate real
El **pronóstico** (la pantalla previa al ataque) usa una fórmula recortada:

```
DañoPronóstico = ⌊máx(0, DañoBase + ⌊DañoFijoConstante⌋) × MultBastón⌋
```

Es decir, **no incluye** Specials, daño situacional ni reducciones.

Lo que enseña el juego:
- `99×3`: daño por golpe y **número de golpes previstos**, aunque el rival caiga
  antes. El daño se corta en **99**.
- `89+99×3`: daño del Special de área y después los golpes. `4+0`: daño al
  empezar el combate y después el golpe. `−`: no contraataca.
- Los cambios de stats se cortan en **±99**, pero no en 0: un Atk de 40 con −50
  enseña −50.
- No cuenta la reducción del primer ataque: Julia enseñaba `4×2` e hizo 0 y 0
  (visto en el juego).
- El número que sale en el golpe que derrota es el daño **completo** (237 a un
  rival con 1 HP), no los HP que quedaban.

**Consecuencia para las pruebas:** los números del pronóstico no
siempre coinciden con el daño real de cada golpe. El motor calculará las dos
cosas por separado y las pruebas indicarán cuál de las dos se compara.

## 5. Triángulo de armas
- Rojo gana a verde, verde a azul, azul a rojo. Incoloro: sin triángulo por defecto.
- Con ventaja: **+20 %** de Atk; con desventaja: **−20 %** (redondeos en §3).
- Algunas armas **añaden ventajas nuevas** (tomos "-raven": ventaja también
  contra incoloros). No las afecta Cancel Affinity. Si los dos tienen una
  ventaja añadida contra el otro, se anulan. En el motor, `triangle-advantage`
  vale contra cualquier color, también contra incoloros
  (visto en el juego).
- **Contar como de otro color** (Styles "Weapon Triangle: Red / Green"):
  cambia solo el triángulo. "Contra un rival rojo" sigue mirando el color
  de su arma. Se decide antes que nada, para que lo vean las skills que preguntan
  "si tiene ventaja de triángulo".
- **Al defenderse, en dos combates por turno** (Isaach's Brand y Quadruple Hit): lo que cambian en el triángulo solo vale en los
  dos primeros combates del turno en que haga falta, si el rival está a 3 casillas o menos; a 4 o más, siempre. Con las dos
  skills a la vez la cuenta es una sola, como dice su texto (límite `triangle`).
- **Un escalón mejor** (Ruined Sky Style): desventaja → nada → ventaja. Los de una
  unidad y los de la otra se restan. `TODO(verificar)`: que una ventaja no pueda
  pasar de ahí.

### Afinidad (Triangle Adept y similares)
- Triangle Adept 1/2/3 sube el modificador a ±30 % / ±35 % / ±40 %. Las armas
  "gema" (Ruby Sword+…) equivalen a Triangle Adept 3.
- Solo actúa si ya hay ventaja/desventaja (también las añadidas por "-raven").
- **No se acumula:** si hay varios efectos de afinidad, cuenta solo el mayor,
  aunque estén en unidades distintas.

### Cancel Affinity
Para la unidad con Cancel Affinity (CA) contra un rival con Triangle Adept (TA):

| | CA en ventaja | CA en desventaja |
|---|---|---|
| CA 1 | ±20 % (ignora toda afinidad) | ±20 % |
| CA 2 | se aplica la afinidad (±30/35/40 %) | ±20 % (ignora la TA rival) |
| CA 3 | se aplica la afinidad (±30/35/40 %) | la TA rival se **invierte**: ±10 % / ±5 % / 0 % |

- CA 1 también anula la afinidad **propia** de quien la lleva.
- El **estado** Cancel Affinity (1 turno): con desventaja de triángulo **invierte** la afinidad que el rival
  recibe de sus skills, como CA 3, pero **no toca la propia**: quien lo tiene y lleva Triangle Adept 3 sigue con ±40 %
  en ventaja (página "Cancel Affinity (status effect)", 2026-12-24). `TODO(verificar)` con un caso real.
- Modelo del motor: un único modificador `m` por combate, que suma al que tiene
  ventaja y resta al que tiene desventaja.
  `TODO(verificar)`: que el modificador sea simétrico en el caso CA 3 (la tabla
  de la wiki solo muestra el de una de las dos unidades).

## 6. Efectividad
- **"Magia" = tomos** (los cuatro colores), no bastones ni dragones. Fuente: página
  "Magic" de la wiki (2026-12-23). Vale para "rival que usa magia", "aliado mágico"
  y la efectividad "contra rivales mágicos".
- Algunas armas hacen **débil a quien las lleva** (Loptous cuenta como dragón para
  las armas efectivas contra dragones). Si algo anula esa efectividad, no actúa.
- Atk × 1,5 redondeado hacia abajo, **antes** del triángulo (§3).
- La efectividad viene de las skills (p. ej. los arcos son efectivos contra
  voladores) y la anulan otras (p. ej. Iote's Shield). Cada skill la declarará.

## 7. Orden de los ataques

Implementado en `src/engine/combat/order.ts`.

### Contraataque
- Por defecto, el defensor contraataca si el alcance de su arma coincide con la
  distancia del combate, que es el alcance del atacante (1 = cuerpo a cuerpo,
  2 = a distancia). Fuente: página "Counterattack".
- Skills como Distant Counter / Close Counter permiten contraatacar a cualquier
  distancia; otras lo impiden (Windsweep, Firesweep, Dazzling Staff…). Si un
  efecto lo impide, no hay contraataque aunque otro lo permita; para saltarse
  el impedimento hace falta un efecto que lo **neutralice** (Null C-Disrupt).
- Los **bastones** siguen la regla general (alcance 2): contraatacan a las
  unidades a distancia. Lo confirman las notas de bastones como Exalt's War
  Staff ("si el rival inicia y el usuario no puede contraatacar…") y Diplomacy
  Staff (Vantage para bastones).
- Si el defensor no contraataca, tampoco hace su doble (el doble también es un
  contraataque).
- **Cuando la distancia no es la del arma** (páginas "Range: 2
  Style" y "Cadenza"). La distancia se da en `BattleRules.distance`:
  - Con un **Style de alcance** contraatacan los rivales cuyo alcance es esa
    distancia, los que pueden a cualquier distancia y los **acorazados** con el
    mismo alcance que el arma del atacante. En cuatro que atacan de lejos (Fell Surge, Blessed Bow, Distant Breath y
    Mahadu's Spear) el texto dice «foe is armored», sin alcance: contraataca cualquier acorazado (`anyArmor` en el
    Style). Para los efectos de las skills, el
    alcance sigue siendo el del arma; las zonas ("rivales a 3 casillas o menos") y "the number of spaces from unit's space to foe's space"
    (Iron Fighter, Storm's Eye, Black Eagle Reign, Pair Up 4…; nota "SpacesFromUnittoFoe" de la wiki) miden la distancia
    de verdad entre los dos (visto en el juego con Anathema).
  - En **Cadenza** contraatacan los que tienen el mismo alcance que el atacante,
    los que tienen el de la distancia y los que pueden a cualquier distancia.
  - Visto en el juego: Marth ataca a dos casillas y el arquero
    aparece con contraataque.

### Ataques dobles (follow-up)
- Regla por defecto: hace doble quien tiene **Spd en combate ≥ Spd del rival + 5**.
  Con la regla por defecto, como mucho dobla uno de los dos.
- Efectos que lo cambian, para cada unidad:
  - "+1" por cada efecto que **garantiza** su doble.
  - "−1" por cada efecto que **impide** su doble (sea suyo o del rival).
  - Se suman: si el resultado es **> 0**, dobla seguro; si es **< 0**, no dobla;
    si es **0**, decide la regla de la Spd.
  - Ejemplo de la wiki: dos espadas con Swordbreaker 3 una contra otra → todo se
    anula y decide la Spd.
- Otros efectos cambian la diferencia de Spd necesaria (en lugar de 5) o
  "neutralizan" efectos. Neutralizar no es cancelar: lo neutralizado deja de
  contar del todo. Null Follow-Up anula los garantizados del rival y todo lo
  que impide el doble de la unidad, sea del rival o propio (`estados.md` §5).
- Que se anule una parte de una skill no desactiva el resto de sus efectos.

### Atacar dos veces (armas Brave)
- La unidad da **dos golpes seguidos** en cada ataque suyo. La mayoría de armas
  lo hacen solo **al iniciar** el combate.
  - Inicia sin doble: Unidad → Unidad → Rival.
  - Inicia con doble: Unidad → Unidad → Rival → Unidad → Unidad.
- Impedir el doble **no** impide atacar dos veces: son efectos distintos.

### Vantage y Desperation
- **Vantage**: el defensor contraataca **antes** del primer ataque del atacante.
  Con un arma Brave activa, da sus dos golpes. Vantage no da contraataque: si
  el defensor no puede contraatacar, no hace nada.
- **Desperation**: la unidad hace su doble **inmediatamente** después de su
  primer ataque. También funciona con dobles garantizados por skills. Hay
  efectos parecidos para el defensor (p. ej. Holy War's End): su doble va justo
  después de su contraataque.
- Si un Desperation de un arma y otro de una skill están activos a la vez, no se
  anulan entre sí contra skills que lo desactivan (p. ej. Hardy Bearing).
- Estos efectos cambian la **prioridad** (el orden), y skills como Hardy Bearing
  o las "Slam" los neutralizan. Los dobles garantizados no cambian el orden.

### Regla general del orden
Sale de la plantilla "InteractionPriority" de la wiki, que da el orden exacto
en cinco casos (todos están en las pruebas):

1. Prioridad: atacante y luego defensor; con Vantage, primero el defensor.
2. Cada unidad da su primer ataque, por prioridad. Si su doble es inmediato
   (Desperation y similares), lo da justo después de su primer ataque.
3. Los demás dobles van al final, en el mismo orden de prioridad.
4. Con "ataca dos veces", cada ataque son dos golpes seguidos.

| Caso (las dos unidades doblan)                        | Orden              |
|-------------------------------------------------------|--------------------|
| Sin efectos                                           | A → D → A → D      |
| Atacante con Desperation                              | A → A → D → D      |
| Defensor con Vantage                                  | D → A → D → A      |
| Desperation contra Vantage (gana Vantage)             | D → A → A → D      |
| Defensor con Holy War's End                           | A → D → D → A      |
| Desperation contra Holy War's End (gana Desperation)  | A → A → D → D      |

- La plantilla "Follow-up before counter" añade: un defensor con Vantage y doble
  inmediato da sus dos ataques antes que el atacante (D → D → A → A).
- `TODO(verificar)`: defensor con Vantage y doble inmediato contra un atacante
  con Desperation. La regla general da D → D → A → A.
- El Vantage de **Paranoia** es un estado más, comprobado en el juego (`estados.md`).

### Potent Follow
Fuente: página "Potent Follow" y notas de Potent 4 / Potent Finish
(2026-12-19), y un combate real. Pruebas: `tests/engine/modernos.test.ts`,
`tests/engine/reglas-videos.test.ts` y `tests/engine/cruce-a6-a8.test.ts` (4 combates iguales en arcticsilverfox).
- Un golpe extra que hace un X % del daño del golpe (hacia abajo). Con
  doble o "ataca dos veces", X = 40 %; sin ellos, el % mayor (80 %; algunas
  skills llegan a 100 % o 150 %).
- **El % va después de las reducciones** (% y fijas) y antes del tope. Visto en un combate
  real: 110 de daño, −40 % = 66, −40 = 26, y el 50 % de 26 = **13**, lo que enseña el juego; con el %
  primero saldría 0. Es lo que dice la wiki ("X % del daño del ataque normal").
- Condición de Potent 4: Spd ≥ Spd del rival + (diferencia necesaria −
  25). No cuentan los dobles garantizados ni impedidos: impedir el doble
  no impide este golpe.
- Si la unidad hace doble, el golpe extra va **siempre pegado** a él:
  nada se mete entre los dos (ni el doble del rival, ni con Vantage, ni con
  Brave, que da los dos golpes del doble y después el extra). Solo si no
  hace doble ocupa el lugar del doble: después del ataque del rival o, con
  doble inmediato (Desperation), justo después de su primer ataque.
  Confirmado jugando; pruebas en `modernos.test.ts`. El defensor solo lo
  hace si contraataca. Es un solo golpe aunque la unidad ataque dos veces.
- Es un **ataque doble normal**: cuenta como tal para el alcance de las
  reducciones y los cambios del contador, y puede activar el Special.
  Confirmado jugando.
- **Ataques seguidos** (Deflect Magic / Melee / Missile): si ocupa el lugar
  del doble (la unidad no dobla), no cuenta como ataque seguido aunque vaya
  pegado a otro golpe suyo (Desperation, Brave). Si va después de un doble
  normal, sí (descubierto por la comunidad
  con los Deflect). El motor lo aplica a todo el alcance "ataques
  seguidos"; `TODO(verificar)`: Urvan usa el mismo alcance.
- Con varios efectos, cuenta solo el mayor ("only highest value applied").

- **Desperation dado al rival** (Great Aether, Urvan con su refinado de efecto):
  el rival hace su doble antes del contraataque de la unidad.
- **Anular solo la Desperation del rival** (Ostian Backbone), o solo los cambios
  de prioridad que dan las skills de una de las dos unidades.

### Diferencia de Spd para el doble
- Por defecto 5. Algunos efectos la cambian para la unidad o para el rival:
  el estado "el rival necesita 10 más" o Frozen (la unidad necesita X más y
  el rival X menos, con X = 10 + diferencia de Def × 2). Se suman.

### Desactivar los cambios de prioridad (Hardy Bearing)
- Con Hardy Bearing en cualquiera de los dos, no actúan Vantage, Desperation
  ni el doble inmediato del defensor, de ninguno de los dos. Comprobado con
  arcticsilverfox (Hardy Bearing 3 contra Vantage 3).

## 8. Specials

### Cooldown
- El Special necesita que su **contador** llegue a **0**. Al activarse, el
  contador vuelve a su máximo.
- Cada golpe que la unidad **da**, y cada golpe que **recibe**, baja su contador
  en 1 (la "carga" por defecto).
- **Acelerar / ralentizar** (p. ej. Killing Edge+: −1; Lightning Breath+: +1)
  cambia el **cooldown máximo**. Nunca baja de 1.
- **Carga en combate:** "+1 de carga por golpe" (Heavy Blade, Steady Breath…) y
  "−1 de carga por golpe" (Guard…):
  - Los "+1" **no se acumulan** entre sí (cuenta solo el mayor); los "−1"
    tampoco.
  - Un "+1" y un "−1" sobre la misma unidad se anulan.
  - Con −1 neto la carga es 0: el contador no baja en ese golpe.
- Otras skills cambian el contador **actual** (no el máximo), dentro o fuera del
  combate. No pueden subirlo por encima del máximo.
- **Tempo** (notas de Atk/Def Tempo 3 y Spd/Res Tempo 4):
  "neutraliza la carga +X del rival y la −X propia". Los +1 / −1 anulados no
  cuentan antes de compensarse: Heavy Blade (+1) y Guard (−1) suman 0, pero
  si el rival tiene Tempo queda −1.
- **Cambios fijos del contador durante el combate** (
  Twofold Pulse, Flow Guard 4, Counter Fighter, Atk/Spd Scowl 4, Pulse
  Follow): "contador −X antes del primer ataque de la unidad", "antes de su
  primer ataque doble" o "antes del primer ataque del rival". Se aplican
  justo antes de ese golpe, se suman entre skills y el contador queda entre
  0 y el máximo. La carga por golpe no los cambia.

### Activación
Implementado en `src/engine/combat/simulate.ts` y `combat/specials.ts`.

- **Ofensivos** (Luna, Glimmer…): se activan en un golpe de la unidad si el
  contador está en 0 en ese momento. Si la unidad recibe un golpe con el
  contador en 0, sigue en 0 y espera a su siguiente golpe.
- **Defensivos** (Pavise, Aegis…): se activan al **recibir** un golpe con el
  contador en 0 y si la distancia del combate es la suya. Si no se cumple la
  distancia, siguen listos.
- Al activarse, el contador vuelve al máximo y ese golpe no lo carga. Si no se
  activa, el golpe carga como siempre. En un mismo golpe pueden activarse el
  ofensivo de uno y el defensivo del otro.
- Un efecto de Special que "suma daño" (p. ej. Wo Dao+) no hace nada si el
  Special equipado es defensivo.
- **Specials defensivos que no miran la distancia** o que miran el alcance del
  arma del rival en vez de la distancia del combate: lo dice cada uno en sus
  datos (`againstRange`).
- Un Special que reduce daño con condición "rival a 2 casillas" no se activa
  contra un contraataque a distancia 1 (p. ej. Aegis contra Close Counter): la
  distancia es la del arma de quien inicia el combate.
- `TODO(verificar)` con un caso real: que el golpe que activa el Special no
  carga el contador (así lo modela el motor).

### Fórmula de cada familia
Las descripciones de la base de datos de la wiki y la página "Skill families/
Specials" agrupan los Specials por familias. En los datos (`special` de cada
Special en `data/skills/specials.json`) se escriben así:

| Familia (ejemplos)                     | Efecto en el golpe                            | Fuente / estado |
|----------------------------------------|-----------------------------------------------|-----------------|
| Star: Glimmer, Night Sky, Astra        | + ⌊DañoBase × X %⌋                            | Ejemplo resuelto de Glimmer en "Damage calculation" |
| Flame / Ice / Dragon / Wind: Bonfire, Iceberg, Draconic Aura… | + ⌊stat en combate de la unidad × X %⌋ | Descripción; redondeo `TODO(verificar)` |
| Moon: Moonbow, Luna (y Aether)         | + ⌊Def/Res en combate × X %⌋, sin la casilla defensiva | Visto en el juego (Magic Light) |
| Revenge: Reprisal, Vengeance           | + ⌊HP que le faltan × X %⌋ (al activarse)     | Nota de la página de Vengeance |
| Sun: Noontime, Sol (y Aether)          | Cura ⌊daño final × X %⌋, sin pasar del máximo | "Daño final" según las notas de Sol/Aether; redondeo y daño sobrante `TODO(verificar)` |
| Reducción: Buckler, Pavise / Holy Vestments, Aegis | Reducción porcentual de X % (se multiplica con las demás) si la distancia es 1 / 2 | Ejemplo completo de "Damage calculation" (Escutcheon) |
| Miracle                                | Sobrevive con 1 HP a un golpe letal si tenía más de 1 HP; solo un golpe | Plantilla "Survive with 1 HP" |

- Miracle: con exactamente 1 HP no se activa. Un golpe que no es letal no lo
  gasta.
- **Sobrevivir con 1 HP sin Special** (plantilla "Survive
  with 1 HP", Wild at Heart): una vez por combate y con más de 1 HP. Va antes
  que Miracle y no gasta su contador. Lo anula "neutraliza los efectos de
  sobrevivir con 1 HP que no son Specials" (Fatal Smoke 4 y su estado). Con Váli y el anillo de
  Roy, o el mismo efecto dado por un aliado: el primer golpe mortal la deja en 1 HP sin activar su
  Special (Invincible Sister), y un segundo la derrota (confirmado por quien juega, 2026-12-26).
- La curación del Special (Sol) no funciona con Deep Wounds (§9). Comprobado
  con arcticsilverfox (Fatal Smoke 4 contra Sol).

| Familias nuevas | Efecto | Fuente |
|---|---|---|
| Stat del rival: Ruptured Sky | + ⌊X % de un stat del rival⌋; otro % contra ciertas armas (dragones y bestias: 40 %) | Descripción; comprobado con arcticsilverfox |
| Varias fórmulas a la vez: Lunar Flash II | se suman (20 % de la Def/Res del rival + 20 % de su Spd) | Descripción |
| El mayor de los dos: Archrival | + ⌊X % del mayor entre el Atk de la unidad y el del rival⌋ | Descripción (2026-12-22) |
| % según una condición: Archrival, Logic, Nimble / Sturdy Beast | una fórmula con `if`: 70 % + 10 % si se cumple = 80 %, sumados antes de redondear | Descripción (2026-12-22) |
| Fija | + X | Para Specials de daño fijo |
- Galeforce y los demás Specials de "después del combate": `mapa.md` §10.

### Specials de área (Blazing / Rising / Growing…)
- Se activan **antes del combate que inicia la unidad**, si el contador está en 0.
- Daño a cada objetivo: **multiplicador × (Atk de la unidad − Def/Res del
  objetivo)** (p. ej. Blazing Wind: 1,5×). Def si el arma es física, Res si es
  mágica.
- Les afectan los bonus y penalizaciones visibles y los efectos de "usar la
  menor de Def/Res" que no son solo "durante el combate".
- **No** les afecta el **triángulo de armas** ni los bonus "durante el combate". Los de **Ally Support** (§10) son de
  esos: no bajan el daño de área. El +7 de rango 1 de Summoner Duels sí cuenta (`summoner-duels.md`).
- Es "daño fuera de combate": **no puede dejar a una unidad en 0 HP**.
- El daño extra de los efectos de Special (p. ej. Wo Dao+) **sí** se suma a
  todos los objetivos.
- **Modificadores del área** (plantillas `AoEDamageReduction` y
  `FlatAoEDamageReduction` de la wiki):
  1. área + ⌊daño extra que también actúa en el área⌋ (Wo Dao+, Treachery,
     Dominance, Hexblade y los que dicen "incluido el área");
  2. reducciones % de área (Dodge, Dragon Wall, Close Call, "Reduce AoE
     damage taken"), multiplicadas;
  3. reducciones fijas de área;
  4. nunca deja en 0 HP.

  Se evalúan antes del área, con los HP de antes del área y los stats de
  fuera del combate, y solo con los efectos de área de cada skill.
  **Orden y redondeo confirmados** con un combate real de Aether Raids: Crusader's Heir contra
  cinco rivales con −80 % de área. 125 → 25, 119 → 24 y 113 → 23 (lo que queda, hacia arriba), y a Héctor,
  con dos reducciones fijas de 15 además del 80 %, 78 → 16 → 0.
- **Exposure también suma +10 al área**, antes de las reducciones (el mismo combate).
- Al activarse, el contador vuelve al máximo y el combate sigue normal.
- **El multiplicador se redondea hacia abajo**, confirmado con los pronósticos de
  dos casos: (71 − 28) × 1,5 = 64,5 → 64, + 25 de Sacred Ambition = **89**
  (visto en el juego), y (71 − 32) × 1,5 = 58,5 → 58, + 25 = **83** (visto en el juego).
- `TODO(verificar)`: si se aplica la efectividad o la casilla defensiva (el motor no las
  aplica) y si los negativos pasan a 0 (el motor da 0). La wiki no lo dice; un
  caso real con Blazing Light lo resolvería.
- **A quién alcanza**: a todos los rivales de su zona, cada uno con su propio daño
  (sus stats, sus reducciones y sus skills). Las zonas, en `mapa.md` §5. La
  calculadora solo tiene un objetivo.
- **Con Savior** (página "Savior"; visto en el juego): el área va **antes** que Savior.
  Quien entra a proteger recibe ese daño solo si estaba en la zona. El mapa lo
  sabe; en la calculadora se marca a mano: con `out-of-area`, el Special se gasta
  pero no le hace daño.
  Los dos casos se han visto en el juego.
- **En Cadenza no se activa** (página "Cadenza"): el contador se queda en 0,
  listo para la próxima acción (visto en el juego). Con los Styles que atacan de lejos sin moverse
  (Emblem Lyn, Blessed Bow, Ennea Fire EX…), tampoco: lo dice su texto. Con los que solo cambian el alcance (Bolt Axe,
  Alcance 2, Wind Sword…) sí: su texto no lo impide, y así se ve en el tráiler oficial de Camilla: Of Revelation (Bolt Axe Style
  a 2 casillas: `19+99×3`).

## 9. Después del combate
- Orden según §1: primero daño y curación, luego estados, luego bonus,
  penalizaciones y cambios de cooldown.
- El daño y la curación de después del combate **se suman** en un único cambio
  neto antes de aplicarse (p. ej. Fury −6 y una curación +7 = +1). La
  curación no pasa de los HP máximos.
- Es **daño fuera de combate**: nunca deja a una unidad en 0 HP (como mucho,
  en 1). Confirmado en las páginas "Fury" y "Poison Strike" de la wiki.
- Solo actúan las skills de una unidad que **sobrevive** al combate. Las partidas reales lo confirman para lo que se deja al rival y
  a los que tiene cerca (Smoke, Seal). **Primera excepción: "si la unidad atacó"** (dagas, bastones, Speedtaker, Essence Drain): no
  pide sobrevivir (página "If unit attacked" y plantilla IfUnitAttacked; la nota de Poison Strike lo confirma con Deathly Dagger refinada), salvo
  que el texto pida además haber iniciado el combate (plantilla IfUnitInitiates). Si pide "iniciar o tener un aliado cerca", a quien cae solo le vale el aliado. **La segunda es lo que un Special reparte entre los aliados** "si se activó"
  (`evenIfDefeated`): lo dicen los textos de Fire Emblem, Hero's Blood, Shining Emblem, Chivalric Aura, Holy Knight Aura y II, Gifted Magic II, Sacred Wind y
  Righteous Wind, y se ve en el juego con Ascendant King, que no lo dice: Alfonse cae y sus cuatro aliados reciben Great Talent +4
  (`trailers.json`, "edelgard-alfonse"). Por la misma regla, también True Bane, Makings of a King, Crusader's Heir y Holy Knight Glow.
  `TODO(verificar)`: si lo que un Special deja a los **rivales** (Great Aether, Holy Panic…) también llega cuando cae quien lo lleva; ahora, no.
- Fury actúa aunque la unidad no haya atacado (p. ej. un tomo atacado a
  distancia 1 sin Close Counter). Poison Strike solo si la unidad inició.
- Implementado en `src/engine/battle.ts` (paso 5 de `runBattle`).
- **Orden**: daño y curación → estados que se dejan
  (Fatal Smoke 4: Deep Wounds y la anulación de "sobrevivir") → cambios del
  contador (Special Spiral 4: −2 si su Special se activó; Prof's Guidance
  Skill: −1). El contador queda entre 0 y el máximo.
- **"Si su Special se activó en este combate"**: condición que solo vale en
  bloques de después del combate (se mira al final, no al empezar).
- **Deep Wounds**: impide la curación en combate (Sol, "cura X por golpe",
  al empezar) y la de después. Algunas skills reducen su efecto un X %
  (Special Fighter 4: 50 %): se cura ⌈X % de la curación⌉ (hacia arriba,
  confirmado jugando). **En Garde**: anula todo el daño de fuera del combate (el de después, el
  de las skills del mapa y el de Divine Vein Flame), menos el de los Specials de área.
- **Las condiciones de HP de después del combate** (Bunny Fang: "si tiene 75 % de HP o menos") ven ya la curación y
  el daño de después del combate (página "Skill interaction").
- **Specials que reducen "una vez por combate"** (Flame Wall): con un Twin Save (los 8 de la ranura C, For the True King y Loyalist Axe
  refinada) pueden actuar dos veces. Un Special defensivo normal, como Pavise, no se duplica con ellas; con Shield Fighter y
  Hardy Fighter, sí (plantilla "Twin Special DR"). Con esas dos **se repite también lo demás que hace el Special** (notas de las dos skills): lo que
  devuelve Ice Mirror y lo que suman Ice Mirror II y Negating Fang cuentan dos veces. `TODO(verificar)`: el número en el juego.

### Lo que llega a otras unidades, y los movimientos
Fuente: páginas de cada skill y "Smoke", "Seal", "Fire Emblem", "Truly
Instigated" y "Savior" de la wiki, 2026-12-23.
- **Orden**: daño y curación → estados (dejar y quitar) → bonus y penalizaciones de
  stats → contador → movimientos.
- **Bonus y penalizaciones**: de cada stat solo cuenta el mayor. Un −7 sobre un −5
  deja −7; un −5 sobre un −7 no cambia nada.
- **Efectos sobre un grupo** ("los rivales a 2 casillas o menos del objetivo"): las
  distancias son las de durante el combate, antes de los movimientos. "Del objetivo"
  no incluye al propio objetivo (Smoke). El daño nunca derrota.
- **Movimientos**: alejarse (Hit and Run), arrastrar (Drag Back), cambiarse de sitio
  (Lunge) y empujar (Knock Back, Repel). Solo ocurren si todos los que se mueven
  pueden entrar en su casilla; si no, nadie se mueve. Con Savior no se mueve nadie.
  - **Si uno de los dos cae, no hay movimiento** (confirmado jugando).
  - `TODO(verificar)`: qué pasa si atacó en diagonal: el motor no lo mueve.
  - **Con su pareja de apoyo** (Constant Dagger): se cambian de sitio la unidad y la pareja, con las mismas reglas: los dos tienen
    que poder estar en la casilla del otro. `TODO(verificar)`: que tampoco se cambien si el rival cayó.
- En el código: `runBattle` dice qué efectos hay (`groupEffects`, `moves`) y
  `src/engine/map/aftermath.ts` los aplica en el tablero.

### Curación en combate
Fuente: notas de Counter Fighter, Potent Finish, Special Fighter 4 y de
Deep Wounds en la wiki (2026-12-19).
- "Cura X HP al hacer daño" o "un X % del daño hecho" (con `on: special`,
  solo cuando se activa su Special): después de cada golpe de la unidad que
  haga daño. Se suma a la de Sol y no pasa del máximo.
- **Un golpe que hace 0 de daño también cura**. El texto oficial de la mayoría de estas skills lo
  dice expresamente (96 de las 156 que hay en la tabla de la wiki el
  2026-12-22). `TODO(verificar)`: las otras 60 (Patience, Counter Fighter,
  Potent Finish, Binding Barrier…) no lo mencionan; el motor las trata igual.

---

### Mecánicas de skills recientes
Fuente: página de cada skill en la wiki, 2026-12-22. Pruebas con números a
mano: `tests/engine/teams.test.ts` y `tests/engine/team-battles.test.ts`.

- **Resonance**: al empezar el combate pierde el 20 % de (HP máximos − 20), si
  puede atacar; en cada golpe hace daño extra = HP perdidos desde que empezó
  el combate × 2 (mínimo 6, máximo 12) y rebaja las reducciones % del rival según
  esos HP perdidos. Los dos valores cambian golpe a golpe.
- **Potent Follow "sube a 100 %"** (Lady Knight): si se activa un Potent
  Follow de menos, pasa a ser del 100 %.
- **El daño del rival se calcula al X %** (Black Eagle Reign, 50 %): va después de las
  reducciones, como el % de Potent Follow (§3).
- **Sin límite de veces** (Fell Barrier): las reducciones % del Special que actúan una o dos veces por combate actúan siempre; visto en el
  tráiler oficial de Camilla (el 40 % de Armored Ice Cap, en los tres golpes). No vale para las del anillo ni para las de "primer ataque".
- **Reducciones "N veces por combate"**: las del Special que actúan una vez
  pueden actuar dos con Prof's Guidance, Fell Spirit o los Twin Save. No vale
  para las del anillo.
- **Special defensivo dos veces en el mismo golpe** (Shield Fighter): el
  porcentaje se aplica otra vez a lo que queda; después va su −7.
- **Sobrevivir con 1 HP y anular el daño** (Hirsute Lance): desde ese golpe,
  los golpes de las dos unidades hacen 0 en ese combate.
- **Contador antes del Special de área** (Sacred Ambition, Azure Impetus…): se
  mira fuera del combate, así que puede activar un área que no estaba lista.
- **"Ataca dos veces" se decide antes** que el resto de efectos que no son de
  stats: Atk/Res Aria y Rally Spectrum lo miran, venga de donde venga.
- **Efectividad dada o anulada** por skills y estados: se suma a la del arma y
  se quita por tipo (volador, acorazado, dragón…).

---

## 10. Apoyo entre aliados (Ally Support)

Fuente: https://feheroes.fandom.com/wiki/Ally_Support (consultada el
2026-12-19) y lo visto en el juego. No es el Summoner Support (stats.md §6):
este no cambia la ficha, solo da bonus **durante el combate**.

- Dos héroes del jugador se eligen como compañeros (cada uno tiene uno solo).
  El rango empieza en C y sube jugando mapas juntos: C, B, A, S y S+ (S+ solo
  si uno es un héroe Entwined o se le usó su Bouquet).
- En combate, con el compañero **adyacente** la unidad gana +2 en los stats de
  su rango; con el compañero **a dos casillas**, +1:

| Rango | Stats con bonus |
|---|---|
| C | Res |
| B | Def/Res |
| A | Spd/Def/Res |
| S | Atk/Spd/Def/Res |
| S+ | Atk/Spd/Def/Res +2 si el compañero está desplegado (a cualquier distancia) |

- **Héroes Entwined y ramos** (Bouquets; páginas "Category:Entwined Heroes" y
  "Bouquets", consultadas el 2026-12-23): además del rango S+, la pareja recibe
  otros **+2 en dos stats** cuando el apoyo le llega: Sharena Atk/Spd, Ash
  Atk/Def, Takumi Spd/Def, Ninian Spd/Res y Cai Def/Res.
- **Dos ramos a la vez** (notificación "What Are Entwined Heroes?" de la wiki, 2026-12-24): si los dos de la
  pareja lo dan, cuentan los dos, pero en cada stat solo uno (+2, no +4). Encaja con lo visto en el juego: Takumi
  (Spd/Def) recibe +2 también en Atk. En el motor, `bouquet` lleva entonces tres o cuatro stats; la
  pantalla de **Equipos** solo deja elegir dos.
- **Solo S+ quita el límite de distancia** (confirmado jugando). Con rango S o menos, a 3 casillas o
  más no hay ningún bonus, ni el del rango ni el del ramo. A 2 casillas se suman el +1 del rango y el
  +2 del ramo.
- **En el motor**: en la unidad cercana que es la pareja,
  `allySupport` (el rango) y `bouquet` (los dos stats). Se suma como bonus de
  combate, antes que las skills. Confirmado en el juego: con una
  pareja a S+ y el ramo de Sharena, +4/+4/+2/+2 en todos sus combates.

- **Queensblade y Breezy Spear** desactivan «support effects» de las dos unidades: en ese combate no cuentan las skills que piden una pareja
  de apoyo (Lordly Lance, Observant Staff+; plantillas "Ally Support neutralization" y "SupportPartner"), y nadie tiene los stats de
  esta tabla ni los del ramo (efecto `disable-support`). El Summoner Support, que va en la ficha, se queda.
- Solo cuenta si las dos unidades son del jugador.
- Hay skills que usan al compañero de apoyo (por ejemplo, el estado Bonded de
  algunos Specials). Se documentan con cada skill.
- En la ficha, el rango se ve como una insignia junto al retrato.
- **Con la opción "Lv.40, No Support"** no da stats, pero la pareja sigue siéndolo: las skills que
  la piden funcionan igual (confirmado jugando).
- En el mapa, la pareja, el rango y el ramo se eligen en **Equipos** y la distancia
  sale del tablero. En la calculadora se da en los datos del aliado que es su pareja.

## 11. Savior

Fuente: página "Savior" de la wiki y las de sus skills, 2026-12-23, y
cuatro combates reales con Savior. En el código, `src/engine/map/savior.ts`.

- **Qué hace**: si un rival ataca a un aliado cercano, la unidad combate en su lugar,
  **en la casilla del aliado**. Al acabar, cada uno está donde estaba.
- **Cuándo**: después del Special de área (§8) y antes del combate.
- **Contra quién** depende de la skill: por distancia o por armas (Near, Far,
  Physical, Magic). Está como dato en el campo `savior` de la skill o del estado.
- **No se activa** si:
  - dos o más unidades podrían proteger al mismo aliado;
  - quien protege no puede estar en esa casilla por el terreno;
  - una skill o un estado lo impide (Undefended, Erosion…). Null Undefended anula
    Undefended;
  - la unidad tiene dos o más estados que dan Savior. Si lleva una skill de Savior,
    vale la skill y no el estado.
- **En ese combate**, quien protege no tiene el Def/Res +7 de rango 1
  (`summoner-duels.md` §1), y el protegido cuenta como si estuviera a su lado. Sus
  skills actúan si están activas en combate.
- El protegido **no recibe** los efectos de después del combate, y nadie se mueve.
- Time's Grip y Feud no impiden Savior.
- `TODO(verificar)`: para los demás (el atacante, por ejemplo), a qué distancia está el
  protegido. El motor lo deja en su casilla. No cambia ninguno de los combates
  reales comprobados.
- `TODO(verificar)`: Ornate Bow mira el arma y el movimiento del aliado atacado, no los
  de quien lo protegería.

## Casos que ayudan
Cualquier combate real con Luna/Moonbow, Miracle, Aether o Fury sirve para cerrar los `TODO(verificar)` de arriba
(cómo escribirlo, en `tests/golden/README.md`).
