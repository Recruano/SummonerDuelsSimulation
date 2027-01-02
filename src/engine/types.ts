/**
 * Tipos de datos del motor. Ver docs/mecanicas/ para las reglas.
 * Todo es de solo lectura: el motor nunca modifica los datos que recibe.
 */

import type { AfterCombatMapEffect, MapBlock, PropertyBlock } from './map/format';

// ── Stats ────────────────────────────────────────────────────────────────

export const STAT_KEYS = ['hp', 'atk', 'spd', 'def', 'res'] as const;
export type StatKey = (typeof STAT_KEYS)[number];
export type Stats = Readonly<Record<StatKey, number>>;

// ── Armas y movimiento ───────────────────────────────────────────────────

export const COLORS = ['red', 'blue', 'green', 'colorless'] as const;
export type Color = (typeof COLORS)[number];

export const WEAPON_FAMILIES = [
  'sword',
  'lance',
  'axe',
  'tome',
  'bow',
  'dagger',
  'staff',
  'breath',
  'beast',
] as const;
export type WeaponFamily = (typeof WEAPON_FAMILIES)[number];

/** Identificador "color-familia", p. ej. "red-sword" o "colorless-bow". */
export type WeaponTypeId = `${Color}-${WeaponFamily}`;

export type DamageType = 'physical' | 'magical';

/** Alcance de un arma: 1 = cuerpo a cuerpo, 2 = a distancia. */
export type WeaponRange = 1 | 2;

export const MOVE_TYPES = ['infantry', 'armored', 'cavalry', 'flying'] as const;
export type MoveType = (typeof MOVE_TYPES)[number];

/**
 * Contra qué puede ser efectiva un arma: un tipo de movimiento, una familia de
 * arma o los arcos incoloros (Feather Sword).
 */
export type EffectivenessTarget = MoveType | WeaponFamily | 'colorless-bow';

// ── Unidades (data/units.json) ───────────────────────────────────────────

export interface UnitData {
  /** Identificador estable en kebab-case, p. ej. "alfonse-prince-of-askr". */
  readonly id: string;
  readonly name: string;
  readonly title: string;
  /** Nombre de la página en la wiki, para rastrear el origen del dato. */
  readonly wikiPage: string;
  readonly weaponType: WeaponTypeId;
  readonly moveType: MoveType;
  /** Stats de nivel 1 a 5★, sin ventaja ni desventaja. */
  readonly baseStats: Stats;
  /** Tasas de crecimiento puras, en % (sin factor de rareza). */
  readonly growthRates: Stats;
  /**
   * Fecha de salida (AAAA-MM-DD, columna ReleaseDate de la wiki). De ella y del
   * tipo de movimiento sale el máximo de flores (ver maxDragonflowers en stats.ts).
   */
  readonly releaseDate: string;
  /** Tiene traje Resplendent (propiedad "resplendent" en la wiki). */
  readonly hasResplendent: boolean;
  /** Es un Duo o Harmonized Hero: tiene un botón propio, que gasta una acción. */
  readonly duo?: DuoKind;
  /** Puede llevar Sing o Dance, aunque no la tenga equipada (tabla UnitSkills de la wiki). */
  readonly dancer?: true;
  /** Aided Hero: trae de serie el +1 a todo que a los demás les da un Aide's Essence. */
  readonly aided?: true;
  /** Vista Hero: trae ya puesta su primera Vignette. */
  readonly vista?: true;
  /** Juegos de los que viene (columna Entries de la wiki): "awakening", "fates"… */
  readonly origins: readonly string[];
  /** Héroe legendario: su elemento y los stats que da a su equipo en su temporada (stats.md §6c). */
  readonly legendary?: { readonly element: SeasonElement; readonly boosts: Readonly<Partial<Stats>> };
  /** Héroe mítico: su elemento. En Summoner Duels no da stats, pero tampoco los recibe de los legendarios. */
  readonly mythic?: MythicElement;
}

/** Elementos de las temporadas de los legendarios: en cada una cuentan dos. */
export const SEASON_ELEMENTS = ['fire', 'water', 'earth', 'wind'] as const;
export type SeasonElement = (typeof SEASON_ELEMENTS)[number];
export const MYTHIC_ELEMENTS = ['light', 'dark', 'astra', 'anima'] as const;
export type MythicElement = (typeof MYTHIC_ELEMENTS)[number];

export const DUO_KINDS = ['duo', 'harmonized'] as const;
export type DuoKind = (typeof DUO_KINDS)[number];

// ── Skills (data/skills/*.json) ──────────────────────────────────────────

/**
 * Ranuras, en el orden en que se evalúan. 'emblem' es el anillo de Engage (sus
 * efectos son parte del Special: el texto verde del juego); 'x', la skill X;
 * 'captain', la Captain Skill, que solo actúa si la lleva el capitán.
 * TODO(verificar): el lugar de emblem, x y captain en el orden de evaluación.
 */
export const SKILL_SLOTS = ['weapon', 'assist', 'special', 'emblem', 'a', 'b', 'c', 'seal', 'x', 'captain'] as const;
export type SkillSlot = (typeof SKILL_SLOTS)[number];

/** Stats que pueden cambiar durante el combate (los HP no). */
export const COMBAT_STAT_KEYS = ['atk', 'spd', 'def', 'res'] as const;
export type CombatStatKey = (typeof COMBAT_STAT_KEYS)[number];

export const COMPARISONS = ['>=', '<=', '>', '<', '='] as const;
export type Comparison = (typeof COMPARISONS)[number];

// ── Valores calculados (docs/mecanicas/estados.md §4) ────────────────────

/** De quién se lee un valor: la unidad que combate o su rival. */
export type Who = 'unit' | 'foe';

/**
 * Dueño de la skill: la unidad que combate o, en un aura, el aliado que la
 * lleva ("los rivales con menos Res que la unidad" de S/R Detect Aerial).
 */
export type WhoOrOwner = Who | 'owner';

/** Filtros para contar unidades cercanas; todos los que se den deben cumplirse. */
export interface NearbyFilters {
  /** A esta distancia o menos. Sin este campo ni rowsColumns: en todo el mapa. */
  readonly within?: number;
  /** Dentro de las N filas o N columnas centradas en la unidad (3 o 5). */
  readonly rowsColumns?: number;
  readonly moveTypes?: readonly MoveType[];
  readonly families?: readonly WeaponFamily[];
  /** Con este estado activo (id de data/statuses.json). */
  readonly status?: string;
  /** Sin ese estado. */
  readonly lacks?: string;
  /** Con HP ≤ X %. */
  readonly hpAtMost?: number;
  /** Con HP ≥ X %. */
  readonly hpAtLeast?: number;
  /**
   * Dentro de las R filas y las C columnas centradas en la unidad: [7, 7]. Con
   * rowsColumns basta con una de las dos; aquí hacen falta las dos.
   */
  readonly area?: readonly [number, number];
  /** Con algún efecto Bonus / Penalty activo (también los de stats). */
  readonly hasBonus?: true;
  readonly hasPenalty?: true;
  /** Con bonus de stats que suman X o más. */
  readonly bonusTotalAtLeast?: number;
  /** Que ya actuaron en este turno. */
  readonly acted?: boolean;
  /** Solo aliados: que ya combatieron en este turno. */
  readonly fought?: true;
  /** Que ya usaron una asistencia en este turno. */
  readonly assisted?: true;
  /** Que son la pareja de apoyo (Ally Support) de la unidad. */
  readonly partner?: true;
  /**
   * El "aliado objetivo" de algunas skills: su pareja de apoyo si está en el
   * equipo; si no, el aliado con más de cierto stat (NearbyUnit.target).
   */
  readonly target?: true;
  /** Que llevan un anillo de Engage. */
  readonly engaged?: true;
  /**
   * Que son héroes Mythic (Wings of Light). TODO(verificar): si para "3 Mythic o
   * menos en el equipo" cuentan también los que ya cayeron (aquí no).
   */
  readonly mythic?: true;
  /**
   * Con un stat (NearbyUnit.stats) de cierto valor: "aliados con Spd ≥ 40".
   * Sin `value`, se compara con el mismo stat de la unidad al empezar el
   * combate (+ `plus`: "Atk ≥ el de la unidad − 4").
   */
  readonly statIs?: {
    readonly key: CombatStatKey;
    readonly op: Comparison;
    readonly value?: number;
    readonly plus?: number;
    /** Con `plus`: lo que suma, además, cada casilla de distancia (Future Focused: −3). */
    readonly perSpace?: number;
  };
  /** De un juego distinto al de la unidad (NearbyUnit.otherTitle). */
  readonly otherTitle?: true;
  /** Marcados a mano como que cumplen lo que pide la skill (NearbyUnit.marked). */
  readonly marked?: true;
  /** En un aura: sin contar a quien la lleva (Dour Baton). */
  readonly notOwner?: true;
}

/** Un porcentaje fijo o calculado ("40 + 20 × nº de aliados" %). */
export type Percent = number | AmountExpr;

/**
 * Un término de un valor calculado. `percent` (por defecto 100) multiplica el
 * término y se redondea hacia cero en cada término: "70 % de 5" = 3. El
 * porcentaje también puede ser un valor calculado.
 */
