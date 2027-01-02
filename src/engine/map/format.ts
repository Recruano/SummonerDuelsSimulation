/**
 * Formato de los efectos de mapa: lo que una skill o un estado hace fuera del
 * combate. Son dos clases de bloque que van en la misma lista `effects` que los
 * de combate (SkillEffectBlock); `runBattle` no los mira.
 *
 * - MapBlock (`when: 'on-map'`): algo que pasa en un momento (al empezar el
 *   turno, después de actuar, con una asistencia, al pulsar un botón…).
 * - PropertyBlock (`when: 'always'`): lo que la unidad puede hacer mientras se
 *   cumpla la condición (Canto, moverse junto a un aliado, frenar rivales…).
 *
 * Reglas, orden y fuentes en docs/mecanicas/mapa.md §7–§11; cómo escribirlos, en
 * scripts/skills/GUIA.md.
 */
import type { Amount, AfterCombatTarget, AssistKind, CombatStatAmounts, CombatStatKey, Comparison, NearbyFilters, SkillCondition, SkillEffectBlock, SituationFlag, WeaponRange } from '../types';

// ── Momentos ─────────────────────────────────────────────────────────────

/**
 * - 'start-of-turn': al empezar el turno.
 * - 'start-of-phase': "al inicio de la fase del jugador o de la enemiga". En
 *   Summoner Duels las dos fases son una y actúa a la vez que el anterior, una
 *   sola vez; la diferencia es que False Start no lo frena.
 * - 'after-start-of-turn': justo después de todo lo anterior.
 * - 'after-start-veins': después de ponerse las Divine Veins de los momentos de antes.
 * - 'after-acting': al terminar la acción, después de Canto si lo hay.
 * - 'assist': con una asistencia (ver AssistTrigger), ya con todos en su sitio.
 * - 'after-combat': después de un combate que inició la unidad, ya con los
 *   movimientos de después del combate hechos (Raging Storm).
 * - 'ally-combat': después de un combate que inició un aliado ('ally'), ya con todos en su sitio.
 * - 'ally-assist': después de una asistencia que usó un aliado ('ally'); la unidad no tiene
 *   por qué ser su objetivo.
 * - 'ally-acted': cuando un aliado ('ally') termina su acción, después de su Canto y de su
 *   'after-acting'; no si se la acabó un efecto.
 * - 'canto': al activarse Canto, antes de moverse.
 * - 'ally-fell': después del combate en que cae un aliado ('ally'; solo sirve para poner Divine Veins, a la
 *   vez que las demás de después de ese combate). Aquí 'foe-initiates' dice que lo inició el rival.
 * - 'button': al pulsar el botón Duo o Harmonized.
 */
export const MAP_MOMENTS = ['start-of-turn', 'start-of-phase', 'after-start-of-turn', 'after-start-veins', 'after-acting', 'assist', 'after-combat', 'ally-combat', 'ally-assist', 'ally-acted', 'canto', 'ally-fell', 'button'] as const;
export type MapMoment = (typeof MAP_MOMENTS)[number];

/** Con qué asistencias actúa un bloque del momento 'assist'. */
export interface AssistTrigger {
  /** 'used' = la unidad la usa; 'received' = la recibe; sin el campo, las dos. */
  readonly as?: 'used' | 'received';
  /** Clases de asistencia; sin el campo, cualquiera. */
  readonly kinds?: readonly AssistKind[];
}

/** Momentos con otra unidad además de la propia: en ellos valen 'ally' y 'both'. */
export const PAIR_MOMENTS: readonly MapMoment[] = ['assist', 'ally-combat', 'ally-assist', 'ally-acted'];
/** Momentos en que se puede poner una Divine Vein alrededor de 'ally'. */
export const VEIN_ALLY_MOMENTS: readonly MapMoment[] = [...PAIR_MOMENTS, 'ally-fell'];