export type AmountTerm =
  /**
   * Un stat. `moment`: 'start' = al empezar el combate (visible + bonus −
   * penalizaciones, sin bonus de combate); 'current' = el valor en ese momento
   * de la evaluación (combate.md §2); 'battle' = al empezar la batalla (la
   * ficha, sin Great Talent, bonus del mapa ni los stats de los legendarios de la temporada).
   */
  | {
      readonly stat: CombatStatKey;
      readonly who: WhoOrOwner;
      readonly moment: 'start' | 'current' | 'battle';
      readonly percent?: Percent;
    }
  /** Diferencia: stat de la unidad − stat del rival (foeStat; por defecto, el mismo). */
  | {
      readonly diff: CombatStatKey;
      readonly foeStat?: CombatStatKey;
      readonly moment: 'start' | 'current';
      readonly percent?: Percent;
    }
  /**
   * Nº de efectos Bonus / Penalty (estados), sin contar bonus/penalizaciones de
   * stats. Con `among`, se suman los de los aliados de esa unidad que cumplan
   * los filtros (Obsidian Tactics).
   */
  | {
      readonly count: 'bonus-effects' | 'penalty-effects';
      readonly who: WhoOrOwner;
      readonly among?: NearbyFilters;
      readonly percent?: Percent;
    }
  /**
   * Nº de aliados / otros rivales que cumplen los filtros. Con includeUnit,
   * la propia unidad también cuenta (si tiene el estado de `status`). 'owner' (solo en
   * auras): los aliados de quien la lleva, contando a quien combate; solo con `within`
   * (Múspell Fireposy).
   */
  | (NearbyFilters & {
      readonly count: 'allies' | 'foes';
      readonly who?: WhoOrOwner;
      readonly includeUnit?: boolean;
      readonly percent?: Percent;
    })
  /**
   * Nº de juegos de origen distintos (NearbyUnit.titles) entre los aliados que
   * cumplen los filtros, sin contar a la unidad.
   */
  | (NearbyFilters & { readonly count: 'titles'; readonly percent?: Percent })
  /**
   * Nº de tipos distintos de efectos Bonus y Penalty (estados, sin stats)
   * activos en los dos equipos: Empathy.
   */
  | { readonly count: 'effect-types'; readonly percent?: Percent }
  /**
   * Bonus de stats visible de un stat, la suma de varios, o la de los cuatro
   * ('total'). Con `among`, el mayor valor entre esa unidad y sus aliados que
   * cumplan los filtros ("el mayor bonus entre el rival y los rivales a 2
   * casillas o menos de él").
   */
  | {
      readonly bonus: CombatStatKey | 'total' | readonly CombatStatKey[];
      /** 'owner' (solo en auras): los bonus de quien la lleva (Kitsune Fang). */
      readonly who: WhoOrOwner;
      readonly among?: NearbyFilters;
      /** Con `among`: solo los aliados, sin contar a la propia unidad (Relax). */
      readonly alliesOnly?: boolean;
      readonly percent?: Percent;
    }
  /** Lo mismo con las penalizaciones de stats visibles. */
  | {
      readonly penalty: CombatStatKey | 'total' | readonly CombatStatKey[];
      readonly who: Who;
      readonly among?: NearbyFilters;
      readonly alliesOnly?: boolean;
      readonly percent?: Percent;
    }
  /**
   * Suma de los bonus de los N aliados con mayor total de bonus (Binding
   * Barrier); con `among`, solo entre los que cumplan los filtros.
   */
  | { readonly topAllyBonuses: number; readonly among?: NearbyFilters; readonly percent?: Percent }
  /** Mayor Great Talent de ese stat entre los aliados del mapa (Instruct 4). */
  | { readonly allyGreatTalent: CombatStatKey; readonly percent?: Percent }
  /** Great Talent que lleva acumulado la unidad (o el rival) en un stat. */
  | { readonly greatTalent: CombatStatKey; readonly who?: Who; readonly percent?: Percent }
  /** Turno del combate. */
  | { readonly turn: true; readonly percent?: Percent }
  /** Casillas entre el punto de partida y el de llegada de quien inició el combate. */
  | { readonly spacesMoved: true; readonly percent?: Percent }
  /** Casillas entre las dos unidades (Pair Up 4), como la condición combat-distance. */
  | { readonly combatDistance: true; readonly percent?: Percent }
  /** HP máximos de la ficha; con `moment: 'battle'`, sin los que dan los legendarios de la temporada (Resonance). */
  | { readonly maxHp: true; readonly who: Who; readonly moment?: 'battle'; readonly percent?: Percent }
  /**
   * HP al empezar el combate (después del Special de área). HP máximos − esto =
   * "el daño que ha recibido al empezar el combate". 'owner' (solo en auras):
   * NearbyUnit.hp de quien la lleva; 0 si no se indica.
   */
  | { readonly hp: 'start'; readonly who: WhoOrOwner; readonly percent?: Percent }
  /** % de HP al empezar el combate, sin redondear: "50 % de su % de HP" con 75 % = 37 (Chivalry). */
  | { readonly hpPercent: 'start'; readonly who: WhoOrOwner; readonly percent?: Percent }
  /**
   * HP actuales del aliado que ocupa el puesto N empezando por el que menos
   * tiene (Ymir, Everliving: el segundo); 0 si hay menos aliados. Solo cuenta
   * los que tienen NearbyUnit.hp.
   */
  | { readonly allyHp: number; readonly percent?: Percent }
  /**
   * El stat más alto entre los aliados que cumplen los filtros
   * (NearbyUnit.stats), al empezar el combate; 0 si no hay ninguno con ese
   * dato. `nearest`: solo entre los más cercanos. `lessOwn`: menos el de la
   * unidad (puede ser negativo): "el mayor stat de los aliados − el suyo".
   */
  | {
      readonly allyStat: CombatStatKey;
      readonly among: NearbyFilters;
      readonly nearest?: boolean;
      readonly lessOwn?: boolean;
      readonly percent?: Percent;
    }
  /** Contador del Special al empezar el combate; 0 si no tiene Special. */
  | { readonly specialCount: 'start'; readonly who: Who; readonly percent?: Percent }
  /** HP que les faltan a los aliados que cumplen los filtros, sumados (NearbyUnit.hp y maxHp). */
  | { readonly missingHp: 'allies'; readonly among?: NearbyFilters; readonly percent?: Percent }
  /** Veces que se mejoró a la unidad con Dragonflowers. */
  | { readonly dragonflowers: true; readonly percent?: Percent }
  /** Otro valor calculado (con su min y max), entre `dividedBy` (hacia abajo). */
  | { readonly of: AmountExpr; readonly dividedBy?: number; readonly percent?: Percent }
  /**
   * El mayor de varios términos ("20 % del mayor entre la Spd y la Res del
   * rival"): cada término con su percent, y después el percent de este.
   */
  | { readonly maxOf: readonly AmountTerm[]; readonly percent?: Percent }
  /** Cooldown máximo del Special (ya acelerado o ralentizado); 0 si no tiene Special. */
  | { readonly specialCooldown: 'max'; readonly who: Who; readonly percent?: Percent };

/** base + suma de los términos, acotado a [min, max]. */
export interface AmountExpr {
  readonly base?: number;
  readonly terms: readonly AmountTerm[];
  readonly min?: number;
  readonly max?: number;
}

/** Un número fijo o un valor calculado. */
export type Amount = number | AmountExpr;

/** Stats con un valor (fijo o calculado) cada uno. */
export type CombatStatAmounts = Readonly<Partial<Record<CombatStatKey, Amount>>>;

/**
 * Cosas del mapa que mira alguna skill (CombatSituation.flags). En la partida
 * las pone el tablero (map/situation.ts) menos 'transformed'; en la
 * calculadora, a mano:
 * - 'transformed': unidad bestia transformada.
 * - 'savior': su skill de Savior se activó (combate en lugar de un aliado).
 * - 'out-of-area': combate por Savior y estaba fuera de la zona del Special de
 *   área del rival, así que ese daño no le llega.
 * - 'second-combat': no es su primer combate de esa clase en el turno, pero sí
 *   uno de los dos primeros (al defender, sin contar los iniciados desde 4
 *   casillas o más).
 * - 'terrain-nearby': a 2 casillas o menos de ella o del rival hay una casilla
 *   con Divine Vein, defensiva, difícil o intransitable para no voladores.
 * - 'rough-nearby': a 2 casillas o menos de ella hay una casilla con Divine
 *   Vein, defensiva o difícil, sin contar las intransitables.
 * - 'own-divine-vein': está en una casilla con una Divine Vein de su equipo.
 * - 'any-divine-vein': está en una casilla con una Divine Vein, de quien sea.
 * - 'acted': ya actuó en este turno, aunque después pueda volver a actuar.
 * - 'style': está usando el Style de sus skills (fuera del combate, lo usó en la acción en curso).
 * - 'style-resting': todavía no puede volver a usar su Style (solo en el mapa).
 * - 'cadenza': este combate es el de su Cadenza.
 * - 'ally-pair-nearby' / 'ally-pair': a 3 casillas o menos (o en el equipo) hay
 *   dos aliados que son pareja de apoyo entre sí.
 * - 's-plus-pair': su pareja de apoyo está en el mapa y es de rango S+.
 * - 'fought': ya participó en otro combate en este turno (fase).
 * - 'team-fought': ella o un aliado ya combatieron en este turno (fase).
 * - 'foe-in-line': su rival está en la misma fila o columna; 'foe-in-3-lines': está en las 3
 *   filas o las 3 columnas centradas en ella.
 * - 'fought-before': ya combatió en un turno anterior de este mapa.
 * - 'area-hit': le alcanzó un Special de área en este turno (también el que activa el rival al empezar este combate:
 *   ese lo pone runBattle).
 * - 'map-effect-used': ya se usó en este mapa su efecto de "una vez por mapa"
 *   (sobrevivir con 1 HP de Emblem's Miracle y parecidos).
 * - 'turn-effect-used': ya gastó en este turno sus efectos de combate de "una
 *   vez por turno" (en la partida se sabe cuál: CombatSituation.usedEffects).
 * - 'partner-in-team': su pareja de apoyo está en el equipo, aunque haya caído.
 * - 'team-lost' / 'team-lost-twice': alguien (o dos o más) de su equipo cayó en
 *   el turno (fase) actual.
 * - 'team-lost-before': alguien de su equipo cayó en un turno anterior.
 * - 'team-fought-twice': en este turno (fase) ya hubo dos combates o más.
 * - 'used-assist', 'used-special': ya usó una asistencia, o activó su Special en combate, en este turno.
 * - 'got-assist': otra unidad la eligió para una asistencia en este turno.
 * - 'just-fought': combatió en la acción que acaba de terminar (solo en 'after-acting').
 * - 'special-hit-many': en el combate que acaba de iniciar, su Special de área alcanzó a 2 rivales
 *   o más, contando al objetivo (solo en 'after-combat').
 * - 'canto': Canto se activó en la acción que acaba de terminar.
 * - 'other-savior': lleva una skill de Savior que no es solo contra armas físicas (P Save) (solo en el mapa).
 * - 'in-zone': está en la zona de captura (solo en el mapa).
 * - 'team-icicle', 'team-ice', 'team-any-ice': hay en el mapa una Divine Vein (Icicle), una
 *   (Ice) o una de las dos de su equipo (solo en el mapa).
 */
export const SITUATION_FLAGS = [
  'transformed',
  'savior',
  'out-of-area',
  'second-combat',
  'terrain-nearby',
  'rough-nearby',
  'own-divine-vein',
  'any-divine-vein',
  'acted',
  'style',
  'style-resting',
  'cadenza',
  'ally-pair-nearby',
  'ally-pair',
  's-plus-pair',
  'fought',
  'team-fought',
  'foe-in-line',
  'foe-in-3-lines',
  'fought-before',
  'area-hit',
  'map-effect-used',
  'turn-effect-used',
  'partner-in-team',
  'team-lost',
  'team-lost-twice',
  'team-lost-before',
  'team-fought-twice',
  'used-assist',
  'used-special',
  'got-assist',
  'just-fought',
  'special-hit-many',
  'canto',
  'other-savior',
  'in-zone',
  'team-icicle',
  'team-ice',
  'team-any-ice',
] as const;
export type SituationFlag = (typeof SITUATION_FLAGS)[number];

/** Clase de skill de asistencia. */
export const ASSIST_KINDS = ['rally', 'movement', 'refresh', 'staff', 'other'] as const;
export type AssistKind = (typeof ASSIST_KINDS)[number];

/**
 * Condición de un bloque de efectos. "Unidad" es quien lleva la skill y
 * "rival", su oponente en el combate. Ver docs/mecanicas/skills.md.
 */
export type SkillCondition =
  /** La unidad inicia el combate. */
  | { readonly type: 'unit-initiates' }
  /** El rival inicia el combate. */
  | { readonly type: 'foe-initiates' }
  /** HP de la unidad al empezar el combate, en % de sus HP máximos. */
  | { readonly type: 'unit-hp'; readonly op: Comparison; readonly percent: number }
  /** HP del rival al empezar el combate, en % de sus HP máximos. */
  | { readonly type: 'foe-hp'; readonly op: Comparison; readonly percent: number }
  /** HP de la unidad comparados con los del rival + plus, al empezar el combate (Fire Boost). */
  | { readonly type: 'hp-compare'; readonly op: Comparison; readonly plus?: number }
  /** Arma del rival (o de la unidad): cumple si encaja con todos los campos que se den. */
  | {
      readonly type: 'foe-weapon' | 'unit-weapon';
      readonly families?: readonly WeaponFamily[];
      readonly colors?: readonly Color[];
      readonly damage?: DamageType;
      readonly range?: WeaponRange;
      /** Solo en el mapa y con `unit-weapon`: lleva un arma Arcane. */
      readonly arcane?: true;
    }
  /** Tipo de movimiento de la unidad (en un aura, del aliado que combate), del rival o del dueño del aura. */
  | { readonly type: 'move-type'; readonly who?: WhoOrOwner; readonly types: readonly MoveType[] }
  /** La unidad (en un aura, el aliado que combate) es un héroe Mythic. */
  | { readonly type: 'mythic' }
  /**
   * Solo en auras: quien lleva la skill es la pareja de apoyo de la unidad que
   * combate, o la unidad es su "aliado objetivo" (ver NearbyFilters.target).
   */
  | { readonly type: 'owner-relation'; readonly is: 'partner' | 'target' }
  /**
   * La unidad (o el rival) puede atacar en este combate / hará un ataque
   * doble. Se miran después de todos los demás efectos, y los de estos
   * bloques no pueden cambiar la propia respuesta: 'can-attack' antes que
   * 'makes-follow-up'.
   */
  | { readonly type: 'can-attack'; readonly who?: Who }
  | { readonly type: 'makes-follow-up'; readonly who?: Who }
  /** Su arma es efectiva contra la otra unidad o contra ese tipo ("si el rival no es efectivo contra dragones"). */
  | { readonly type: 'has-effectiveness'; readonly who?: Who; readonly against: EffectivenessTarget }
  /** Compara un stat de la unidad con uno del rival (+ plus), con los valores en ese momento. */
  | {
      readonly type: 'stat-compare';
      readonly stat: CombatStatKey;
      readonly op: Comparison;
      /** Stat del rival; por defecto, el mismo. */
      readonly foeStat?: CombatStatKey;
      readonly plus?: number;
    }
  /**
   * Nº de aliados de la unidad (o del rival, con who 'foe') a `distance`
   * casillas o menos (sin `distance`, en todo el mapa), comparado con
   * `count`. Con los mismos filtros opcionales que los valores calculados.
   */
  | (Omit<NearbyFilters, 'within'> & {
      readonly type: 'allies-within';
      readonly who?: 'unit' | 'foe';
      readonly distance?: number;
      readonly op: Comparison;
      readonly count: number;
    })
  /** Lo mismo con los otros rivales de la unidad (sin contar a su rival en este combate). */
  | (Omit<NearbyFilters, 'within'> & {
      readonly type: 'foes-within';
      readonly who?: 'unit' | 'foe';
      readonly distance?: number;
      readonly op: Comparison;
      readonly count: number;
    })
  /** Turno del combate. */
  | { readonly type: 'turn'; readonly op: Comparison; readonly value: number }
  /** Turno impar o par (Odd Spd Wave 4). */
  | { readonly type: 'turn-parity'; readonly is: 'odd' | 'even' }
  /** La unidad (o el rival) es el capitán de su equipo. */
  | { readonly type: 'is-captain'; readonly who?: 'unit' | 'foe' }
  /**
   * Es el primer combate de la unidad (o del rival) de esta clase en el
   * turno: el primero que inicia, si inicia; el primero en que la atacan, si
   * defiende (CombatSituation.firstCombatThisTurn).
   */
  | { readonly type: 'first-combat'; readonly who?: 'unit' | 'foe' }
  /**
   * La unidad (o el rival) tiene un estado concreto (`status`, id de
   * data/statuses.json) o algún efecto Bonus/Penalty (`kind`). Con `kind`
   * cuentan también los bonus/penalizaciones de stats (docs/mecanicas/estados.md §3).
   */
  | { readonly type: 'has-status'; readonly who?: 'unit' | 'foe'; readonly status: string }
  | { readonly type: 'has-status'; readonly who?: 'unit' | 'foe'; readonly kind: 'bonus' | 'penalty' }
  /** Comparación general entre dos valores calculados. */
  /** `noPhantom`: aunque compare a las dos unidades, sin los stats "fantasma" (lo dice el texto de Wyvern Rift). */
  | { readonly type: 'compare'; readonly left: Amount; readonly op: Comparison; readonly right: Amount; readonly noPhantom?: true }
  /**
   * El Special de la unidad (o del rival) se activa de esa forma: 'attack' = "si
   * el ataque de la unidad puede activar su Special", también los de área;
   * 'offensive' = lo mismo "(excluding area-of-effect Specials)"; 'defensive' =
   * "si el ataque del rival puede activar el Special de la unidad". Sin
   * Special no se cumple.
   */
  | {
      readonly type: 'special-trigger';
      readonly who?: 'unit' | 'foe';
      readonly trigger: SpecialEffect['trigger'] | 'attack';
    }
  /** El cooldown máximo de su Special está acelerado (menor que el del Special). */
  | { readonly type: 'special-accelerated'; readonly who?: 'unit' | 'foe' }
  /**
   * Su Special se activó antes o durante el combate (área, ofensivo,
   * defensivo o Miracle). Solo tiene sentido en bloques de después del
   * combate: se mira al terminar el combate.
   */
  | { readonly type: 'special-triggered'; readonly who?: 'unit' | 'foe' }
  /**
   * Dio algún golpe en el combate ("si la unidad atacó"). Como
   * special-triggered: solo en bloques de después del combate.
   */
  | { readonly type: 'attacked'; readonly who?: 'unit' | 'foe' }
  /**
   * Al terminar el combate, su contador de Special está a `below` de su
   * máximo (0 = en el máximo). Como special-triggered: solo después del combate.
   */
  | { readonly type: 'special-count-below-max'; readonly who?: Who; readonly below: number }
  /**
   * Sobrevivió con 1 HP en este combate por un efecto que no es un Special.
   * Como special-triggered: solo después del combate.
   */
  | { readonly type: 'survived'; readonly who?: Who }
  /**
   * HP después del combate, en % de los máximos ("después del combate, si tiene
   * 90 % de HP o menos"): con el daño y la curación de después ya contados, salvo
   * para otro daño o curación. Como special-triggered: solo después del combate.
   */
  | { readonly type: 'hp-after-combat'; readonly who?: Who; readonly op: Comparison; readonly percent: number }
  /** Su Special es uno de estos (ids de specials.json): Deliverer's Brand. */
  | { readonly type: 'has-special'; readonly who?: Who; readonly ids: readonly string[] }
  /** Algún efecto neutraliza en este combate las penalizaciones de ese stat de la unidad o del rival (Seal Atk 4). */
  | { readonly type: 'penalty-neutralized'; readonly who?: Who; readonly stat: CombatStatKey }
  /** Algo de la situación marcado a mano (SituationFlag). 'owner' = quien lleva el aura. */
  | { readonly type: 'flag'; readonly flag: SituationFlag; readonly who?: WhoOrOwner }
  /** Tiene ventaja (o desventaja) de color en el triángulo de armas. */
  | { readonly type: 'weapon-triangle'; readonly who?: 'unit' | 'foe'; readonly is: 'advantage' | 'disadvantage' }
  /** Su Special está listo al empezar el combate, o ya se activó antes de él (área). */
  | { readonly type: 'special-ready'; readonly who?: 'unit' | 'foe' }
  /** Quien lleva la skill tiene una asistencia de esa clase (Rhythm Session: Sing o Dance). */
  | { readonly type: 'has-assist'; readonly kinds: readonly AssistKind[] }
  /** Su asistencia es exclusiva (de un solo héroe). */
  | { readonly type: 'has-exclusive-assist' }
  /** Lleva un anillo de Engage (Fell Spirit). */
  | { readonly type: 'engaged'; readonly who?: 'unit' | 'foe' }
  /**
   * En este combate no actúan las skills de los aliados de la unidad (o del rival), por Feud o por un
   * efecto que las anula todas; no por los que solo anulan las de un color (Entombment).
   */
  | { readonly type: 'allies-silenced'; readonly who?: 'unit' | 'foe' }
  /** Lleva una skill, o un estado, que le deja proteger a un aliado con Savior, se active o no en este combate. */
  | { readonly type: 'carries-savior'; readonly who?: 'unit' | 'foe' }
  /** Casillas entre las dos unidades (el alcance de quien inicia). */
  | { readonly type: 'combat-distance'; readonly op: Comparison; readonly value: number }
  /** La unidad (o el rival) "ataca dos veces" en este combate. */
  | { readonly type: 'attacks-twice'; readonly who?: 'unit' | 'foe' }
  | { readonly type: 'all'; readonly of: readonly SkillCondition[] }
  | { readonly type: 'any'; readonly of: readonly SkillCondition[] }
  | { readonly type: 'not'; readonly condition: SkillCondition };

/**
 * Golpes en los que actúa un efecto de daño (combate.md §3, "Alcance"):
 * - 'all': todos.
 * - 'first-attack': el primer ataque (el primer golpe; con "ataca dos
 *   veces", los dos primeros), si el texto de la skill lo aclara.
 * - 'first-strike': solo el primer golpe, aunque ataque dos veces: las skills
 *   cuyo texto dice "first attack" sin aclarar nada (Counter Roar 3).
 * - 'follow-up': el ataque doble (el 2.º golpe; con "ataca dos veces", el
 *   3.º y el 4.º).
 * - 'consecutive': desde el segundo golpe seguido, sin un contraataque en medio.
 */
export type StrikeScope = 'all' | 'first-attack' | 'first-strike' | 'follow-up' | 'consecutive';