/** Marcas que se pueden mirar fuera del combate; las demás dependen del rival. */
export const MAP_FLAGS: readonly SituationFlag[] = [
  'transformed', 'map-effect-used', 'acted', 'fought', 'fought-before', 'area-hit', 'used-assist', 'used-special', 'got-assist', 'just-fought', 'special-hit-many', 'canto', 'other-savior', 'style', 'style-resting', 'in-zone', 'team-icicle', 'team-ice', 'team-any-ice',
  'rough-nearby', 'own-divine-vein', 'any-divine-vein', 'partner-in-team', 's-plus-pair', 'ally-pair', 'ally-pair-nearby',
  'team-fought', 'team-fought-twice', 'team-lost', 'team-lost-twice', 'team-lost-before',
];

/** "Una vez por turno", "dos veces por turno", "una vez por mapa". */
export interface MapLimit {
  readonly times: number;
  /** 'rest' = al activarse descansa 2 turnos, contando ese: usado en el 1, vuelve en el 3. */
  readonly per: 'turn' | 'map' | 'rest';
  /** La cuenta es de todo el equipo, no de la unidad. */
  readonly team?: true;
  /** Solo se gasta si le llega a alguien (Heavy Burden). */
  readonly ifReached?: true;
}

// ── A quién ──────────────────────────────────────────────────────────────

/**
 * 'unit' = quien lleva la skill; 'ally' = la otra unidad de la asistencia (quien
 * la recibe o quien la usó) o, en 'ally-combat', 'ally-assist' y 'ally-acted', el aliado que combatió,
 * asistió o terminó su acción.
 */
export type MapTarget = 'unit' | 'ally' | MapGroup;

/**
 * Un grupo de unidades. Se resuelve en este orden: `among`, filtros, los más
 * cercanos, los de mayor (o menor) stat y, por último, los de alrededor
 * (`spread`). Si hay empate en "los más cercanos" o en el stat, valen todos; con
 * `mostHp`, ninguno.
 */
export interface MapGroup extends NearbyFilters {
  readonly who: 'allies' | 'foes';
  /** Con 'allies', también la propia unidad (si cumple los filtros). */
  readonly withUnit?: true;
  /**
   * Desde quién se mide: la unidad (por defecto), el otro de la asistencia o
   * los dos (vale estar cerca de cualquiera; los más cercanos, de cada uno).
   */
  readonly around?: 'unit' | 'ally' | 'both';
  /** Solo entre estos. */
  readonly among?: MapGroup;
  readonly range?: WeaponRange;
  /** Con HP comparados con los de la unidad ("con menos HP que ella") o, con `ofMax`, con sus HP máximos. */
  readonly hpIs?: { readonly op: Comparison; readonly plus?: number; readonly ofMax?: true };
  /** Con HP máximos comparados con los de la unidad. */
  readonly maxHpIs?: { readonly op: Comparison; readonly plus?: number };
  readonly nearest?: true;
  /** Los que están más cerca de algún rival suyo. */
  readonly nearestToFoes?: true;
  /** Los que tienen más (o menos) de la suma de esos stats. */
  readonly highest?: readonly CombatStatKey[];
  readonly lowest?: readonly CombatStatKey[];
  /** Con `highest`: los stats "al empezar la batalla", sin bendiciones, Great Talent ni bonus. */
  readonly atStart?: true;
  /** Comparten algún juego de origen con la unidad (botones Harmonized). */
  readonly sameTitles?: true;
  /** Con `sameTitles`: valen también los que tengan alguno de estos estados (Lyn: Earth and Sky). */
  readonly orStatus?: readonly string[];
  /** Ya actuaron y ahora mismo no pueden volver a hacerlo: a quién sirve darle otra acción. */
  readonly spent?: true;
  /** Aún pueden actuar en este turno. */
  readonly canAct?: true;
  /** Sin contar a la caballería de alcance 2 (a quien muchos «puede moverse 1 más» no le sirven). */
  readonly notRangedCavalry?: true;
  /** Con el contador de Special en su máximo; `charged`: con N menos que su máximo. */
  readonly specialAtMax?: true;
  readonly charged?: number;
  /** Con el contador de Special en N o menos; `attackSpecial`: con un Special que se activa al atacar. */
  readonly countAtMost?: number;
  readonly attackSpecial?: true;
  /** Con N efectos Bonus o más, sin contar los de stats; `mostBonuses`: los que más tienen (al menos uno). */
  readonly bonusesAtLeast?: number;
  readonly mostBonuses?: true;
  /** Lleva una skill que puede activar Savior. */
  readonly savior?: true;
  /** Sin contar al otro de la asistencia, o solo él ("si el objetivo es de infantería"). */
  readonly notAlly?: true;
  readonly isAlly?: true;
  /** Con algún compañero de su equipo a N casillas o menos (Mass Confusion). */
  readonly besideOwn?: number;
  /** Sin ningún compañero de su equipo a N casillas o menos ("que no esté al lado de otro rival" = 1). */
  readonly apartOwn?: number;
  /** Son pareja de apoyo de otro aliado de su equipo, no de la unidad. */
  readonly pairedApart?: true;
  /** No lleva Sing, Dance ni nada que cuente como tal. */
  readonly notRefresher?: true;
  /** Solo el que más HP tiene; si hay empate, nadie. */
  readonly mostHp?: true;
  /** Los que menos HP tienen; los que más daño han recibido (HP máximos − HP). Si empatan, todos. */
  readonly leastHp?: true;
  readonly mostDamaged?: true;
  /** Si al llegar aquí queda más de uno, nadie ("si solo hay un aliado con la Def más alta"). */
  readonly onlyOne?: true;
  /** Si nadie cumple los filtros, la propia unidad (con `mostHp`, un empate no cuenta como nadie). */
  readonly orUnit?: true;
  /** Solo si en ese otro grupo no hay nadie: "si no, …" (Light Is Time). */
  readonly ifNone?: MapGroup;
  /** Solo si su equipo lleva como mucho estas unidades con su tipo de movimiento (Tactic). */
  readonly sameMoveAtMost?: number;
  /** Y también los de su mismo equipo a N casillas o menos de cualquiera de ellos. */
  readonly spread?: number;
}