/**
 * Alcance del daño extra; 'special' = solo si se activa el Special ofensivo
 * de quien golpea; 'special-ready' = si su Special está listo (contador 0)
 * o ya se activó antes o durante este combate (Potent Finish);
 * 'first-follow-up' = solo el primer golpe de su ataque doble;
 * 'after-defensive-special' = solo el siguiente golpe de la unidad después de
 * activar su Special defensivo (Ice Mirror II); 'after-special' = lo mismo
 * después de activar su Special ofensivo (Divine Pulse);
 * 'potent' = solo el golpe de Potent Follow.
 */
export type BoostScope =
  | StrikeScope
  | 'special'
  | 'special-ready'
  | 'first-follow-up'
  | 'after-defensive-special'
  | 'after-special'
  | 'potent';

/**
 * Alcance de una reducción (golpes del rival contra la unidad):
 * 'foe-special' = cuando se activa el Special ofensivo del rival;
 * 'unit-special' = cuando se activa el Special defensivo de la unidad;
 * 'unit-special-ready' = si el Special de la unidad está listo o ya se
 * activó en este combate; 'either-special-ready' = lo mismo con el de la
 * unidad o el del rival (familia Armored Beacon);
 * 'after-special' = el siguiente golpe del rival después de que la unidad
 * activa su Special ofensivo (Divine Pulse); 'non-consecutive' = los que no
 * son 'consecutive'; 'foe-second-hit' = el segundo golpe del primer ataque de
 * un rival que ataca dos veces.
 */
export type ReductionScope =
  | StrikeScope
  | 'foe-special'
  | 'unit-special'
  | 'unit-special-ready'
  | 'either-special-ready'
  | 'after-special'
  | 'non-consecutive'
  | 'foe-second-hit';

/**
 * Parte de una cantidad que cambia golpe a golpe: se suma `amount` × lo que
 * dice `by` en el momento del golpe:
 * - 'special-count': contador de Special de la unidad (Great Aether: 40 − 10 × contador);
 * - 'unit-attacks': golpes que ya dio la unidad, sin contar este;
 * - 'foe-attacks': golpes que ya dio el rival;
 * - 'special-triggers': veces que ya se activó su Special en este combate.
 * `max`: tope de veces. `untilSpecial`: deja de contar desde que su Special se
 * activa en este combate (Aether's Path).
 */
export interface LiveStep {
  readonly by: 'special-count' | 'unit-attacks' | 'foe-attacks' | 'special-triggers';
  readonly amount: Amount;
  readonly max?: number;
  readonly untilSpecial?: boolean;
}

/**
 * Momento de un cambio del contador de Special. 'foe-second-hit' = antes del
 * segundo golpe del primer ataque de un rival que ataca dos veces;
 * 'unit-every-hit' = antes de cada golpe de la unidad; 'unit-every-follow-up' =
 * antes de cada golpe de sus ataques dobles; 'after-first-special' = justo
 * después de la primera vez que la unidad activa su Special en el combate;
 * 'area-special' = antes de activar el Special de área, fuera del combate.
 */
export type CountMoment =
  | 'unit-first-attack'
  | 'unit-first-follow-up'
  | 'foe-first-attack'
  | 'foe-first-follow-up'
  | 'foe-second-hit'
  | 'unit-every-hit'
  | 'unit-every-follow-up'
  | 'after-first-special'
  | 'area-special';

/** Dónde actúa una reducción: golpes del combate, Specials de área o los dos. */
export type DamageApplies = 'combat' | 'aoe' | 'both';

/** Efecto que actúa durante el combate. */
export type CombatEffect =
  /**
   * Bonus de combate para la unidad (se suman con todos los demás). Un valor
   * calculado que da menos de 0 cuenta como 0.
   */
  | { readonly type: 'stat-boost'; readonly stats: CombatStatAmounts }
  /** Penalización de combate para el rival (también se suman). */
  | { readonly type: 'foe-stat-penalty'; readonly stats: CombatStatAmounts }
  /** Penalización de combate para la propia unidad (estados como Discord o Time's Grip). */
  | { readonly type: 'unit-stat-penalty'; readonly stats: CombatStatAmounts }
  /**
   * Neutraliza los bonus de stats del rival (todos o los de `stats`): en
   * combate sufre una penalización igual a cada bonus (Lull, Neutralize
   * Bonuses). No hace nada si el rival tiene Panic activo (estados.md §5).
   * Con of: 'unit', los de la propia unidad (Divine Vein (Haze)).
   */
  | { readonly type: 'neutralize-bonuses'; readonly stats?: readonly CombatStatKey[]; readonly of?: Who }
  /** Neutraliza las penalizaciones de stats de la unidad: gana un bonus de combate igual. */
  | { readonly type: 'neutralize-penalties'; readonly stats?: readonly CombatStatKey[] }
  /** Panic: los bonus de stats de la unidad cuentan como penalizaciones (cambian de signo). */
  | { readonly type: 'reverse-bonuses' }
  /** Neutraliza el efecto de un estado sobre la unidad (por ahora, solo Panic: Null Panic). */
  | { readonly type: 'neutralize-status'; readonly status: 'panic' }
  /**
   * Neutraliza los efectos que garantizan el doble (o que lo impiden) de la
   * unidad ('unit') o del rival ('foe'), vengan de quien vengan (Null Follow-Up).
   */
  | { readonly type: 'neutralize'; readonly what: 'guarantee-follow-up' | 'prevent-follow-up'; readonly of: 'unit' | 'foe' }
  /** La unidad tiene el doble garantizado. */
  | { readonly type: 'guarantee-follow-up' }
  /** La unidad ('unit') o el rival ('foe') no puede hacer doble. */
  | { readonly type: 'prevent-follow-up'; readonly target: 'unit' | 'foe' }
  /**
   * Vantage: contraataca antes del primer ataque del rival (solo sirve al
   * defender). Con target 'foe': "el rival puede contraatacar antes del
   * primer ataque de la unidad" (Patience).
   */
  | { readonly type: 'vantage'; readonly target?: 'unit' | 'foe' }
  /**
   * Anula las skills que cambian el orden de ataque (Hardy Bearing): las de las
   * dos unidades o, con `of`, solo las de una.
   */
  | { readonly type: 'disable-priority-changes'; readonly of?: Who }
  /**
   * Cambia la diferencia de Spd que necesita la unidad ('unit') o el rival
   * ('foe') para hacer el doble: positivo = más difícil. Todos se suman
   * (plantillas SpdDiffIncrease/Decrease de la wiki).
   */
  | { readonly type: 'follow-up-spd-difference'; readonly target: 'unit' | 'foe'; readonly amount: Amount }
  /**
   * Potent Follow X %: un golpe extra después del doble normal (o donde iría
   * si no lo hace) con X % del daño (combate.md §7). X = percentNoFollowUp
   * si la unidad no hace doble ni ataca dos veces; si no, percent. Con
   * spdMargin, solo si con esa diferencia de Spd menos haría el doble (sin
   * contar los dobles garantizados o impedidos). Solo vale el mayor X.
   */
  | {
      readonly type: 'potent-follow';
      readonly percent: Amount;
      readonly percentNoFollowUp?: Amount;
      readonly spdMargin?: number;
    }
  /**
   * Tempo: anula los efectos que dan "carga de Special +X" (what 'bonus') o
   * que quitan "carga −X" (what 'penalty') a la unidad ('unit') o al rival ('foe').
   */
  | { readonly type: 'neutralize-special-charge'; readonly what: 'bonus' | 'penalty'; readonly of: 'unit' | 'foe' }
  /**
   * Cambio fijo del contador de Special de la unidad o del rival durante el
   * combate, justo antes de un golpe (`before`): −1 = "contador −1". Los del
   * mismo momento se suman; el contador queda entre 0 y su máximo; la carga
   * (Guard, Heavy Blade…) no los cambia (plantilla CombatCooldownCount).
   */
  | {
      readonly type: 'special-count';
      readonly target: 'unit' | 'foe';
      readonly change: Amount;
      readonly before: CountMoment;
      /** Solo con 'after-first-special' (Great Aether E). */
      readonly step?: LiveStep;
    }
  /**
   * Cura a la unidad en cada golpe que da, aunque el golpe haga 0 de daño:
   * una cantidad fija, un % del daño del golpe o un % de sus HP máximos. on 'special' = solo si
   * se activa su Special ofensivo en ese golpe; 'special-ready' = si está listo
   * o ya se activó antes o durante el combate; 'follow-up' = solo en sus
   * ataques dobles. `hpBelow`: solo si en el momento del golpe la unidad tiene
   * menos de ese % de HP (Flare).
   */
  | {
      readonly type: 'heal-on-hit';
      readonly amount?: Amount;
      readonly percentOfDamage?: number;
      readonly percentOfMaxHp?: number;
      readonly on?: 'all' | 'special' | 'special-ready' | 'follow-up';
      readonly hpBelow?: number;
    }
  /**
   * La unidad o el rival no puede recuperar HP en combate, después o en los
   * dos (Deep Wounds, "el rival no puede recuperar HP").
   */
  | { readonly type: 'prevent-healing'; readonly target: 'unit' | 'foe'; readonly when: 'combat' | 'after' | 'both' }
  /**
   * Reduce un X % el efecto de Deep Wounds sobre la unidad, solo durante el
   * combate (100 = lo anula). Solo vale el mayor.
   */
  | { readonly type: 'reduce-healing-prevention'; readonly percent: number }
  /**
   * Daño al empezar el combate a la unidad o al rival: no le afectan las
   * reducciones y nunca deja a nadie por debajo de 1 HP. Se suman. Con
   * onlyIfAttacks, solo si la unidad que lleva la skill puede atacar. `alone`: no se suma a
   * los demás; cuenta el mayor entre este y la suma de los otros (Dosing Fang, combate.md §9).
   */
  | {
      readonly type: 'combat-begins-damage';
      readonly target: 'unit' | 'foe';
      readonly amount: Amount;
      readonly onlyIfAttacks?: boolean;
      readonly alone?: true;
    }
  /**
   * Curación al empezar el combate, después del daño de ese momento; solo vale
   * la mayor. `capPercentOfMaxHp`: como máximo ese % de los HP máximos + el
   * daño recibido al empezar el combate (Breath of Life 4).
   */
  | {
      readonly type: 'combat-begins-heal';
      readonly amount?: Amount;
      readonly percentOfMaxHp?: number;
      readonly capPercentOfMaxHp?: number;
    }
  /**
   * Si un golpe del rival la dejaría en 0 HP y tiene más de 1 HP, se queda
   * con 1 HP (una vez por combate; no es un Special y va antes que Miracle).
   * Si viene del Special o de su anillo (Emblem Roy), cuenta como de Special:
   * va después y no se puede anular. Con nullifyDamage, desde ese golpe el
   * daño de las dos unidades en ese combate es 0 (Hirsute Lance). Con
   * ifSpecialReady, solo si en ese momento el Special de la unidad ('unit') o el
   * de cualquiera de las dos ('either') está listo o ya se activó.
   */
  | { readonly type: 'survive-lethal'; readonly nullifyDamage?: boolean; readonly ifSpecialReady?: 'unit' | 'either' }
  /** Anula los efectos "sobrevive con 1 HP" que no son Specials de la unidad o del rival. */
  | { readonly type: 'neutralize-survive'; readonly of: 'unit' | 'foe' }
  /** La unidad no recibe daño fuera del combate (salvo Specials de área): En Garde. */
  | { readonly type: 'nullify-out-of-combat-damage' }
  /**
   * Su doble va justo después de su primer ataque, inicie quien inicie. Con
   * target 'foe', el del rival: "el rival hace su doble antes del siguiente
   * ataque de la unidad" (Great Aether).
   */
  | { readonly type: 'desperation'; readonly target?: Who }
  /** Anula los efectos que dejan al rival hacer su doble antes del siguiente ataque de la unidad (Ostian Backbone). */
  | { readonly type: 'neutralize-desperation' }
  /** Puede contraatacar a cualquier distancia. */
  | { readonly type: 'counter-any-range' }
  /** La unidad ('unit') o el rival ('foe') no puede contraatacar (Firesweep: los dos). */
  | { readonly type: 'prevent-counter'; readonly target: 'unit' | 'foe' }
  /** Anula los efectos que impiden contraatacar a la unidad (Null C-Disrupt) o, con of: 'foe', al rival. */
  | { readonly type: 'neutralize-counter-prevention'; readonly of?: Who }
  /** Las casillas defensivas no reducen el daño de ninguna de las dos unidades. */
  | { readonly type: 'disable-terrain' }
  /**
   * Desactiva los stats de Ally Support de las dos unidades en ese combate (Queensblade, Breezy Spear). Se
   * decide antes que lo demás, porque esos stats van primero: su bloque no lleva condición.
   */
  | { readonly type: 'disable-support' }
  /**
   * Los golpes del rival son efectivos contra la unidad; con `as`, solo si el
   * rival es efectivo contra ese tipo (Loptous: cuenta como dragón).
   */
  | { readonly type: 'vulnerable'; readonly as?: EffectivenessTarget }
  /**
   * Después de activar Miracle, los golpes de las dos unidades hacen 0 de daño
   * en ese combate (Vengeful God).
   */
  | { readonly type: 'nullify-damage-after-miracle' }
  /**
   * Desactiva las skills de los demás rivales (todos menos el del combate): no
   * actúan sus auras. Con of: 'unit', las de los aliados de la propia unidad
   * (estado Feud). Va en un bloque propio: se decide antes que lo demás.
   */
  | {
      readonly type: 'disable-ally-skills';
      readonly of?: 'unit' | 'foe';
      /** Solo las de los aliados con arma de estos colores (Azure Impetus: azul). */
      readonly colors?: readonly Color[];
    }
  /**
   * Anula estados concretos de la unidad (Ploy anula Bonus Doubler…): sus
   * bloques no actúan. Va en un bloque propio, antes que lo demás.
   */
  | { readonly type: 'disable-statuses'; readonly statuses: readonly string[] }
  /**
   * Las reducciones % de su Special que actúan una vez por combate pueden
   * actuar dos (Prof's Guidance, Fell Spirit…); no vale para las del anillo. `unlimited`: todas las
   * que tienen un número de veces por combate, las que hagan falta (Fell Barrier).
   */
  | { readonly type: 'repeat-special-reductions'; readonly unlimited?: true }
  /** Sus golpes son efectivos contra estos tipos, además de los de su arma. */
  | { readonly type: 'effective-against'; readonly targets: readonly EffectivenessTarget[] }
  /** Anula la efectividad del rival contra la unidad por estos tipos. */
  | { readonly type: 'neutralize-effectiveness'; readonly targets: readonly EffectivenessTarget[] }
  /** El daño de los golpes del rival se calcula al X % (se multiplica con Potent Follow). */
  | { readonly type: 'scale-foe-damage'; readonly percent: number }
  /** El daño de los golpes de la propia unidad se calcula al X % (Hunter's Volley: 80; Veteran's Axe: 150). */
  | { readonly type: 'scale-damage'; readonly percent: number }
  /** Los golpes de la unidad hacen como mínimo X de daño, después de las reducciones (Umbra Burst). */
  | { readonly type: 'damage-floor'; readonly min: number }
  /**
   * Si el daño antes de las reducciones es menor que los HP del rival − 1, pasa
   * a ser los HP del rival − 1 (Bane, Mounting Fear).
   */
  | { readonly type: 'raise-damage-to-foe-hp'; readonly on: 'special' | 'first-attack' | 'first-strike' }
  /**
   * Daño extra = X % de los HP que le faltan a la unidad en el momento del
   * golpe ("daño que ha recibido": Berserker Axe), como máximo `max`.
   */
  | { readonly type: 'missing-hp-damage'; readonly percent: number; readonly max?: number; readonly on?: 'all' | 'special' }
  /**
   * Reduce el daño de los golpes del rival en los HP que le faltan al rival en
   * ese momento ("daño total hecho al rival": Dosing Fang), entre min y max.
   */
  | { readonly type: 'dealt-damage-reduction'; readonly min?: number; readonly max: number; readonly on?: 'all' | 'foe-special' }
  /**
   * La unidad o el rival no puede activar Specials en combate; `aoe`: tampoco
   * de área. on 'unit-special' (con target 'foe'): solo los del rival que
   * activaría el golpe en el que se activa el Special de la unidad (True Lunar
   * Flash); 'unit-special-follow-up': eso mismo solo en sus ataques dobles.
   */
  | {
      readonly type: 'prevent-special';
      readonly target: Who;
      readonly aoe?: boolean;
      readonly on?: 'unit-special' | 'unit-special-follow-up';
    }
  /** Desactiva la skill del rival que calcula el daño de su bastón como el de otras armas. */
  | { readonly type: 'neutralize-staff-full-damage' }
  /**
   * Si la unidad activa un Potent Follow de menos de X %, pasa a ser de X %.
   * Con ifSpecialReady, solo si su Special está listo o ya se activó antes o
   * durante el combate cuando llega ese golpe (Astra Storm).
   */
  | { readonly type: 'raise-potent-follow'; readonly percent: number; readonly ifSpecialReady?: boolean }
  /**
   * Resonance: en cada golpe, daño = HP perdidos desde que empezó el combate ×
   * perHp, entre min y max.
   */
  | { readonly type: 'lost-hp-damage'; readonly perHp: number; readonly min: number; readonly max: number }
  /** Resonance: rebaja las reducciones % del rival en (HP perdidos × perHp) %, entre min y max. */
  | { readonly type: 'lost-hp-cut-reduction'; readonly perHp: number; readonly min: number; readonly max: number }
  /** El Special defensivo de la unidad, si se activa, reduce el daño dos veces (Shield Fighter). */
  | { readonly type: 'defensive-special-twice' }
  /** Anula "usa la menor entre Def y Res" del rival; `aoe`: también en sus Specials de área. */
  | { readonly type: 'disable-lower-defense'; readonly aoe?: boolean }
  /** Baja en X el daño de su propio Special ofensivo (Emblem Marth). */
  | { readonly type: 'weaken-special'; readonly amount: number }
  /** La unidad tiene ventaja de color sea cual sea el color del rival (tomos -raven, Duality, Emblem Leif). */
  | { readonly type: 'triangle-advantage' }
  /**
   * La unidad cuenta como de este color en el triángulo de armas (Styles
   * "Weapon Triangle"), y para nada más: "contra un rival rojo" sigue mirando
   * el color de su arma. Va antes que lo demás: lo ve la condición weapon-triangle.
   */
  | { readonly type: 'triangle-color'; readonly color: Color }
  /**
   * El triángulo mejora un escalón para la unidad: desventaja → nada → ventaja
   * (Ruined Sky Style). También va antes que lo demás.
   */
  | { readonly type: 'triangle-stage' }
  /** Anula las afinidades (Triangle Adept) de las dos unidades. */
  | { readonly type: 'neutralize-affinity' }
  /** Cada ataque suyo son dos golpes. */
  | { readonly type: 'attacks-twice' }
  /**
   * Carga de Special ±1 por golpe para la unidad o el rival. `on` dice qué
   * golpes: los de la unidad, los del rival o todos. Los +1 no se acumulan,
   * los −1 tampoco, y un +1 con un −1 se anulan.
   */
  | {
      readonly type: 'special-charge';
      readonly target: 'unit' | 'foe';
      readonly amount: 1 | -1;
      readonly on: 'unit-attacks' | 'foe-attacks' | 'all-attacks';
    }
  /**
   * Daño extra ("inflige +X de daño"): se suma a los golpes de la unidad
   * (target 'unit', por defecto) o a los del rival contra ella (target 'foe',
   * como Exposure). El valor se calcula en centésimas: los decimales de todos
   * los efectos se suman y se redondea una vez (combate.md §3).
   * `aoe`: también suma al daño de sus Specials de área (combate.md §8); 'only', solo a ese.
   */
  | {
      readonly type: 'damage-boost';
      readonly amount: Amount;
      readonly target?: 'unit' | 'foe';
      readonly on?: BoostScope;
      readonly aoe?: boolean | 'only';
      /**
       * Solo si, en el momento de dar el golpe, la unidad tiene este % de HP o
       * menos (Wrath; no se mira al empezar el combate).
       */
      readonly hpAtMost?: number;
      /** Lo mismo con este % de HP o más (New War Axe). */
      readonly hpAtLeast?: number;
      /** Parte que cambia golpe a golpe (Final Say: + 5 × nº de ataques). */
      readonly step?: LiveStep;
    }
  /**
   * Reduce un X % el daño que recibe la unidad. Varias reducciones se
   * multiplican. `applies`: en los golpes del combate (por defecto), en los
   * Specials de área o en los dos.
   */
  | {
      readonly type: 'damage-reduction';
      readonly percent: Amount;
      readonly on?: ReductionScope;
      readonly applies?: DamageApplies;
      /** Solo en el primer golpe del rival en que se cumple `on` ("una vez por combate"). */
      readonly once?: boolean;
      /** Lo mismo, pero hasta N golpes ("dos veces por combate"). */
      readonly times?: number;
      /** Parte que cambia golpe a golpe (Great Aether: − 10 × contador de Special). */
      readonly step?: LiveStep;
      /** Aunque venga de la skill del Special, cuenta como "que no es de Special" (Vital Astra). */
      readonly nonSpecial?: boolean;
    }
  /** Reduce en X el daño que recibe la unidad (se suman en centésimas y se redondea una vez). */
  | {
      readonly type: 'flat-damage-reduction';
      readonly amount: Amount;
      readonly on?: ReductionScope;
      readonly applies?: DamageApplies;
    }
  /**
   * El daño que recibe queda en `max` como mucho (por defecto 1): Collapsed
   * Star. Con of: 'foe', el que hace ella (Oath Dagger).
   */
  | {
      readonly type: 'damage-cap';
      readonly max?: number;
      readonly on?: ReductionScope;
      /** Solo en el primer golpe del rival en que se cumple `on` (Bold Stance). */
      readonly once?: boolean;
      readonly of?: Who;
    }
  /**
   * Rebaja un X % cada reducción porcentual que no viene de un Special: las
   * del rival (`of: 'foe'`, Halves non-Special damage reduction) o las propias
   * (`of: 'unit'`, Laguz Friend 4). on 'special-ready' (solo con of 'foe'): en
   * los golpes que da la unidad con su Special listo o ya activado; on
   * 'special', solo en los que activan su Special ofensivo (Love of Nerthuz).
   */
  | {
      readonly type: 'reduce-damage-reduction';
      readonly percent: Amount;
      readonly of: 'unit' | 'foe';
      readonly on?: 'special-ready' | 'special';
    }
  /**
   * Anula las reducciones porcentuales que no vienen de un Special (Share
   * Spoils: las propias). on 'special' (solo con of 'foe'): solo en los
   * golpes en que se activa el Special ofensivo de la unidad. on
   * 'after-defensive-special': solo en su siguiente golpe después de activar
   * su Special defensivo (Dual Ice Mirrors); 'follow-up': solo en sus ataques
   * dobles (Obsession).
   */
  | {
      readonly type: 'neutralize-damage-reduction';
      readonly of: 'unit' | 'foe';
      readonly on?: 'special' | 'after-defensive-special' | 'follow-up';
    }
  /**
   * "El siguiente ataque de la unidad hace + el daño reducido" (Reflex): lo
   * que se le redujo en los golpes del rival (`from`) se suma como daño extra
   * a su siguiente golpe. Con `percent`, suma ese % del daño del golpe del
   * rival antes de las reducciones (familia Briar Save). Con «unit-special»,
   * los golpes en que se activa el Special defensivo de la unidad; `min` = lo
   * mínimo que suma (Dual Ice Mirrors: 40 % de su Res).
   */
  | {
      readonly type: 'damage-from-reduction';
      readonly from: 'first-attack' | 'first-strike' | 'all' | 'unit-special';
      readonly percent?: number;
      readonly min?: Amount;
    }
  /**
   * Stat "fantasma" (Spurn, Close Call): solo cuenta cuando una skill compara
   * ese stat de la unidad con el del rival (condiciones stat-compare y
   * términos diff). No cambia el daño ni el doble.
   */
  | { readonly type: 'phantom-stat'; readonly stats: Readonly<Partial<Record<CombatStatKey, number>>> }
  /**
   * Calcula su daño con la menor entre la Def y la Res del rival (Hexblade).
   * `aoe`: también en sus Specials de área. on 'special': solo en el golpe que
   * activa su Special (Seidr Shell).
   */
  | { readonly type: 'lower-defense'; readonly aoe?: boolean; readonly on?: 'special' }
  /**
   * Calcula siempre su daño con este stat del rival (Hel Scythe: la Res). No es
   * "usa la menor entre Def y Res": no lo anula disable-lower-defense.
   */
  | { readonly type: 'use-defense'; readonly stat: 'def' | 'res'; readonly aoe?: boolean }
  /**
   * Al activarse su Special ofensivo, el golpe se calcula con el X % de este
   * stat de la unidad en lugar de su Atk (Sandstorm: 150 % de su Def).
   */
  | { readonly type: 'special-attack-stat'; readonly stat: CombatStatKey; readonly percent: number }
  /** Afinidad: triángulo de armas +X % (Triangle Adept, armas gema). */
  | { readonly type: 'triangle-adept'; readonly percent: number }
  /** Cancel Affinity 1, 2 o 3; `foeOnly`: no anula la afinidad propia (el estado Cancel Affinity). */
  | { readonly type: 'cancel-affinity'; readonly level: 1 | 2 | 3; readonly foeOnly?: true }
  /** Bastón sin la mitad de daño (Wrathful Staff). */
  | { readonly type: 'staff-full-damage' };