// ── Qué hace ─────────────────────────────────────────────────────────────

/** Casillas donde se pone una Divine Vein. */
export type VeinArea =
  /**
   * A `within` casillas o menos de la unidad (o entre `from` y `within`), de su objetivo
   * o, en una asistencia, del otro ('ally').
   */
  | { readonly within: number; readonly from?: number; readonly around?: 'unit' | 'target' | 'ally' }
  /** Cuadro de `square` × `square` casillas centrado en la unidad o en su objetivo. */
  | { readonly square: number; readonly around?: 'unit' | 'target' }
  /**
   * Fila de `line` casillas centrada en el objetivo, cruzada respecto al ataque (Lady Knight);
   * con `rows` 2, también la de detrás. Si el ataque no es recto, van en diagonal.
   */
  | { readonly line: number; readonly rows?: 2 }
  /** Las N filas o N columnas centradas en la unidad. */
  | { readonly rowsColumns: number }
  /** La casilla del objetivo y las cuatro que la tocan en diagonal (Underworld Burst). */
  | { readonly diagonals: true }
  /** Las casillas a `ring` de la unidad o de esos aliados, sin las que estén más cerca de alguno (Torrential Roar). */
  | { readonly ring: number; readonly allies: MapGroup }
  /**
   * Las casillas de los rivales más cercanos y las que estén a N o menos de ellas (o entre
   * `from` y N); con `lowest`, solo de los que tengan menos de ese stat.
   */
  | { readonly closestFoes: number; readonly from?: number; readonly lowest?: readonly CombatStatKey[] };