/**
 * A quién llega un efecto de después del combate: a uno de los dos que combaten
 * o a un grupo de unidades del mapa. En un grupo nunca están los dos que
 * combaten: "al objetivo y a los rivales a 2 casillas de él" son dos efectos.
 */
export type AfterCombatTarget = 'unit' | 'foe' | AfterCombatGroup;

export interface AfterCombatGroup extends NearbyFilters {
  /** Aliados de la unidad u otros rivales. */
  readonly who: 'allies' | 'foes';
  /** Las distancias se cuentan desde la unidad o desde su rival (el "objetivo"). */
  readonly around: 'unit' | 'foe';
  /** También si la unidad cayó en el combate (Fire Emblem). */
  readonly evenIfDefeated?: true;
  /** Solo los rivales que alcanzó su Special de área en este combate (Holy-Knight Glow). */
  readonly specialArea?: true;
  /** En un aura, con who 'allies': solo quien la lleva (Hippity-Hop Axe). */
  readonly owner?: true;
  /** Después de los filtros: solo los más cercanos, o los que más tienen de esos stats (si empatan, todos). */
  readonly nearest?: true;
  readonly highest?: readonly CombatStatKey[];
}

/**
 * Efecto que actúa después del combate, en este orden (combate.md §9): daño y
 * curación, estados, bonus y penalizaciones de stats, contador de Special y
 * movimientos. Lo que llega a otras unidades lo aplica el mapa.
 */
export type AfterCombatEffect =
  /** Daño fuera de combate: nunca deja a nadie en 0 HP. */
  | { readonly type: 'damage'; readonly target: AfterCombatTarget; readonly amount: Amount }
  /** Con ignoresDeepWounds, cura aunque no pueda recuperar HP (Life Unending II). */
  | {
      readonly type: 'heal';
      readonly target: AfterCombatTarget;
      readonly amount: Amount;
      readonly ignoresDeepWounds?: boolean;
    }
  /** Deja un estado (id de data/statuses.json); se guarda en el resultado. */
  | { readonly type: 'inflict-status'; readonly target: AfterCombatTarget; readonly status: string }
  /** Quita un estado (Truly Instigated quita Imbue). */
  | { readonly type: 'remove-status'; readonly target: AfterCombatTarget; readonly status: string }
  /** Bonus o penalización de stats (valores positivos): solo cuenta el mayor de cada stat. */
  | { readonly type: 'stat-bonus' | 'stat-penalty'; readonly target: AfterCombatTarget; readonly stats: CombatStatAmounts }
  /** Cambia el contador de Special (−2 = "contador −2"), entre 0 y su máximo. */
  | { readonly type: 'special-count'; readonly target: AfterCombatTarget; readonly change: number }
  /** Mueve a los que combaten (AFTER_COMBAT_MOVES); si no caben, nadie se mueve. */
  | { readonly type: 'move'; readonly move: AfterCombatMove }
  /** Lo que solo existe en el mapa: otra acción, Great Talent, Cadenza… (map/format.ts). */
  | AfterCombatMapEffect;

/**
 * Movimientos de después del combate: 'retreat' = la unidad se aleja 1 casilla
 * (Hit and Run); 'drag-back' = además el rival ocupa la que deja (Drag Back);
 * 'swap' = se cambian el sitio (Lunge); 'push' = el rival se aleja 1 casilla
 * (Knock Back); 'swap-partner' = la unidad y su pareja de apoyo se cambian el sitio
 * (Constant Dagger).
 */
export const AFTER_COMBAT_MOVES = ['retreat', 'drag-back', 'swap', 'push', 'swap-partner'] as const;
export type AfterCombatMove = (typeof AFTER_COMBAT_MOVES)[number];

/**
 * Aura: el bloque no es (solo) para quien lleva la skill, sino para los
 * combates de sus aliados o los de ciertos rivales (docs/mecanicas/skills.md
 * §7). Dentro del bloque, "unidad" es quien combate y "rival", su oponente.
 */
export interface Aura {
  /**
   * 'allies' = aliados (sin quien la lleva); 'unit-and-allies' = también ella;
   * 'foes' = los combates de esos rivales contra cualquiera de su equipo.
   */
  readonly to: 'allies' | 'unit-and-allies' | 'foes';
  /** Casillas entre quien la lleva y el aliado (o el rival, con 'foes'). */
  readonly within?: number;
  /** Dentro de las N filas o N columnas centradas en quien la lleva. */
  readonly rowsColumns?: number;
  /** Dentro de las R filas y las C columnas centradas en quien la lleva. */
  readonly area?: readonly [number, number];
}

/**
 * Bloque de efectos de una skill: cuándo actúa, con qué condición (opcional)
 * y qué hace. Los del mapa ('on-map' y 'always') están en map/format.ts.
 */
export type SkillEffectBlock = CombatBlock | MapBlock | PropertyBlock;

/**
 * Límite de un bloque de combate, por skill y por quien la lleva: 'turn' = una
 * vez por turno; 'rest' = descansa 2 turnos contando el del uso (usado en el 1, vuelve en el 3); 'map' = una vez por partida.
 * Solo se gasta si llega a actuar, en el combate que sea: sobrevivir con 1 HP, si hizo
 * falta; lo que espera a su Special, si se activó. 'triangle' = dos combates por turno, contando juntas
 * todas las skills que cambian el triángulo así (Isaach's Brand, Quadruple Hit).
 */
export type CombatLimit = 'turn' | 'rest' | 'map' | 'triangle';

interface CombatBlockBase {
  readonly aura?: Aura;
  readonly if?: SkillCondition;
  readonly limit?: CombatLimit;
  /** El límite es de todo el equipo y se gasta solo si el rival llega a atacar (Goddess of Fate). */
  readonly teamLimit?: true;
  /** Con teamLimit: dos veces por turno entre todo el equipo, y se gasta aunque no llegue a notarse (Loving Nurturer). */
  readonly times?: 2;
  /** Se mira después de todos los demás bloques que dan o quitan stats (Guardian's Bow). */
  readonly afterStats?: true;
}

/** Lo que mira `runBattle`. */
export type CombatBlock =
  | (CombatBlockBase & { readonly when: 'during-combat'; readonly then: readonly CombatEffect[] })
  | (CombatBlockBase & { readonly when: 'after-combat'; readonly then: readonly AfterCombatEffect[] });

/**
 * Savior: cuando un rival ataca a un aliado cercano, la unidad combate en su
 * lugar (combate.md §11). Una skill o un estado puede darlo (`protects`) o
 * impedirlo (`prevents`).
 */
export interface SaviorData {
  /** Basta con que se cumpla una de las reglas. */
  readonly protects?: readonly SaviorRule[];
  readonly prevents?: SaviorPrevention;
  /** Anula que no la puedan proteger (Null Undefended). */
  readonly allowsProtection?: true;
}