/** Lo que solo pasa en el mapa y también se puede dejar después de un combate. */
export type MapOnlyEffect<Target> =
  /**
   * Great Talent: sube `stats` sin que lo que lleva la unidad pase de `max` por esta
   * skill. `margin`: solo en los stats en que el de la unidad es, como mínimo,
   * el del objetivo − margin (Instruct 4). `ownerMax`: solo en un aura; el máximo de quien
   * lleva la skill, si es otro que el de los demás (Sacaen Hunter).
   */
  | {
      readonly type: 'great-talent';
      readonly target: Target;
      readonly stats: Readonly<Partial<Record<CombatStatKey, number>>>;
      readonly max: number;
      readonly margin?: number;
      readonly ownerMax?: number;
    }
  /**
   * Quita efectos Bonus o Penalty que ya tuviera, no los que lleguen a la vez.
   * Con `count`, los N primeros estados de la lista del juego (StatusData.order)
   * y ninguno de stats; con `only`, todos los estados o todos los de stats.
   */
  | {
      readonly type: 'neutralize-effects';
      readonly target: Target;
      readonly kind: 'bonus' | 'penalty';
      readonly count?: number;
      readonly only?: 'statuses' | 'stats';
    }
  /**
   * Puede volver a actuar, hasta `times` veces por turno (por defecto, una);
   * `rest`: una vez, y descansa 2 turnos contando ese. `team`: la cuenta
   * es de todo su equipo. Si
   * se activan varias a la vez solo cuenta una: primero las de `priority`. Las
   * de `alsoSpent` se gastan aunque la acción la diera otra; con 'unless-own',
   * salvo que la diera una skill de quien la recibe, que va antes (Gladsbok). `apart`: sus
   * veces se cuentan aparte de las de la otra "otra acción" de la misma skill (Philanderer).
   * `slows`: quien la recibe solo puede mover 1 casilla en ella (Gravity; Njörun's Zeal, Requiem Dance).
   */
  | {
      readonly type: 'another-action';
      readonly target: Target;
      readonly times?: number;
      readonly rest?: true;
      readonly team?: true;
      readonly priority?: true;
      readonly alsoSpent?: true | 'unless-own';
      readonly apart?: true;
      readonly slows?: true;
    }
  /** Deja a la unidad activar Canto otra vez en este turno. */
  | { readonly type: 'renew-canto'; readonly target: Target }
  /** Pone una Divine Vein durante `turns` turnos (contando este). */
  | { readonly type: 'divine-vein'; readonly vein: string; readonly area: VeinArea; readonly turns: 1 | 2; readonly evenIfDefeated?: true }
  /**
   * Activa Cadenza después del combate: contra rivales a `within` casillas o
   * menos de la unidad, a su alcance + `beyond`, en línea recta desde la casilla
   * del objetivo (`fromTarget`), en el cuadro de N × N centrado en ella (`square`) o en la zona
   * de su Special de área, como en el combate de antes (`specialArea`).
   * En Summoner Duels, una vez por turno y equipo. `times` ("up to twice per turn") y `again` (también
   * después de un combate de Cadenza) son lo que dice el texto de la skill para los demás modos: aquí no cuentan.
   * `foughtOnly`: solo contra rivales que ya combatieron en este mapa o a los que
   * alcanzó un Special de área en este turno (Decisive Strike).
   */
  | { readonly type: 'cadenza'; readonly within: number; readonly times?: number; readonly again?: true }
  | { readonly type: 'cadenza'; readonly beyond: number; readonly times?: number; readonly foughtOnly?: true }
  | { readonly type: 'cadenza'; readonly fromTarget: number }
  | { readonly type: 'cadenza'; readonly square: number }
  | { readonly type: 'cadenza'; readonly specialArea: true; readonly times?: number; readonly again?: true }
  /** Termina la acción de quien aún no ha actuado. */
  | { readonly type: 'end-action'; readonly target: Target; readonly orStatus?: string }
  /**
   * Después del combate, roba los efectos Bonus (también los de stats) del
   * rival y de los que estén a `within` casillas o menos de él: pasan a la unidad y a
   * sus aliados con el estado `sharedWith` (Essence Drain). Ver 'keeps-bonuses'.
   */
  | { readonly type: 'steal-bonuses'; readonly within: number; readonly sharedWith: string }
  /** Quita la Divine Vein de su equipo de la casilla donde está la unidad (The Human Heart). */
  | { readonly type: 'clear-vein' };

export type MapEffect =
  | MapOnlyEffect<MapTarget>
  | { readonly type: 'stat-bonus' | 'stat-penalty'; readonly target: MapTarget; readonly stats: CombatStatAmounts }
  | { readonly type: 'inflict-status' | 'remove-status'; readonly target: MapTarget; readonly status: string }
  /** Cambia el contador de Special: negativo = más cerca de activarse. */
  | { readonly type: 'special-count'; readonly target: MapTarget; readonly change: Amount }
  /** Daño fuera de combate: nunca deja a nadie en 0 HP. */
  /** Con `belowHalf`, cura además los HP máximos del objetivo menos el doble de los que tiene, si sale más de 0 (Rehabilitate). */
  | { readonly type: 'damage' | 'heal'; readonly target: MapTarget; readonly amount: Amount; readonly belowHalf?: true }
  /** En una asistencia: el objetivo recupera ese % de los HP que recupera el otro (Live to Serve); negativo, los pierde. */
  /** `highest`: no se suma con otras que lo lleven; vale la mayor. */
  | { readonly type: 'heal-share'; readonly target: MapTarget; readonly percent: number; readonly highest?: true }
  /** En una asistencia, los dos se cambian los HP, sin pasar de su máximo (Reciprocal Aid). */
  | { readonly type: 'swap-hp' }
  /** Suma `amount` a cada stat en el que ya tenga un bonus, hasta `max` (Tempered Antler). */
  | { readonly type: 'raise-bonuses'; readonly target: MapTarget; readonly amount: number; readonly max: number }
  /** Sus penalizaciones de stats pasan a ser bonus (Harsh Command+), o al revés; solo lo que ya tuviera. */
  | { readonly type: 'penalties-to-bonuses' | 'bonuses-to-penalties'; readonly target: MapTarget }
  /** Penalización de `amount` en su stat más alto, o en los `count` más altos; al comparar, el Atk cuenta 15 menos. */
  | { readonly type: 'penalize-highest'; readonly target: MapTarget; readonly amount: number; readonly count?: number }
  /**
   * `to` recibe los efectos Bonus (con `kind`, los Penalty) que ya tuvieran los de `from`, sin contar los de stats.
   * `stats`: también los de stats, salvo los que Panic tiene invertidos. `except`: menos esos.
   */
  | { readonly type: 'share-bonuses'; readonly from: MapTarget; readonly to: MapTarget; readonly kind?: 'penalty'; readonly stats?: true; readonly except?: readonly string[] }
  /** Quita las Divine Veins de hielo del rival en las N filas o N columnas centradas en la unidad. */
  | { readonly type: 'break-ice'; readonly rowsColumns: number }
  /** Bonus a cada stat = el mayor que tenga el objetivo (Prayer Wheel). */
  | { readonly type: 'spread-highest-bonus'; readonly target: MapTarget }
  /** No le llegan esos estados ni esas penalizaciones de stats en este momento (Crystalline Water); `penalties`: ninguna. */
  | { readonly type: 'resist'; readonly target: MapTarget; readonly penalties?: true; readonly statuses?: readonly string[]; readonly stats?: readonly CombatStatKey[] }
  /** Los del grupo que están al lado pasan a la vez a la casilla del otro lado de la unidad; quien no quepa se queda (Sigurd: Destined Duo). */
  | { readonly type: 'across'; readonly target: MapTarget }
  /** Vuelven a valer los límites gastados ("una vez por turno", "por mapa") de su arma exclusiva o su Special, o el Style de esa arma. */
  | { readonly type: 'renew-uses'; readonly target: MapTarget; readonly of: 'weapon' | 'special' | 'style' }
  /** La zona de captura se mueve una casilla hacia el equipo de la unidad (Earth Rendering). */
  | { readonly type: 'shift-zone' }
  /** El equipo rival tiene N acciones menos en este turno (Quick Draw). */
  | { readonly type: 'fewer-actions'; readonly count: number };

/** Lo de MapOnlyEffect dejado después de un combate. */
export type AfterCombatMapEffect = MapOnlyEffect<AfterCombatTarget>;

export const AFTER_COMBAT_MAP_EFFECTS = ['great-talent', 'neutralize-effects', 'another-action', 'renew-canto', 'divine-vein', 'cadenza', 'end-action', 'steal-bonuses', 'clear-vein'] as const;