export interface SaviorRule {
  /** Casillas entre la unidad y el aliado atacado. */
  readonly within: number;
  /** Armas del rival que inicia el combate; sin este campo, cualquiera. */
  readonly families?: readonly WeaponFamily[];
  readonly range?: WeaponRange;
  /** Solo si el rival tiene el mismo alcance que la unidad (Assign Decoy). */
  readonly sameRange?: true;
  /** Solo protege a su aliado objetivo (For the True King). */
  readonly ally?: 'target';
}

export interface SaviorPrevention {
  /**
   * 'foes' = en los combates de la unidad no se activa el Savior de los rivales;
   * 'unit' = el Savior de la propia unidad no se activa; 'ally' = nadie puede
   * proteger a la unidad (Undefended).
   */
  readonly who: 'foes' | 'unit' | 'ally';
  /** Solo si el rival atacado es de una de estas armas o movimientos (Ornate Bow). */
  readonly families?: readonly WeaponFamily[];
  readonly moveTypes?: readonly MoveType[];
  /** Solo mientras la unidad usa su Style. */
  readonly style?: true;
}

export const ALLY_MARKS = ['dragon-slayer', 'beast-dancer'] as const;
export type AllyMark = (typeof ALLY_MARKS)[number];

interface SkillDataBase {
  readonly id: string;
  readonly name: string;
  readonly wikiPage: string;
  /** Descripción propia, en español (no la oficial). */
  readonly description?: string;
  /** Solo puede llevarla su dueño original (arma exclusiva, etc.). */
  readonly exclusive: boolean;
  /** Tipos de arma que pueden llevarla. Ausente = cualquiera. */
  readonly canUseWeapon?: readonly WeaponTypeId[];
  /** Tipos de movimiento que pueden llevarla. Ausente = cualquiera. */
  readonly canUseMove?: readonly MoveType[];
  /**
   * Lo que la skill suma a los stats visibles (p. ej. "Atk +3"). Mismo
   * criterio que el campo StatModifiers de la base de datos de la wiki: en las
   * armas **incluye el poder** (Missiletainn de tomo, poder 14 → { atk: 14 }).
   */
  readonly statModifiers?: Partial<Stats>;
  /**
   * Cambia el cooldown máximo del Special equipado: −1 = acelerar (Killing
   * Edge+), +1 = ralentizar. Es el campo Cooldown de la wiki en las skills que
   * no son Specials.
   */
  readonly specialCooldownChange?: number;
  readonly effects: readonly SkillEffectBlock[];
  /** Savior: a quién protege, o de quién lo impide (combate.md §11). */
  readonly savior?: SaviorData;
  /**
   * Su "aliado objetivo" cuando la pareja de apoyo no está en el equipo: el que
   * más tiene de este stat al empezar la batalla, sin contar a la unidad.
   */
  readonly targetAlly?: StatKey;
  /**
   * Qué aliados cumplen el filtro `marked` de esta skill: 'dragon-slayer' = su
   * arma es efectiva contra dragones; 'beast-dancer' = bestia que puede llevar Sing o
   * Dance (UnitData.dancer), aunque no la tenga equipada.
   */
  readonly marks?: AllyMark;
  /**
   * Lo que la skill hace en el mapa y el formato (map/format.ts) no sabe decir,
   * en una frase: en el duelo se pone a mano.
   */
  readonly mapPart?: string;
  /** Lo que hace en otros modos (Aether Raids, EXP…): en Summoner Duels, nada. */
  readonly otherModes?: string;
  /** Efecto que sí cambia el combate y que el motor todavía no sabe aplicar. */
  readonly pending?: string;
}

export interface WeaponSkillData extends SkillDataBase {
  readonly slot: 'weapon';
  /** Poder (Mt). Ya está incluido en statModifiers.atk; no sumarlo otra vez. */
  readonly might: number;
  /** Obligatorio en las armas: como mínimo lleva el poder en atk. */
  readonly statModifiers: Partial<Stats>;
  /** Alcance: 1 = cuerpo a cuerpo, 2 = a distancia. */
  readonly range: WeaponRange;
  readonly effectiveAgainst?: readonly EffectivenessTarget[];
  /**
   * Efectos con el arma refinada, si cambian: `any` sustituye a `effects` en
   * cualquier refinado; `skill1` y `skill2` son lo que añade cada refinado de
   * efecto a `any` (o a `effects`, si no hay `any`).
   */
  readonly refineEffects?: {
    readonly any?: readonly SkillEffectBlock[];
    readonly skill1?: readonly SkillEffectBlock[];
    readonly skill2?: readonly SkillEffectBlock[];
  };
  /** Savior que cambia con el primer refinado de efecto (skill1) o, con `any`, con todos; sustituye a `savior`. */
  readonly refineSavior?: SaviorData & { readonly any?: true };
}

/**
 * De dónde sale el daño extra de un Special ofensivo (docs/mecanicas/combate.md §8).
 * Los porcentajes son enteros. Con `if`, la fórmula solo cuenta si se cumple la
 * condición, con los stats finales del combate: "80 % con ventaja de color; si
 * no, 70 %" = 70 % + 10 % con esa condición (se suman antes de redondear).
 */
export type SpecialDamageFormula = SpecialDamageSource & {
  readonly if?: SkillCondition;
  /** Parte del % (o de la cantidad fija) que cambia golpe a golpe (Great Aether). */
  readonly step?: LiveStep;
  /** Solo si, al activarse, la unidad tiene este % de HP o más (Flare). */
  readonly hpAtLeast?: number;
};

export type SpecialDamageSource =
  /** "+X % del daño" (Glimmer, Astra, Night Sky): X % del DañoBase. */
  | { readonly from: 'base-damage'; readonly percent: number }
  /** "+X % de un stat de la unidad" (Bonfire: Def; Iceberg: Res; Draconic Aura: Atk…). */
  | { readonly from: 'unit-stat'; readonly stat: 'atk' | 'spd' | 'def' | 'res'; readonly percent: Percent }
  /** "+X % del mayor entre varios stats de la unidad" (Waning Shot: Spd o Def). */
  | { readonly from: 'greatest-unit-stat'; readonly stats: readonly CombatStatKey[]; readonly percent: number }
  /** "Trata la Def/Res del rival como si fuera X % menor" (Moonbow, Luna, Aether). */
  | { readonly from: 'foe-mitigation'; readonly percent: number }
  /** "+X % del daño recibido" (Reprisal, Vengeance): X % de los HP que le faltan. */
  | { readonly from: 'missing-hp'; readonly percent: number }
  /**
   * "+X % de un stat del rival" (Ruptured Sky: Atk), con el stat del rival en
   * combate. `against`: otro % contra ciertas familias de arma.
   */
  | {
      readonly from: 'foe-stat';
      readonly stat: 'atk' | 'spd' | 'def' | 'res';
      readonly percent: number;
      readonly against?: { readonly families: readonly WeaponFamily[]; readonly percent: number };
    }
  /** "+X % del mayor entre el stat de la unidad y el del rival" (Archrival: Atk). */
  | { readonly from: 'greatest-of-both'; readonly stat: CombatStatKey; readonly percent: number }
  /** "+X de daño", fijo o calculado (Makings of a King: su Great Talent de Def). */
  | { readonly from: 'flat'; readonly amount: Amount };

/** Qué hace un Special y cuándo se activa. */
export type SpecialEffect =
  /** Se activa en un golpe de la unidad. */
  | {
      readonly trigger: 'offensive';
      /** Una fórmula o varias, que se suman (Lunar Flash II). */
      readonly damage?: SpecialDamageFormula | readonly SpecialDamageFormula[];
      /** Cura X % del daño hecho en ese golpe (Noontime, Sol, Aether). */
      readonly healPercent?: number;
    }
  /** Se activa al recibir un golpe del rival a cierta distancia (Pavise, Aegis…). */
  | {
      readonly trigger: 'defensive';
      readonly reducePercent: number;
      /** Ausente = a cualquier distancia (Negating Fang). */
      readonly distance?: WeaponRange;
      /** Otro % si el arma del rival tiene este alcance (Frostbite Mirror). */
      readonly againstRange?: { readonly range: WeaponRange; readonly reducePercent: number };
    }
  /** Sobrevive con 1 HP a un golpe que lo dejaría en 0, si tenía más de 1 HP (Miracle). */
  | {
      readonly trigger: 'miracle';
      /** Después, los golpes de las dos unidades hacen 0 de daño (Invincible Sister). */
      readonly nullifyDamage?: boolean;
    }
  /** Antes del combate que inicia la unidad: daño de área (Rising, Blazing, Growing…). */
  | { readonly trigger: 'before-combat'; readonly multiplierPercent: number; readonly area: SpecialArea }
  /**
   * Después del combate que inicia la unidad, si sobrevive con el contador a 0
   * (Galeforce). En combate solo se carga; no cuenta como "Special activado".
   */
  | { readonly trigger: 'after-combat' }
  /** Al curar con un bastón, o en el mapa (Imbue): en combate solo se carga. */
  | { readonly trigger: 'map' };

/**
 * Zona de un Special de área, dibujada por filas de arriba abajo: 't' = el rival
 * atacado, 'x' = las demás casillas de la zona, '.' = fuera. Si depende de la
 * dirección del ataque, hay dos dibujos con la unidad ('u') debajo del rival
 * (`straight`) o debajo y a la izquierda (`diagonal`); los demás casos son
 * giros y reflejos de esos (map/area.ts).
 */
export type SpecialArea = readonly string[] | { readonly straight: readonly string[]; readonly diagonal: readonly string[] };

export interface SpecialSkillData extends SkillDataBase {
  readonly slot: 'special';
  /** Cooldown máximo base (antes de acelerar o ralentizar). */
  readonly cooldown: number;
  readonly special: SpecialEffect;
}

export interface AssistSkillData extends SkillDataBase {
  readonly slot: 'assist';
  /** Una lista si es de dos clases a la vez (Magic Shield: rally y staff). */
  readonly assistKind: AssistKind | readonly AssistKind[];
}

export interface PassiveSkillData extends SkillDataBase {
  readonly slot: 'a' | 'b' | 'c' | 'seal' | 'x' | 'captain' | 'emblem';
  /** Anillos de Engage: id del Emblem Hero, que no puede llevar su propio anillo. */
  readonly emblemUnit?: string;
  /**
   * Skill A, B o C que también existe como Sacred Seal (tabla SacredSealCosts
   * de la wiki): se puede equipar además en la ranura de sello.
   */
  readonly sacredSeal?: boolean;
}

export type SkillData = WeaponSkillData | AssistSkillData | SpecialSkillData | PassiveSkillData;

// ── Estados (data/statuses.json) ─────────────────────────────────────────