export const isAfterCombatMapEffect = <E extends { readonly type: string }>(e: E): e is Extract<E, AfterCombatMapEffect> =>
  (AFTER_COMBAT_MAP_EFFECTS as readonly string[]).includes(e.type);

// ── Lo que la unidad puede hacer ─────────────────────────────────────────

/**
 * Cómo se mueven las unidades en una asistencia: 'swap' = se cambian el sitio;
 * 'reposition' = el aliado pasa al otro lado; 'draw-back' = la unidad se aleja 1
 * y el aliado ocupa su casilla; 'pivot' = la unidad pasa al otro lado; 'shove' y
 * 'smite' = el aliado se aleja 1 o 2 casillas.
 */
export const ASSIST_MOVES = ['swap', 'reposition', 'draw-back', 'pivot', 'shove', 'smite'] as const;
export type AssistMove = (typeof ASSIST_MOVES)[number];

/**
 * Casillas que mira 'warp-terrain': con un aliado, con una Divine Vein o que frenan. Los
 * mapas del modo no tienen casillas defensivas.
 */
export const WARP_SPOTS = ['ally', 'divine-vein', 'difficult'] as const;
export type WarpSpot = (typeof WARP_SPOTS)[number];

export type MapProperty =
  /**
   * Canto: `spaces` fijas, las que le quedaban por mover ('remaining') o las que
   * se movió ('distance'), más `plus`, entre `min` y `max`. Vale el mayor.
   */
  | {
      readonly type: 'canto';
      readonly spaces: number | 'remaining' | 'distance';
      readonly plus?: number;
      readonly min?: number;
      readonly max?: number;
    }
  /**
   * Canto que no gasta casillas y cuenta como teletransporte: a `within` casillas (por
   * defecto, 1) de un aliado que esté a `ally` o menos, a la casilla de la que salió
   * ('origin') o dentro del cuadro de N × N centrado en la unidad.
   */
  | { readonly type: 'canto'; readonly to: { readonly ally: number; readonly within?: number } | 'origin' | { readonly square: number } }
  /** Canto Control; con Salvage (`softens`) quita una casilla menos. */
  | { readonly type: 'canto-control' }
  | { readonly type: 'softens-canto-control' }
  /** Deja Canto Control a los rivales que activan Canto a `within` casillas o menos. */
  | { readonly type: 'curb-canto'; readonly within: number }
  /**
   * Al activarse Canto puede mover a un aliado a `spaces` casillas o menos (por defecto, 1); no cuenta
   * como asistencia. `otherCanto`: solo con un Canto que no sea el de esta misma skill, y no si otra
   * skill ya le da algo así (Requiem Prayer).
   */
  | { readonly type: 'canto-assist'; readonly move: AssistMove | 'sing'; readonly spaces?: number; readonly otherCanto?: true }
  /** Casillas de movimiento de más; vale la mayor. */
  | { readonly type: 'movement'; readonly bonus: number }
  /** Solo se mueve 1 casilla: siempre, o ('stall') si tenía 1 casilla de más (con +2 no). */
  | { readonly type: 'gravity'; readonly only?: 'stall' }
  /** Atraviesa a los rivales y no la frena lo que impide el paso o el teletransporte. */
  | { readonly type: 'pass' }
  /** El terreno no la frena. */
  | { readonly type: 'unslowed' }
  /**
   * Leap: cruza casillas que ella no puede pisar y los voladores sí, si no van dos seguidas; no
   * puede quedarse en ellas.
   */
  | { readonly type: 'leap' }
  /** Los aliados pasan por su casilla sin gastar movimiento. */
  | { readonly type: 'pathfinder' }
  /** Hasta `spaces` casillas en línea recta (cuenta como teletransporte). `free`: nada de los rivales la frena. */
  | { readonly type: 'charge'; readonly spaces: number; readonly free?: true }
  /** Puede ir a una casilla a `within` o menos de cualquiera de `near`. */
  | { readonly type: 'warp'; readonly near: MapGroup; readonly within: number }
  /**
   * Por cada rival a `foesWithin` casillas o menos, puede ir a la más cercana
   * a ella (o a las más cercanas, si empatan) de las que están a su alcance de
   * ese rival (Emblem Celica). `fought`: solo por los que ya combatieron en este turno.
   */
  | { readonly type: 'approach'; readonly foesWithin: number; readonly fought?: true }
  /**
   * Los rivales a `within` casillas o menos pueden ir a la más cercana a ellos (o a las más cercanas) de las
   * que están a su alcance de la unidad, sin que nada los frene (Inevitable Death).
   */
  | { readonly type: 'lure'; readonly within: number }
  /**
   * Los aliados de `who` pueden ir a una casilla a `within` o menos de la
   * unidad. `canto`: solo al activarse Canto, y sin límite de distancia. `free`: nada
   * de los rivales lo frena.
   */
  | { readonly type: 'guide'; readonly who: MapGroup; readonly within: number; readonly canto?: true; readonly free?: true }
  /** Los rivales de ese alcance no pueden seguir desde casillas a N o menos de la unidad (Bulwark). */
  | { readonly type: 'obstruct'; readonly range1?: number; readonly range2?: number }
  /** Las casillas en diagonal cuestan 1 más a los rivales (Piercing Glare). */
  | { readonly type: 'slow-diagonals' }
  /** Los rivales no pueden teletransportarse a `within` casillas o menos; con `range`, solo los de ese alcance. */
  | { readonly type: 'block-warps'; readonly within: number; readonly range?: WeaponRange }
  /**
   * Por cada casilla a `reach` o menos de la unidad con algo de `has`, puede ir a ella o a las
   * que estén a `within` o menos de ella (Trained to Kill).
   */
  | { readonly type: 'warp-terrain'; readonly has: readonly WarpSpot[]; readonly reach: number; readonly within: number }
  /** Cuenta como si llevara Sing o Dance: no le dan otra acción las asistencias (anillo de Byleth). */
  | { readonly type: 'refresher' }
  /** Usar una asistencia de bastón no le carga el Special. */
  | { readonly type: 'no-assist-charge' }
  /** No puede usar asistencias ni recibirlas (Isolation). */
  | { readonly type: 'no-assists' }
  /** No actúan sus skills de inicio de turno (False Start). */
  | { readonly type: 'no-start-of-turn' }
  /**
   * Anula las demás skills que le dan otra acción después del combate o de
   * actuar, con lo que hagan a la vez; no las de su Special, los estados ni las
   * asistencias (Emblem Edelgard).
   */
  | { readonly type: 'only-this-again' }
  /** Su equipo mueve primero en todos los turnos, salvo que el rival también la tenga (Quick Draw). */
  | { readonly type: 'moves-first' }
  /** La unidad y sus aliados a `within` casillas no pierden su acción por efectos de los rivales (Firm Canto Curb). */
  | { readonly type: 'keeps-action'; readonly within: number }
  /**
   * Nunca le llegan esos estados o, con `penalties`, ningún efecto Penalty, tampoco de stats (Dew Dragonstone).
   * `rowsColumns`: tampoco a sus aliados en las N filas o N columnas centradas en ella (Guardian's Talon).
   */
  | { readonly type: 'immune'; readonly penalties?: true; readonly statuses?: readonly string[]; readonly rowsColumns?: number }
  /** Cuenta como dos héroes en la zona de captura (Turmoil). */
  | { readonly type: 'counts-twice' }
  /** Cancela el primer ataque del turno del equipo rival si es contra ella (Foresight Snare). */
  | { readonly type: 'snare' }
  | { readonly type: 'ignores-snare' }
  /** Si un rival intenta robarle los Bonus, no roba ninguno y pierde los suyos (Dosage, Drain Cancel). */
  | { readonly type: 'keeps-bonuses' }
  /**
   * La unidad y sus aliados a `within` casillas no pierden sus Bonus por efectos de los rivales al
   * empezar el turno ni por sus botones; sí por los que quitan un estado concreto (Awakening Voice).
   */
  | { readonly type: 'guards-bonuses'; readonly within: number }
  /** La "otra acción" que ese estado da a su equipo vale hasta `times` veces por turno (Fight and Flight). */
  | { readonly type: 'more-again'; readonly status: string; readonly times: number }
  /** También se transforma si se cumple la condición (Vengeful Desire). */
  | { readonly type: 'transforms' }
  /** No sigue la regla normal de las bestias: solo se transforma con lo que diga 'transforms' (Gautier Stone). */
  | { readonly type: 'own-transform' }
  /**
   * Style: mientras lo usa, la unidad tiene la marca 'style'. Con `from` y `to`,
   * ataca a rivales a esas casillas y no a su alcance. `fromTurn`: primer turno en que
   * sirve; `rest`: turnos que descansa, contando el del uso (0 = una vez por turno); `usesUp`: al usarlo se
   * pierde este estado; `yields`: no sirve si la unidad tiene otro Style, o ('skills') si lo tiene otra de
   * sus skills (armas Arcane); `ownPath`: quien frena a 2 casillas (Bulwark) la frena según el alcance de su arma
   * y no el del Style (Wind Sword, Echo);
   * `sharesUses`: gasta una de las N veces que su skill da otra acción (Light
   * Eternal), y sin ninguna no se puede usar. `rowsColumns`: solo a rivales
   * en esas filas o columnas centradas en ella; `still`: sin moverse antes, y
   * a su Canto (Rem.) no le queda movimiento; `alone`: no sirve si otro aliado tiene el mismo.
   * `anyArmor`: le contraataca cualquier acorazado con arma, tenga el alcance que tenga (Fell Surge).
   * `assist`: es para asistir, no para atacar: `from`, `to` y `rowsColumns` dicen a qué aliados llega.
   * `restsIfGives`: solo descansa si, al usarlo, su skill dio otra acción a alguien más que el
   * objetivo (Song of Angels).
   */
  | {
      readonly type: 'style';
      readonly name: string;
      readonly from?: number;
      readonly to?: number;
      readonly fromTurn?: number;
      readonly rest?: number;
      readonly usesUp?: string;
      readonly yields?: true | 'skills';
      readonly ownPath?: true;
      readonly sharesUses?: number;
      readonly rowsColumns?: number;
      readonly still?: true;
      readonly alone?: true;
      readonly anyArmor?: true;
      readonly assist?: true;
      readonly restsIfGives?: true;
    }
  /** Lo que mueve su asistencia. */
  | { readonly type: 'assist-move'; readonly move: AssistMove }
  /** Casillas a las que llega su asistencia (por defecto, 1). */
  | { readonly type: 'assist-range'; readonly spaces: number };