/**
 * Estado (status effect). 'bonus' = efecto 【Bonus】 (positivo, dura hasta el
 * inicio de la siguiente fase de su equipo); 'penalty' = efecto 【Penalty】
 * (negativo, dura hasta la siguiente acción de la unidad). Los bonus y
 * penalizaciones de stats (Rally, Threaten…) no van aquí: son
 * BattleUnit.bonuses y BattleUnit.penalties. Ver docs/mecanicas/estados.md.
 */
export interface StatusData {
  readonly id: string;
  readonly name: string;
  readonly wikiPage: string;
  /**
   * 'vein' = la unidad está en una casilla con esa Divine Vein (la que le
   * afecta: del rival, o de su equipo si es Stone). Es terreno, no un estado:
   * no cuenta como efecto Bonus ni Penalty.
   */
  readonly kind: 'bonus' | 'penalty' | 'vein';
  /**
   * Si cambia un combate 1 contra 1: 'none' = no (solo actúa en el mapa o
   * sirve para activar otras skills), 'implemented' = sí y `effects` lo
   * describe todo, 'pending' = sí, pero el motor todavía no lo sabe aplicar.
   */
  readonly combat: 'none' | 'implemented' | 'pending';
  /**
   * Puesto en la lista de efectos que enseña el juego, de menor a mayor: decide
   * cuáles son "los dos primeros" para las skills que quitan algunos. Los demás
   * van detrás.
   */
  readonly order?: number;
  /** Descripción propia, en español (no la oficial). */
  readonly description: string;
  /** Qué falta para implementarlo (solo con combat 'pending'). */
  readonly pending?: string;
  /** Savior que da o impide; lo aplica el mapa. */
  readonly savior?: SaviorData;
  /** Las skills de quien lo sufre no actúan en los combates de sus aliados (Time's Grip); lo aplica el mapa. */
  readonly silencesAuras?: true;
  /** Mismo formato que las skills; "unidad" es quien tiene el estado. */
  readonly effects: readonly SkillEffectBlock[];
}

// ── Situación del combate (la calcula el mapa; en la calculadora, a mano) ─

/**
 * Otra unidad del mapa. Todo menos la distancia es opcional: solo hace falta
 * si alguna skill lo mira.
 */
export interface NearbyUnit {
  /** En la partida, qué unidad es ("blue-2"). */
  readonly id?: string;
  /** Distancia en casillas (sin diagonales); 1 = adyacente. */
  readonly distance: number;
  readonly moveType?: MoveType;
  readonly weaponType?: WeaponTypeId;
  /**
   * Menor N (impar) para el que está dentro de las N filas o N columnas
   * centradas en la unidad: 1 = misma fila o columna, 3, 5… Sin el campo, se
   * deduce de la distancia si no hay duda (ver inRowsColumns).
   */
  readonly rowsColumns?: number;
  /**
   * Casillas de separación en vertical y en horizontal (sin signo). Solo hace
   * falta para las zonas de "R filas y C columnas"; sin el campo, cuenta como
   * dentro si por la distancia lo está seguro.
   */
  readonly position?: readonly [number, number];
  /** Ids de sus estados activos. */
  readonly statuses?: readonly string[];
  /** Solo aliados: sus estados que también actúan en este combate (Anathema). */
  readonly auraStatuses?: readonly StatusData[];
  /** Cuántos de sus estados son efectos Bonus (Ethereal Gungnir lo mira en su dueño). */
  readonly bonusEffects?: number;
  /** Cuántos de sus estados son efectos Penalty. */
  readonly penaltyEffects?: number;
  readonly bonuses?: Readonly<Partial<Record<CombatStatKey, number>>>;
  readonly penalties?: Readonly<Partial<Record<CombatStatKey, number>>>;
  /** HP en % de su máximo (por defecto, 100). */
  readonly hpPercent?: number;
  /** Solo aliados: sus HP actuales y máximos, para las skills que usan el número. */
  readonly hp?: number;
  readonly maxHp?: number;
  /**
   * Solo aliados: cumple lo que pide la skill y no se puede saber por los demás
   * campos (Tome of Favors: es bestia y puede llevar Sing o Dance).
   */
  readonly marked?: boolean;
  readonly acted?: boolean;
  readonly greatTalent?: Readonly<Partial<Record<CombatStatKey, number>>>;
  /** Solo aliados: skills suyas con auras (la Captain Skill del capitán, un Dual Support…). */
  readonly skills?: readonly SkillData[];
  /** Solo aliados: distancia (y filas o columnas) de ese aliado al rival, para auras sobre rivales. */
  readonly foeDistance?: number;
  readonly foeRowsColumns?: number;
  /** Lo mismo en vertical y horizontal, para las auras de "R filas y C columnas". */
  readonly foePosition?: readonly [number, number];
  /**
   * Solo aliados: a cuántas casillas tiene a cada uno de los suyos, contando a la unidad que
   * combate, para las auras que los cuentan. Sin el campo, solo se sabe lo de la unidad.
   */
  readonly alliesAt?: readonly number[];
  /** Solo aliados: sus stats al empezar el combate, para auras y filtros que los comparan. */
  readonly stats?: Readonly<Partial<Record<CombatStatKey, number>>>;
  /** Sus stats "fantasma" (Phantom Res 3): se suman a `stats` solo al compararlos. */
  readonly phantom?: Readonly<Partial<Record<CombatStatKey, number>>>;
  /** Solo aliados: es la pareja de apoyo (Ally Support) de la unidad. */
  readonly partner?: boolean;
  /** Solo la pareja de apoyo: rango del Ally Support. Da stats en combate (combate.md §10). */
  readonly allySupport?: AllySupportRank;
  /**
   * Solo la pareja de apoyo: los dos stats que suben otros +2 porque uno de los
   * dos es Entwined o recibió un ramo (Bouquet). Ej. el de Sharena: Atk y Spd.
   */
  readonly bouquet?: readonly CombatStatKey[];
  /**
   * Solo aliados: sin pareja de apoyo en el equipo, es el que elige la skill
   * de la unidad por tener más de cierto stat (Taciturn Axe). Sin
   * `choosesUnit`, vale también al revés.
   */
  readonly target?: boolean;
  /** Solo aliados: la skill de ese aliado elige a la unidad (Laconic Axe, Rite of Rising). */
  readonly choosesUnit?: boolean;
  /** Solo aliados: marcas suyas que mira alguna de sus auras ('acted', 'fought', 'partner-in-team'…). */
  readonly flags?: readonly SituationFlag[];
  /** Solo aliados: sus límites de "una vez por turno" ya gastados (CombatSituation.usedEffects). */
  readonly usedEffects?: readonly string[];
  /** Solo aliados: lleva un anillo de Engage. */
  readonly engaged?: boolean;
  /** Es un héroe Mythic. */
  readonly mythic?: boolean;
  /** Solo aliados: juegos de origen (los que se quieran distinguir, con cualquier nombre). */
  readonly titles?: readonly string[];
  /** No comparte ningún juego de origen con la unidad. */
  readonly otherTitle?: boolean;
}

/**
 * Lo que rodea a una unidad al empezar el combate. En la partida lo calcula el
 * tablero (map/situation.ts); en la calculadora se pone a mano.
 */
export interface CombatSituation {
  /** Aliados de la unidad (sin contarla a ella). */
  readonly allies?: readonly NearbyUnit[];
  /** Otros rivales de la unidad, sin contar a su rival en este combate. */
  readonly foes?: readonly NearbyUnit[];
  /** Es el capitán de su equipo (Summoner Duels). */
  readonly isCaptain?: boolean;
  /**
   * Es su primer combate de esta clase en el turno: el primero que inicia (si
   * inicia) o el primero en que la atacan (si defiende). Lo usan Collapsed
   * Star, Deep Star, Fallen Star…
   */
  readonly firstCombatThisTurn?: boolean;
  /** Casillas de separación con su rival, en vertical y en horizontal (sin signo). */
  readonly foePosition?: readonly [number, number];
  /** Otras cosas del mapa (SituationFlag). */
  readonly flags?: readonly SituationFlag[];
  /** Límites de bloques de combate que ya gastó en este turno (EffectUse.key). */
  readonly usedEffects?: readonly string[];
}

/** Rangos de Ally Support (apoyo entre dos héroes; no es el Summoner Support). */
export const ALLY_SUPPORT_RANKS = ['C', 'B', 'A', 'S', 'S+'] as const;
export type AllySupportRank = (typeof ALLY_SUPPORT_RANKS)[number];

// ── Build de una unidad (lo que se elige en la página) ─────────────────────────

export const SUMMONER_SUPPORT_RANKS = ['none', 'C', 'B', 'A', 'S', 'S+'] as const;
export type SummonerSupportRank = (typeof SUMMONER_SUPPORT_RANKS)[number];

export interface UnitBuild {
  readonly unitId: string;
  /** Ventaja y desventaja: las dos o ninguna, en stats distintos. */
  readonly asset: StatKey | null;
  readonly flaw: StatKey | null;
  /** 0 a 10. */
  readonly merges: number;
  /** 0 hasta maxDragonflowers(unidad). */
  readonly dragonflowers: number;
  readonly resplendent: boolean;
  readonly summonerSupport: SummonerSupportRank;
  /** Ventaja ascendida (Ascended Asset), en un stat distinto de la ventaja. */
  readonly ascended?: StatKey | null;
  /** Vignettes usadas (0 a 2): +2 a todos los stats cada una. */
  readonly vignettes?: number;
  /** Aide's Essence usada: +1 a todos los stats. */
  readonly aidesEssence?: boolean;
  /**
   * Stats que le dan los legendarios de su equipo si es su temporada (ej. HP +3
   * con Edelgard: Flame Emperor). En la partida lo calcula el mapa.
   */
  readonly blessingBonus?: Readonly<Partial<Stats>>;
  /**
   * Solo míticos: el elemento de la bendición que se les puso. Reciben los stats de los
   * legendarios de la temporada de ese elemento; sin ella, ninguno (stats.md §6c).
   */
  readonly blessing?: SeasonElement;
  /**
   * Solo legendarios con Pair Up: lo que les suma su compañero (hasta +4 por
   * stat). En Summoner Duels cuenta en su temporada, aunque no se pueda usar
   * Pair Up (stats.md §6c).
   */
  readonly pairUp?: Readonly<Partial<Record<CombatStatKey, number>>>;
  /** Merges del Emblem Hero de su anillo de Engage (0 a 10): hasta +2 por stat. */
  readonly engageMerges?: number;
  /** Merges del Chosen Hero que lo eligió ("Grant Powers", 0 a 10): hasta +2 por stat, en cualquier temporada. */
  readonly chosenMerges?: number;
  /**
   * Juega con la opción "Lv.40, No Support" (stats.md §6d): sin merges, sin Summoner
   * Support y sin desventaja. En la partida lo pone el mapa a los dos equipos.
   */
  readonly noSupport?: boolean;
  /** Id de la skill equipada en cada ranura. */
  readonly skills: Readonly<Partial<Record<SkillSlot, string>>>;
}