// ── Bloques ──────────────────────────────────────────────────────────────

export interface MapBlock {
  readonly when: 'on-map';
  readonly at: readonly MapMoment[];
  /** Solo con los momentos 'assist' y 'ally-assist' (en este, sin `as`). */
  readonly assist?: AssistTrigger;
  /** Solo con 'ally-combat', 'ally-assist' y 'ally-acted': ese aliado está en alguno de estos grupos, medido al combatir, asistir o terminar. */
  readonly by?: readonly MapGroup[];
  /** Solo con 'ally-combat': también si a ese aliado lo atacaron. */
  readonly defends?: true;
  readonly if?: SkillCondition;
  readonly then: readonly MapEffect[];
  readonly limit?: MapLimit;
}

export interface PropertyBlock {
  readonly when: 'always';
  readonly if?: SkillCondition;
  readonly then: readonly MapProperty[];
}

/** Botón Duo o Harmonized (data/buttons.json). */
export interface ButtonData {
  readonly unitId: string;
  /** Descripción propia, en español. */
  readonly description: string;
  /** Cuándo se puede volver a usar: al empezar los turnos impares, o cada tres turnos (1, 4…). */
  readonly recharge?: 'odd-turns' | 'every-third-turn';
  /** Condición para poder pulsarlo. */
  readonly if?: SkillCondition;
  readonly effects: readonly SkillEffectBlock[];
}
