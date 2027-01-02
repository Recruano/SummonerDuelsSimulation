/**
 * Resolución de las skills de las dos unidades al empezar un combate: qué
 * bloques se activan y qué efectos dejan. Reglas: docs/mecanicas/skills.md y
 * docs/mecanicas/combate.md §2 (orden de evaluación).
 */
import type { Hundredths } from '../damage';
import type {
  AreaModifiers,
  DamageFromReduction,
  DamageModifiers,
  DealtDamageReduction,
  HitScope,
  LostHpValue,
  MissingHpBoost,
  RaiseToFoeHp,
  ResolvedStep,
  ScopedAmount,
  ScopedCap,
  ScopedPercent,
} from '../combat/modifiers';
import { netSpecialCharge } from '../combat/specials';
import { canCounterattack, DEFAULT_FOLLOW_UP_SPD_DIFFERENCE, makesFollowUp, type PotentFollow } from '../combat/order';
import type { CombatStats, CountChange, HitHeal } from '../combat/simulate';
import {
  COMBAT_STAT_KEYS,
  SKILL_SLOTS,
  type AfterCombatEffect,
  type AfterCombatTarget,
  type Amount,
  type AssistKind,
  type AssistSkillData,
  type Aura,
  type Color,
  type BoostScope,
  type ReductionScope,
  type CombatEffect,
  type CombatSituation,
  type CombatStatKey,
  type EffectivenessTarget,
  type LiveStep,
  type MoveType,
  type NearbyUnit,
  type SkillCondition,
  type SkillData,
  type CombatBlock,
  type SkillEffectBlock,
  type SpecialDamageFormula,
  type SpecialEffect,
  type StatusData,
  type WeaponRange,
  type Who,
} from '../types';
import { isAfterCombatMapEffect, type AfterCombatMapEffect } from '../map/format';
import { SOURCED_LISTS, type CombatFact, type EffectOrigin, type FactBody, type ModifierSources, type SourcedList, type StatChange } from '../trace';
import { weaponTypeInfo, type WeaponTypeInfo } from '../weapons';
import { evaluateAmount, evaluateAmountHundredths, evaluatePercent, inArea, inRowsColumns, phantomStats } from './amount';
import {
  evaluateCondition,
  mentions,
  needsOutcome,
  type CombatOutcome,
  type ConditionContext,
  type ConditionUnitView,
} from './conditions';

/** Una unidad tal como entra a la evaluación de skills. */
export interface SkillSide {
  readonly skills: readonly SkillData[];
  readonly weapon: WeaponTypeInfo;
  readonly range: WeaponRange | null;
  readonly moveType?: MoveType;
  readonly mythic?: boolean;
  /** Dragonflowers usadas. */
  readonly dragonflowers?: number;
  /** Great Talent acumulado de cada stat (ya está en `stats`). */
  readonly greatTalent?: Readonly<Partial<Record<CombatStatKey, number>>>;
  /** HP al empezar el combate (después del Special de área). */
  readonly hp: number;
  readonly maxHp: number;
  /**
   * Stats con los que empieza la evaluación: visibles + bonus − penalizaciones
   * (+ bonus de combate del modo, como el de rango 1 de Summoner Duels).
   */
  readonly stats: CombatStats;
  /**
   * Stats "al empezar el combate" para los valores calculados: visibles +
   * bonus − penalizaciones, sin bonus de combate. Por defecto, stats.
   */
  readonly startStats?: CombatStats;
  /** Stats al empezar la batalla: la ficha, sin Great Talent ni lo que dan los legendarios de la temporada. Por defecto, startStats. */
  readonly battleStats?: CombatStats;
  /** Lo mismo con los HP máximos. Por defecto, maxHp. */
  readonly battleMaxHp?: number;
  /** Clase de su skill de asistencia. */
  readonly assist?: AssistKind | readonly AssistKind[];
  /** Estados activos; sus bloques se evalúan después de las skills. */
  readonly statuses?: readonly StatusData[];
  readonly situation?: CombatSituation;
  /** La de lo que pasa después del combate, si no es la misma (Queensblade). */
  readonly afterSituation?: CombatSituation;
  /** Bonus y penalizaciones de stats visibles (el mayor de cada stat). */
  readonly bonuses?: Readonly<Partial<Record<CombatStatKey, number>>>;
  readonly penalties?: Readonly<Partial<Record<CombatStatKey, number>>>;
  /**
   * `stats` ya tienen los bonus invertidos por Panic (lo decide
   * panicOutsideCombat con los estados). Si en combate Panic se activa o se
   * neutraliza de otra forma, se corrige aquí.
   */
  readonly panicApplied?: boolean;
  /** Su Special (para las condiciones special-trigger y special-accelerated). */
  readonly special?: {
    readonly trigger: SpecialEffect['trigger'];
    readonly maxCooldown: number;
    readonly baseCooldown: number;
    /** Listo al empezar el combate, o activado antes de él (área). */
    readonly ready?: boolean;
    /** Contador al empezar el combate. */
    readonly count?: number;
    /** Id de la skill. */
    readonly id?: string;
  };
}

/** Lo que solo existe en el mapa, con la skill o el estado del que viene (para sus límites). */
export type SourcedMapEffect = AfterCombatMapEffect & {
  readonly source: string;
  /** Si viene de un aura, quién la lleva (NearbyUnit.id). */
  readonly owner?: string;
  /** Solo con 'another-action'. */
  readonly rider?: AgainRider;
};

/**
 * Lo que va con una "otra acción": si se activan varias a la vez y la da otra, esta cuenta como no activada, así
 * que ni gasta su límite ni hace lo demás de su bloque (texto oficial de Future and Past).
 */
export interface AgainRider {
  readonly effects: readonly { readonly type: 'inflict-status'; readonly target: 'unit'; readonly status: string }[];
  /** Clave de su límite (EffectUse.key). */
  readonly use?: string;
}

/** Efecto de después del combate con su cantidad ya calculada. */
export type ResolvedAfterCombatEffect =
  | SourcedMapEffect
  | Exclude<AfterCombatEffect, AfterCombatMapEffect | { readonly type: 'damage' | 'heal' | 'stat-bonus' | 'stat-penalty' }>
  | {
      readonly type: 'damage' | 'heal';
      readonly target: AfterCombatTarget;
      readonly amount: number;
      readonly ignoresDeepWounds?: boolean;
      /** En un aura: quien la lleva. */
      readonly owner?: string;
    }
  | {
      readonly type: 'stat-bonus' | 'stat-penalty';
      readonly target: AfterCombatTarget;
      readonly stats: Readonly<Partial<Record<CombatStatKey, number>>>;
    };

/** Efecto con un número de usos: a quién se le gasta cuando se activa. */
export interface EffectUse {
  /** 'unit' = quien combate; 'owner' = quien lleva el aura (NearbyUnit.id). */
  readonly who: 'unit' | 'owner';
  readonly ownerId?: string;
  /** Límite por turno que se gasta (CombatSituation.usedEffects). Sin él: "una vez por mapa". */
  readonly key?: string;
  /** Lo gasta todo el equipo. */
  readonly team?: true;
}

/** Bloque de después del combate cuya condición se mira al terminar el combate. */
export interface PendingAfterCombat {
  readonly source: string;
  /** Actúa aunque quien la lleva caiga: pide haber atacado, no haber sobrevivido. */
  readonly afterDefeat: boolean;
  readonly from: EffectOrigin;
  readonly isStatus: boolean;
  readonly effects: readonly ResolvedAfterCombatEffect[];
  readonly check: (outcome: CombatOutcome) => boolean;
  /** Si se activa, gasta uno de sus usos. */
  readonly use?: EffectUse;
}

/** Datos del combate que no son de una unidad. */
export interface ResolveOptions {
  /** Turno del combate; por defecto, 1. */
  readonly turn?: number;
  /** Casillas que se movió quien inició el combate; por defecto, 0. */
  readonly spacesMoved?: number;
  /** Alcances que pueden contraatacar (counterRangesAt); por defecto, el del atacante. */
  readonly counterRanges?: readonly number[];
  /**
   * Casillas de verdad entre las dos unidades, si no son el alcance del arma de
   * quien inicia (Style de alcance o Cadenza): es lo que mira un efecto sobre
   * "los rivales a X casillas o menos" de quien lo lleva (Anathema).
   */
  readonly spacesApart?: number;
}

/** Efectos activos de una unidad, listos para el combate. */
export interface ResolvedSkills {
  /** Stats en combate (antes + bonus de combate − penalizaciones de combate). */
  readonly stats: CombatStats;
  /** Los mismos sin el tope de 0: el juego enseña el cambio completo aunque pase de 0. */
  readonly unclampedStats: CombatStats;
  readonly guaranteedFollowUps: number;
  readonly preventedFollowUps: number;
  readonly vantage: boolean;
  readonly desperation: boolean;
  readonly counterAnyRange: boolean;
  /** Un efecto (suyo, como Firesweep, o del rival) le impide contraatacar. */
  readonly counterPrevented: boolean;
  readonly attacksTwice: boolean;
  readonly specialChargeOnAttack: -1 | 0 | 1;
  readonly specialChargeWhenAttacked: -1 | 0 | 1;
  /**
   * Daño extra, reducciones, topes, rebajas de reducciones, Hexblade y "daño
   * reducido" (combat/modifiers.ts). Las rebajas y anulaciones que vienen del
   * rival ya están incluidas aquí.
   */
  readonly damage: Required<DamageModifiers>;
  /** Stats "fantasma" (solo para comparar con otra unidad). */
  readonly phantom: Readonly<Partial<Record<CombatStatKey, number>>>;
  readonly triangleAffinity: number;
  readonly cancelAffinity: 0 | 1 | 2 | 3;
  /** Su Cancel Affinity no anula la afinidad propia (solo tiene el estado). */
  readonly keepsAffinity: boolean;
  /** Tiene ventaja de color sea cual sea el color del rival (tomos -raven, Duality, Emblem Leif). */
  readonly triangleAdvantage: boolean;
  /** Color con el que cuenta en el triángulo (null = el de su arma) y escalones que gana. */
  readonly triangleColor: Color | null;
  readonly triangleStages: number;
  /** Los golpes del rival son efectivos contra ella: siempre o si es efectivo contra uno de estos tipos. */
  readonly vulnerable: boolean;
  readonly vulnerableAs: readonly EffectivenessTarget[];
  /** Las casillas defensivas no actúan para ninguna de las dos unidades. */
  readonly terrainDisabled: boolean;
  /** Tras activar Miracle, los golpes de las dos unidades hacen 0 de daño. */
  readonly miracleNullifiesDamage: boolean;
  /** Anula las afinidades de las dos unidades. */
  readonly affinityNeutralized: boolean;
  readonly staffFullDamage: boolean;
  /** Efectos de después del combate cuya condición se cumple. */
  readonly afterCombat: readonly ResolvedAfterCombatEffect[];
  /** Bloques de después del combate que dependen de lo que pase en él. */
  readonly afterCombatPending: readonly PendingAfterCombat[];
  /** Efectos de "una vez por mapa" que se gastan si sobrevive con 1 HP sin Special. */
  readonly surviveUses: readonly EffectUse[];
  /** Usos que se gastan si activa su Special en este combate (Supreme Astra). */
  readonly triggerUses: readonly EffectUse[];
  /** Usos que se gastan si el rival llega a atacar (Goddess of Fate). */
  readonly attackedUses: readonly EffectUse[];
  /** Usos que se gastan por actuar en este combate. */
  readonly uses: readonly EffectUse[];
  /** Cambio de la diferencia de Spd que necesita para hacer el doble (+ = más difícil). */
  readonly followUpSpdDifference: number;
  readonly potent: readonly PotentFollow[];
  /** Si su Potent Follow es de menos de X %, pasa a ser de X % (0 = nada). */
  readonly potentRaise: number;
  /** Lo mismo, si al llegar ese golpe su Special está listo o ya se activó. */
  readonly potentRaiseIfReady: number;
  /** No puede activar Specials en el combate. */
  readonly specialPrevented: boolean;
  /** Golpes suyos con los que el rival no puede activar su Special. */
  readonly preventsFoeSpecialOn: readonly ('unit-special' | 'unit-special-follow-up')[];
  /** "Sobrevive con 1 HP" solo si el Special de la unidad (o el de cualquiera) está listo o ya se activó. */
  readonly surviveIfReady: 'unit' | 'either' | null;
  /** Anula los cambios de orden de ataque de las dos unidades (Hardy Bearing). */
  readonly disablePriority: boolean;
  /** Cambios fijos de SU contador de Special durante el combate. */
  readonly specialCountChanges: readonly CountChange[];
  readonly healOnHit: readonly HitHeal[];
  /** No puede recuperar HP en combate / después del combate. */
  readonly healingPrevented: { readonly combat: boolean; readonly after: boolean };
  /** % en que se reduce el efecto de Deep Wounds sobre ella en combate (el mayor). */
  readonly healingReduction: number;
  /** Daño que recibe al empezar el combate (de sus skills y de las del rival). */
  readonly combatBeginsDamage: number;
  /** Lo mismo, solo si puede atacar quien lo causa: ella misma ('self') o su rival. */
  readonly combatBeginsDamageIfAttacks: readonly { readonly attacks: 'self' | 'foe'; readonly amount: number }[];
  /** Los que no se suman a los demás: cuenta el mayor entre uno de estos y la suma del resto. `attacks`: solo si puede atacar. */
  readonly combatBeginsDamageAlone: readonly { readonly attacks?: 'self' | 'foe'; readonly amount: number }[];
  /** Curación al empezar el combate (la mayor). */
  readonly combatBeginsHeal: number;
  /** Lo mismo, cada una con su máximo (que sube con el daño recibido al empezar el combate). */
  readonly combatBeginsHealCapped: readonly { readonly heal: number; readonly cap: number }[];
  /** "Sobrevive con 1 HP" (que no es Miracle), sin neutralizar. */
  readonly survive: boolean;
  /** Al sobrevivir así, el daño de las dos unidades pasa a 0. */
  readonly surviveNullifiesDamage: boolean;
  /** Su Special defensivo reduce el daño dos veces. */
  readonly defensiveSpecialTwice: boolean;
  /** Efectividad dada por un efecto, y tipos contra los que se le anula al rival. */
  readonly effectiveAgainst: readonly EffectivenessTarget[];
  readonly effectivenessNeutralized: readonly EffectivenessTarget[];
  /** Su Special con los porcentajes ya calculados (null si no tiene). */
  readonly special: SpecialEffect | null;
  /** No recibe daño fuera del combate (En Garde). */
  readonly nullifyOutOfCombatDamage: boolean;
  /** Ids de las skills con algún bloque activo (para mostrar en la interfaz). */
  readonly activeSkills: readonly string[];
  /** Ids de los estados con algún bloque activo. */
  readonly activeStatuses: readonly string[];
  /** Ids de las skills de aliados con algún aura activa para ella. */
  readonly activeAuras: readonly string[];
  /** El rival desactivó las skills de sus aliados (o un estado suyo, como Feud). */
  readonly allySkillsDisabled: boolean;
  /** Sus bonus de stats cuentan como penalizaciones en este combate (Panic sin neutralizar). */
  readonly panic: boolean;
  /** Stats cuyos bonus le neutralizó el rival. */
  readonly neutralizedBonuses: readonly CombatStatKey[];
  /** Stats cuyas penalizaciones se le neutralizaron. */
  readonly neutralizedPenalties: readonly CombatStatKey[];
  /** Se neutralizaron los efectos que garantizan / impiden su doble. */
  readonly followUpNeutralized: { readonly guarantee: boolean; readonly prevent: boolean };
  // Registro de orígenes (trace.ts): solo para explicar el combate.
  /** Lo que cambió cada stat en combate y quién. */
  readonly statChanges: readonly StatChange[];
  /** Lo demás que actúa sobre ella y quién lo da. */
  readonly facts: readonly CombatFact[];
  /** Quién da cada elemento de las listas de modificadores, en el mismo orden. */
  readonly sources: ModifierSources;
}

/** Bonus o penalizaciones de stats por stat. */
type StatMap = Readonly<Partial<Record<CombatStatKey, number>>>;

interface ChargeFlags {
  bonus: boolean;
  penalty: boolean;
}

interface Accumulator {
  stats: Record<CombatStatKey, number>;
  guaranteed: number;
  prevented: number;
  /** Quién le da ventaja de orden: sus skills ('unit') o las del rival ('foe'). */
  vantage: Set<Who>;
  desperation: Set<Who>;
  desperationNeutralized: boolean;
  /** Sus propias skills de orden de ataque no actúan (Hardy Bearing 1 y 2). */
  priorityDisabled: boolean;
  counterAnyRange: boolean;
  counterPrevented: boolean;
  attacksTwice: boolean;
  onAttack: ChargeFlags;
  whenAttacked: ChargeFlags;
  // Daño extra y reducciones (combate.md §3). Cada lista es sobre ESTA unidad:
  // boosts = en los golpes que da; el resto = en los golpes que recibe.
  boosts: ScopedAmount[];
  percentReductions: ScopedPercent[];
  flatReductions: ScopedAmount[];
  caps: ScopedCap[];
  reductionReducers: number[];
  reductionsNeutralized: boolean;
  lowerDefense: boolean;
  damageFromReduction: DamageFromReduction[];
  phantom: Partial<Record<CombatStatKey, number>>;
  /** Lo mismo para el Special de área (modo 'area'). */
  area: {
    boosts: Hundredths[];
    percentReductions: number[];
    flatReductions: Hundredths[];
    lowerDefense: boolean;
    lowerDefenseDisabled: boolean;
    useDefense: 'def' | 'res' | null;
    /** Cambio de su contador de Special antes del área. */
    countChange: number;
    /** No puede activar su Special de área. */
    prevented: boolean;
    /** Quién da cada elemento de sus listas. */
    sources: { boosts: EffectOrigin[]; percentReductions: EffectOrigin[]; flatReductions: EffectOrigin[] };
  };
  /** Cálculos que esperan a los stats finales (daño y reducciones). */
  deferred: (() => void)[];
  /** Cambios de la diferencia de Spd: se calculan antes de mirar quién hace doble. */
  deferredSpd: (() => void)[];
  triangleAffinity: number;
  cancelAffinity: 0 | 1 | 2 | 3;
  keepsAffinity: boolean;
  staffFullDamage: boolean;
  afterCombat: ResolvedAfterCombatEffect[];
  surviveUses: EffectUse[];
  triggerUses: EffectUse[];
  attackedUses: EffectUse[];
  uses: EffectUse[];
  // Lo que cambia golpe a golpe y otras piezas de skills concretas.
  damageScales: number[];
  damageFloor: number;
  raiseToFoeHp: RaiseToFoeHp[];
  missingHpBoosts: MissingHpBoost[];
  dealtReductions: DealtDamageReduction[];
  neutralizeReductionsOn: HitScope[];
  readyReducers: number[];
  specialReducers: number[];
  useDefense: 'def' | 'res' | null;
  triangleColor: Color | null;
  triangleStages: number;
  vulnerable: boolean;
  vulnerableAs: EffectivenessTarget[];
  terrainDisabled: boolean;
  miracleNullifiesDamage: boolean;
  lowerDefenseOnSpecial: boolean;
  specialAttackStat: { stat: CombatStatKey; percent: number } | null;
  surviveIfReady: 'unit' | 'either' | null;
  combatBeginsHealCapped: { heal: number; cap: number }[];
  specialPrevented: boolean;
  preventsFoeSpecialOn: ('unit-special' | 'unit-special-follow-up')[];
  staffFullDamageNeutralized: boolean;
  potentRaiseIfReady: number;
  activeSkills: string[];
  activeStatuses: string[];
  activeAuras: string[];
  // Captain Skills, anillos y auras.
  lowerDefenseDisabled: boolean;
  foeDamageScales: number[];
  lostHpBoosts: LostHpValue[];
  lostHpReducers: LostHpValue[];
  specialWeakened: number;
  triangleAdvantage: boolean;
  affinityNeutralized: boolean;
  potentRaise: number;
  counterPreventionNeutralized: boolean;
  combatBeginsDamageIfAttacks: { attacks: 'self' | 'foe'; amount: number }[];
  combatBeginsDamageAlone: { attacks?: 'self' | 'foe'; amount: number }[];
  surviveSpecial: boolean;
  surviveNullifiesDamage: boolean;
  defensiveSpecialTwice: boolean;
  allySkillsDisabled: boolean;
  /** Veces que pueden actuar las de su Special que tienen límite; 1 = las suyas. */
  specialReductionTimes: number;
  effectiveAgainst: EffectivenessTarget[];
  effectivenessNeutralized: EffectivenessTarget[];
  special: SpecialEffect | null;
  // Neutralizar (estados.md §5). Cada campo es sobre ESTA unidad.
  reverseBonuses: boolean;
  panicNeutralized: boolean;
  bonusesNeutralized: Set<CombatStatKey>;
  penaltiesNeutralized: Set<CombatStatKey>;
  guaranteeNeutralized: boolean;
  preventNeutralized: boolean;
  panic: boolean;
  /** Bonus/penalizaciones que cuentan para los valores calculados (null = aún sin decidir). */
  effectiveBonuses: StatMap | null;
  effectivePenalties: StatMap | null;
  // Dobles, Special y curación modernos. Cada campo es sobre ESTA unidad.
  maxHp: number;
  chargeNeutralized: ChargeFlags;
  spdDifference: number;
  potent: PotentFollow[];
  disablePriority: boolean;
  countChanges: CountChange[];
  healOnHit: HitHeal[];
  healingPrevented: { combat: boolean; after: boolean };
  healingReduction: number;
  combatBeginsDamage: number;
  combatBeginsHeal: number;
  survive: boolean;
  surviveNeutralized: boolean;
  nullifyOutOfCombatDamage: boolean;
  afterCombatPending: PendingAfterCombat[];
  // Registro de orígenes (trace.ts).
  statChanges: StatChange[];
  facts: CombatFact[];
  sources: Record<SourcedList, EffectOrigin[]>;
}

/** Añade un modificador a su lista y apunta quién lo da. */
function add<K extends SourcedList>(target: Accumulator, list: K, item: Accumulator[K][number], from: EffectOrigin): void {
  (target[list] as unknown[]).push(item);
  target.sources[list].push(from);
}

const note = (target: Accumulator, from: EffectOrigin, fact: FactBody): void => {
  target.facts.push({ ...fact, from } as CombatFact);
};

/** Cambia un stat en combate y apunta quién lo hace. */
function changeStat(target: Accumulator, stat: CombatStatKey, amount: number, from: EffectOrigin): void {
  target.stats[stat] += amount;
  if (amount !== 0) target.statChanges.push({ from, stat, amount });
}

function newAccumulator(stats: CombatStats, maxHp: number): Accumulator {
  return {
    maxHp,
    statChanges: [],
    facts: [],
    sources: Object.fromEntries(SOURCED_LISTS.map((k) => [k, []])) as unknown as Record<SourcedList, EffectOrigin[]>,
    activeAuras: [],
    lowerDefenseDisabled: false,
    foeDamageScales: [],
    lostHpBoosts: [],
    lostHpReducers: [],
    specialWeakened: 0,
    triangleAdvantage: false,
    affinityNeutralized: false,
    potentRaise: 0,
    counterPreventionNeutralized: false,
    combatBeginsDamageIfAttacks: [],
    combatBeginsDamageAlone: [],
    surviveSpecial: false,
    surviveNullifiesDamage: false,
    defensiveSpecialTwice: false,
    allySkillsDisabled: false,
    specialReductionTimes: 1,
    effectiveAgainst: [],
    effectivenessNeutralized: [],
    special: null,
    chargeNeutralized: { bonus: false, penalty: false },
    spdDifference: 0,
    potent: [],
    disablePriority: false,
    countChanges: [],
    healOnHit: [],
    healingPrevented: { combat: false, after: false },
    healingReduction: 0,
    combatBeginsDamage: 0,
    combatBeginsHeal: 0,
    survive: false,
    surviveNeutralized: false,
    nullifyOutOfCombatDamage: false,
    afterCombatPending: [],
    surviveUses: [],
    triggerUses: [],
    attackedUses: [],
    uses: [],
    stats: { atk: stats.atk, spd: stats.spd, def: stats.def, res: stats.res },
    guaranteed: 0,
    prevented: 0,
    vantage: new Set(),
    desperation: new Set(),
    desperationNeutralized: false,
    priorityDisabled: false,
    counterAnyRange: false,
    counterPrevented: false,
    attacksTwice: false,
    onAttack: { bonus: false, penalty: false },
    whenAttacked: { bonus: false, penalty: false },
    boosts: [],
    percentReductions: [],
    flatReductions: [],
    caps: [],
    reductionReducers: [],
    reductionsNeutralized: false,
    lowerDefense: false,
    damageFromReduction: [],
    phantom: {},
    area: {
      boosts: [],
      percentReductions: [],
      flatReductions: [],
      lowerDefense: false,
      lowerDefenseDisabled: false,
      useDefense: null,
      countChange: 0,
      prevented: false,
      sources: { boosts: [], percentReductions: [], flatReductions: [] },
    },
    deferred: [],
    deferredSpd: [],
    damageScales: [],
    damageFloor: 0,
    raiseToFoeHp: [],
    missingHpBoosts: [],
    dealtReductions: [],
    neutralizeReductionsOn: [],
    readyReducers: [],
    specialReducers: [],
    useDefense: null,
    triangleColor: null,
    triangleStages: 0,
    vulnerable: false,
    vulnerableAs: [],
    terrainDisabled: false,
    miracleNullifiesDamage: false,
    lowerDefenseOnSpecial: false,
    specialAttackStat: null,
    surviveIfReady: null,
    combatBeginsHealCapped: [],
    specialPrevented: false,
    preventsFoeSpecialOn: [],
    staffFullDamageNeutralized: false,
    potentRaiseIfReady: 0,
    triangleAffinity: 0,
    cancelAffinity: 0,
    keepsAffinity: true,
    staffFullDamage: false,
    afterCombat: [],
    activeSkills: [],
    activeStatuses: [],
    reverseBonuses: false,
    panicNeutralized: false,
    bonusesNeutralized: new Set(),
    penaltiesNeutralized: new Set(),
    guaranteeNeutralized: false,
    preventNeutralized: false,
    panic: false,
    effectiveBonuses: null,
    effectivePenalties: null,
  };
}

/** Algo que tiene bloques de efectos: una skill, un estado o un aura de un aliado. */
interface EffectSource {
  readonly id: string;
  readonly kind: 'skill' | 'status' | 'aura';
  /** Es la skill del Special o su anillo: sus reducciones cuentan como "de Special". */
  readonly special: SpecialOrigin;
  readonly effects: readonly CombatBlock[];
  /** Auras: el aliado que lleva la skill. */
  readonly owner?: ConditionUnitView;
  readonly ownerColor?: Color;
}
type SpecialOrigin = 'special' | 'emblem' | null;

function originOf(source: EffectSource, side: EffectOrigin['side']): EffectOrigin {
  const owner = source.owner?.nearby?.id;
  return { id: source.id, kind: source.kind, side, ...(owner === undefined ? {} : { owner }) };
}

const bySlot = (a: SkillData, b: SkillData) => SKILL_SLOTS.indexOf(a.slot) - SKILL_SLOTS.indexOf(b.slot);
const specialOrigin = (s: SkillData): SpecialOrigin => (s.slot === 'special' || s.slot === 'emblem' ? s.slot : null);

/** La distancia (y las filas o columnas) cumple los límites del aura. */
function inReach(
  aura: Aura,
  distance: number | undefined,
  rowsColumns: number | undefined,
  position?: readonly [number, number],
): boolean {
  if (aura.within === undefined && aura.rowsColumns === undefined && aura.area === undefined) return true;
  if (distance === undefined) return false;
  if (aura.within !== undefined && distance > aura.within) return false;
  if (aura.area && !inArea(distance, position, aura.area)) return false;
  return aura.rowsColumns === undefined || inRowsColumns(distance, rowsColumns, aura.rowsColumns);
}

const combatBlocks = (effects: readonly SkillEffectBlock[]): CombatBlock[] =>
  effects.filter((b): b is CombatBlock => b.when === 'during-combat' || b.when === 'after-combat');

/** Bloques de una skill propia que actúan en los combates de quien la lleva. */
function ownBlock(block: CombatBlock, combatDistance: number, position?: readonly [number, number]): boolean {
  if (!block.aura || block.aura.to === 'unit-and-allies') return true;
  const rowsColumns = position && 2 * Math.min(...position) + 1;
  return block.aura.to === 'foes' && inReach(block.aura, combatDistance, rowsColumns, position);
}

/** Bloques de la skill de un aliado cuya aura llega a este combate. */
function allyBlock(block: CombatBlock, ally: NearbyUnit): boolean {
  if (!block.aura) return false;
  return block.aura.to === 'foes'
    ? inReach(block.aura, ally.foeDistance, ally.foeRowsColumns, ally.foePosition)
    : inReach(block.aura, ally.distance, ally.rowsColumns, ally.position);
}

/** El dueño de un aura, para las condiciones y valores con who: 'owner'. */
function ownerView(u: NearbyUnit): ConditionUnitView {
  const assist = u.skills?.find((s): s is AssistSkillData => s.slot === 'assist');
  const stats = { atk: u.stats?.atk ?? 0, spd: u.stats?.spd ?? 0, def: u.stats?.def ?? 0, res: u.stats?.res ?? 0 };
  return {
    // Sin el dato del arma, una cualquiera: ninguna condición mira el arma del dueño.
    weapon: weaponTypeInfo(u.weaponType ?? 'red-sword'),
    range: null,
    hp: u.hpPercent ?? 100,
    maxHp: 100,
    stats,
    startStats: stats,
    battleStats: stats,
    phantom: u.phantom ?? phantomStats(u.skills ?? []),
    ...(u.bonuses ? { bonuses: u.bonuses } : {}),
    ...(u.penalties ? { penalties: u.penalties } : {}),
    statuses: [
      ...Array.from({ length: u.bonusEffects ?? 0 }, (_, i) => ({ id: `bonus-${i + 1}`, kind: 'bonus' as const })),
      ...Array.from({ length: u.penaltyEffects ?? 0 }, (_, i) => ({ id: `penalty-${i + 1}`, kind: 'penalty' as const })),
    ],
    ...(assist ? { assist: assist.assistKind } : {}),
    ...(u.moveType ? { moveType: u.moveType } : {}),
    relation: { partner: u.partner ?? false, target: (u.partner ?? false) || (u.choosesUnit ?? u.target ?? false) },
    nearby: u,
    engaged: u.engaged ?? false,
    situation: {
      flags: [...(u.acted ? (['acted'] as const) : []), ...(u.flags ?? [])],
      allies: (u.alliesAt ?? [u.distance]).map((distance) => ({ distance })),
    },
  };
}

/**
 * Lo que actúa en el combate de una unidad, en orden: sus skills por ranura
 * (Arma → Asist → Special → anillo → A → B → C → Seal → X → Captain), sus
 * estados y las auras de sus aliados. La Captain Skill solo actúa si la lleva
 * el capitán. TODO(verificar): el lugar de los estados y de las auras.
 */
function effectSources(side: SkillSide, combatDistance: number): EffectSource[] {
  const own = [...side.skills]
    .filter((s) => s.slot !== 'captain' || (side.situation?.isCaptain ?? false))
    .sort(bySlot)
    .map((s) => ({
      id: s.id,
      kind: 'skill' as const,
      special: specialOrigin(s),
      effects: combatBlocks(s.effects).filter((b) => ownBlock(b, combatDistance, side.situation?.foePosition)),
    }));
  const auras = (side.situation?.allies ?? []).flatMap((ally) => {
    const owner = ownerView(ally);
    return [...(ally.skills ?? [])]
      .sort(bySlot)
      .map((s) => ({
        id: s.id,
        kind: 'aura' as const,
        special: specialOrigin(s),
        effects: combatBlocks(s.effects).filter((b) => allyBlock(b, ally)),
        owner,
        ...(ally.weaponType ? { ownerColor: weaponTypeInfo(ally.weaponType).color } : {}),
      }))
      .filter((s) => s.effects.length > 0);
  });
  // TODO(verificar): que Feud anule también lo que llega por un estado del aliado, no solo por sus skills.
  const statusAuras = (side.situation?.allies ?? []).flatMap((ally) =>
    (ally.auraStatuses ?? []).flatMap((s) => {
      const effects = combatBlocks(s.effects).filter((b) => allyBlock(b, ally));
      return effects.length > 0 ? [{ id: s.id, kind: 'aura' as const, special: null, effects, owner: ownerView(ally) }] : [];
    }),
  );
  return [
    ...own,
    ...(side.statuses ?? []).map((s) => ({
      id: s.id,
      kind: 'status' as const,
      special: null,
      effects: combatBlocks(s.effects).filter((b) => ownBlock(b, combatDistance, side.situation?.foePosition)),
    })),
    ...auras,
    ...statusAuras,
  ];
}

/** Desactivar skills de aliados o estados va antes que todo lo demás. */
function disablesSources(block: CombatBlock): boolean {
  return block.when === 'during-combat' && block.then.some((e) => e.type === 'disable-ally-skills' || e.type === 'disable-statuses');
}

/**
 * El Special con sus porcentajes calculados ("40 + 20 × nº de aliados" % de
 * Spd) y solo con las fórmulas cuya condición se cumple.
 */
function resolveSpecial(effect: SpecialEffect, ctx: ConditionContext): SpecialEffect {
  if (effect.trigger === 'defensive' && effect.againstRange?.range === ctx.foe.range) {
    return { ...effect, reducePercent: effect.againstRange.reducePercent };
  }
  if (effect.trigger !== 'offensive' || effect.damage === undefined) return effect;
  const one = (f: SpecialDamageFormula): SpecialDamageFormula => {
    const step = f.step ? { step: { ...f.step, amount: evaluateAmount(f.step.amount, ctx) } } : {};
    if (f.from === 'unit-stat') return { ...f, ...step, percent: Math.max(0, evaluatePercent(f.percent, ctx)) };
    if (f.from === 'flat') return { ...f, ...step, amount: Math.max(0, evaluateAmount(f.amount, ctx)) };
    return { ...f, ...step };
  };
  const applies = (f: SpecialDamageFormula) => !f.if || evaluateCondition(f.if, ctx);
  if (Array.isArray(effect.damage)) return { ...effect, damage: effect.damage.filter(applies).map(one) };
  const single = effect.damage as SpecialDamageFormula;
  const damage = applies(single) ? one(single) : [];
  return { ...effect, damage };
}

const STAT_EFFECTS: readonly CombatEffect['type'][] = ['stat-boost', 'foe-stat-penalty', 'unit-stat-penalty'];

/** Efectos que deciden los bonus/penalizaciones de stats: van en la fase 0. */
const BONUS_STATE_EFFECTS: readonly CombatEffect['type'][] = [
  'neutralize-bonuses',
  'neutralize-penalties',
  'reverse-bonuses',
  'neutralize-status',
  // El stat fantasma también va primero: lo ven todas las comparaciones; y lo
  // que cambia el triángulo de armas, porque lo mira la condición weapon-triangle.
  'phantom-stat',
  'triangle-color',
  'triangle-stage',
  'triangle-advantage',
];

function isBonusStateBlock(block: CombatBlock): boolean {
  return block.when === 'during-combat' && block.then.some((e) => BONUS_STATE_EFFECTS.includes(e.type));
}

function grantsTwoHits(block: CombatBlock): boolean {
  return block.when === 'during-combat' && block.then.some((e) => e.type === 'attacks-twice');
}

/** Bloques que miran quién puede atacar o hacer doble: van después de los demás (LATE_PHASES). */
const LATE_PHASES = ['can-attack', 'makes-follow-up'] as const;

function latePhase(block: CombatBlock): (typeof LATE_PHASES)[number] | null {
  if (block.when !== 'during-combat') return null;
  if (mentions(block.if, ['makes-follow-up'])) return 'makes-follow-up';
  return mentions(block.if, ['can-attack']) ? 'can-attack' : null;
}

/** Lo que un bloque sin condición hace eficaces a los golpes de quien lo lleva. */
const plainEffectiveness = (effects: readonly SkillEffectBlock[]) =>
  effects.flatMap((b) => (b.when === 'during-combat' && !b.if && !b.aura ? b.then.flatMap((e) => (e.type === 'effective-against' ? e.targets : [])) : []));

const INITIATES: ReadonlySet<SkillCondition['type']> = new Set(['unit-initiates', 'foe-initiates']);

/** Exige haber atacado y nada que pida sobrevivir: actúa aunque la unidad caiga (wiki, "If unit attacked" e "If unit initiates combat"). */
const afterDefeat = (cond: SkillCondition | undefined): boolean =>
  requires(cond, (c) => c.type === 'attacked' && c.who !== 'foe') && !requires(cond, (c) => INITIATES.has(c.type) || (c.type === 'not' && mentions(c, [...INITIATES])));

/**
 * Lo que tiene que cumplir quien cayó: iniciar el combate ya no le vale, pero sí la otra mitad de "si inicia el combate
 * o tiene un aliado cerca". TODO(verificar): verlo en el juego.
 */
const onceFallen = (cond: SkillCondition): SkillCondition =>
  cond.type === 'any' ? { ...cond, of: cond.of.filter((c) => !INITIATES.has(c.type)).map(onceFallen) } : cond.type === 'all' ? { ...cond, of: cond.of.map(onceFallen) } : cond;

const requires = (cond: SkillCondition | undefined, is: (c: SkillCondition) => boolean): boolean =>
  cond !== undefined && (is(cond) || (cond.type === 'all' && cond.of.some((c) => requires(c, is))));

function hasStatEffect(block: CombatBlock): boolean {
  return block.when === 'during-combat' && !isBonusStateBlock(block) && latePhase(block) === null && block.then.some((e) => STAT_EFFECTS.includes(e.type));
}

/**
 * Panic fuera del combate: algún estado lo da sin condición y ningún estado
 * lo neutraliza sin condición (Null Panic). Con Panic, los stats de antes del
 * combate (los del mapa) son visibles − bonus − penalización (wiki, "Panic").
 */
export function panicOutsideCombat(statuses: readonly StatusData[] | undefined): boolean {
  const unconditional = (type: CombatEffect['type']) =>
    (statuses ?? []).some((s) =>
      s.effects.some((b) => b.when === 'during-combat' && b.if === undefined && b.then.some((e) => e.type === type)),
    );
  return unconditional('reverse-bonuses') && !unconditional('neutralize-status');
}

function markCharge(flags: ChargeFlags, amount: 1 | -1): void {
  if (amount > 0) flags.bonus = true;
  else flags.penalty = true;
}

/** Cómo se evalúan los bloques: para el combate o para el Special de área de antes. */
type Mode = 'combat' | 'area';

/** Calculadoras de valores con el contexto de quien lleva la skill. */
interface Evaluators {
  /** Valor entero (stats, %). */
  readonly value: (amount: Amount) => number;
  /** Valor en centésimas (daño extra y reducciones fijas). */
  readonly hundredths: (amount: Amount) => Hundredths;
  /** De quién es el bloque que se está evaluando. */
  readonly from: EffectOrigin;
}

function boostScope(on: BoostScope | undefined): HitScope {
  if (on === 'special') return 'attacker-special';
  // 'after-defensive-special' y 'potent' se llaman igual vistos desde el golpe.
  if (on === 'special-ready') return 'attacker-special-ready';
  if (on === 'after-special') return 'attacker-after-special';
  return on ?? 'all';
}

function reductionScope(on: ReductionScope | undefined): HitScope {
  switch (on) {
    case 'foe-special':
      return 'attacker-special';
    case 'unit-special':
      return 'defender-special';
    case 'unit-special-ready':
      return 'defender-special-ready';
    case 'after-special':
      return 'defender-after-special';
    case 'foe-second-hit':
      return 'second-hit';
    default:
      return on ?? 'all';
  }
}

/** La parte variable de una cantidad, con su valor calculado (× scale: 100 = en centésimas). */
function resolveStep(step: LiveStep | undefined, ev: Evaluators, scale = 1): { step?: ResolvedStep } {
  if (!step) return {};
  const amount = scale === 100 ? ev.hundredths(step.amount) : ev.value(step.amount);
  return {
    step: {
      by: step.by,
      amount,
      ...(step.max !== undefined ? { max: step.max } : {}),
      ...(step.untilSpecial ? { untilSpecial: true } : {}),
    },
  };
}

/** Si un efecto actúa en el Special de área (modo 'area'). */
function actsOnArea(effect: CombatEffect): boolean {
  switch (effect.type) {
    case 'damage-boost':
      return effect.aoe === true || effect.aoe === 'only';
    case 'lower-defense':
    case 'use-defense':
      return effect.aoe === true;
    case 'damage-reduction':
    case 'flat-damage-reduction':
      return effect.applies === 'aoe' || effect.applies === 'both';
    case 'phantom-stat':
      return true;
    case 'disable-lower-defense':
      return effect.aoe === true;
    case 'special-count':
      return effect.before === 'area-special';
    case 'prevent-special':
      return effect.aoe === true;
    default:
      return false;
  }
}

/**
 * Efectos de daño extra y reducciones. Sus valores se calculan al final de la
 * evaluación (defer), con los stats ya finales: la wiki dice que el daño
 * extra se calcula después de los efectos "durante el combate" (Dominance).
 */
function applyDamageEffect(
  effect: CombatEffect,
  holder: Accumulator,
  foe: Accumulator,
  ev: Evaluators,
  mode: Mode,
  fromSpecial: SpecialOrigin,
): void {
  const defer = (fn: () => void) => holder.deferred.push(fn);
  const { from } = ev;
  switch (effect.type) {
    case 'damage-boost': {
      const striker = (effect.target ?? 'unit') === 'unit' ? holder : foe;
      defer(() => {
        const amount = Math.max(0, ev.hundredths(effect.amount));
        if (amount === 0 && !effect.step) return;
        const { hpAtMost, hpAtLeast } = effect;
        if (mode === 'area') {
          const hp100 = ev.value({ terms: [{ hp: 'start', who: 'unit' }] }) * 100;
          if (hpAtMost !== undefined && hp100 > hpAtMost * striker.maxHp) return;
          if (hpAtLeast !== undefined && hp100 < hpAtLeast * striker.maxHp) return;
          striker.area.boosts.push(amount);
          striker.area.sources.boosts.push(from);
        } else {
          const boost = {
            on: boostScope(effect.on),
            amount,
            ...(hpAtMost !== undefined ? { hpAtMost } : {}),
            ...(hpAtLeast !== undefined ? { hpAtLeast } : {}),
            ...(effect.on === 'after-defensive-special' && fromSpecial === 'special' ? { ofSpecial: true as const } : {}),
            ...resolveStep(effect.step, ev, 100),
          };
          add(striker, 'boosts', boost, from);
        }
      });
      break;
    }
    case 'damage-reduction':
      defer(() => {
        const percent = Math.min(100, Math.max(0, ev.value(effect.percent)));
        if (percent === 0 && !effect.step) return;
        const origin = effect.nonSpecial ? null : fromSpecial;
        if (mode === 'area') {
          holder.area.percentReductions.push(percent);
          holder.area.sources.percentReductions.push(from);
        } else {
          const reduction = {
            on: reductionScope(effect.on),
            percent,
            ...(effect.once || effect.times !== undefined ? { times: effect.times ?? 1 } : {}),
            ...resolveStep(effect.step, ev),
            ...(origin ? { fromSpecial: true } : {}),
            ...(origin === 'emblem' ? { fromEmblem: true } : {}),
          };
          add(holder, 'percentReductions', reduction, from);
        }
      });
      break;
    case 'flat-damage-reduction':
      defer(() => {
        const amount = Math.max(0, ev.hundredths(effect.amount));
        if (amount === 0) return;
        if (mode === 'area') {
          holder.area.flatReductions.push(amount);
          holder.area.sources.flatReductions.push(from);
        } else add(holder, 'flatReductions', { on: reductionScope(effect.on), amount }, from);
      });
      break;
    case 'damage-cap':
      // Con of 'foe', lo que hace ella: un tope de los golpes que recibe el rival.
      add(effect.of === 'foe' ? foe : holder, 'caps', {
        on: reductionScope(effect.on),
        max: effect.max ?? 1,
        ...(effect.once ? { times: 1 } : {}),
      }, from);
      break;
    case 'reduce-damage-reduction':
      defer(() => {
        const percent = Math.min(100, ev.value(effect.percent));
        if (percent <= 0) return;
        if (effect.on === 'special-ready') add(holder, 'readyReducers', percent, from);
        else if (effect.on === 'special') add(holder, 'specialReducers', percent, from);
        else add(effect.of === 'unit' ? holder : foe, 'reductionReducers', percent, from);
      });
      break;
    case 'neutralize-damage-reduction':
      if (effect.on) add(holder, 'neutralizeReductionsOn', effect.on === 'special' ? 'attacker-special' : effect.on, from);
      else {
        const target = effect.of === 'unit' ? holder : foe;
        target.reductionsNeutralized = true;
        note(target, from, { type: 'reductions-neutralized' });
      }
      break;
    case 'damage-from-reduction':
      defer(() =>
        add(holder, 'damageFromReduction', {
          from: effect.from,
          ...(effect.percent !== undefined ? { percent: effect.percent } : {}),
          ...(effect.min !== undefined ? { min: Math.max(0, ev.value(effect.min)) } : {}),
        }, from),
      );
      break;
    case 'scale-damage':
      add(holder, 'damageScales', effect.percent, from);
      break;
    case 'damage-floor':
      holder.damageFloor = Math.max(holder.damageFloor, effect.min);
      note(holder, from, { type: 'damage-floor' });
      break;
    case 'raise-damage-to-foe-hp':
      add(holder, 'raiseToFoeHp', effect.on === 'special' ? 'attacker-special' : effect.on, from);
      break;
    case 'missing-hp-damage':
      add(holder, 'missingHpBoosts', {
        percent: effect.percent,
        ...(effect.max !== undefined ? { max: effect.max } : {}),
        on: effect.on === 'special' ? 'attacker-special' : 'all',
      }, from);
      break;
    case 'dealt-damage-reduction':
      add(holder, 'dealtReductions', {
        min: effect.min ?? 0,
        max: effect.max,
        on: effect.on === 'foe-special' ? 'attacker-special' : 'all',
      }, from);
      break;
    case 'prevent-special': {
      const target = effect.target === 'unit' ? holder : foe;
      if (mode === 'area') target.area.prevented = true;
      else {
        if (effect.on) holder.preventsFoeSpecialOn.push(effect.on);
        else target.specialPrevented = true;
        note(effect.on ? foe : target, from, { type: 'special-prevented' });
      }
      break;
    }
    case 'phantom-stat':
      for (const [k, n] of Object.entries(effect.stats) as [CombatStatKey, number][]) {
        holder.phantom[k] = (holder.phantom[k] ?? 0) + n;
      }
      break;
    case 'lower-defense':
      if (mode === 'area') holder.area.lowerDefense = true;
      else {
        if (effect.on === 'special') holder.lowerDefenseOnSpecial = true;
        else holder.lowerDefense = true;
        note(holder, from, { type: 'lower-defense' });
      }
      break;
    case 'use-defense':
      if (mode === 'area') holder.area.useDefense = effect.stat;
      else {
        holder.useDefense = effect.stat;
        note(holder, from, { type: 'use-defense' });
      }
      break;
    case 'special-attack-stat':
      holder.specialAttackStat = { stat: effect.stat, percent: effect.percent };
      note(holder, from, { type: 'special-attack-stat' });
      break;
    case 'disable-lower-defense':
      if (mode === 'area') foe.area.lowerDefenseDisabled = true;
      else {
        foe.lowerDefenseDisabled = true;
        note(foe, from, { type: 'lower-defense-disabled' });
      }
      break;
    case 'special-count':
      // Solo llega aquí en modo 'area': antes de activar el Special de área.
      defer(() => ((effect.target === 'unit' ? holder : foe).area.countChange += ev.value(effect.change)));
      break;
    default:
      break;
  }
}

const DAMAGE_EFFECTS: readonly CombatEffect['type'][] = [
  'damage-boost',
  'damage-reduction',
  'flat-damage-reduction',
  'damage-cap',
  'reduce-damage-reduction',
  'neutralize-damage-reduction',
  'damage-from-reduction',
  'phantom-stat',
  'lower-defense',
  'disable-lower-defense',
  'use-defense',
  'special-attack-stat',
  'scale-damage',
  'damage-floor',
  'raise-damage-to-foe-hp',
  'missing-hp-damage',
  'dealt-damage-reduction',
  'prevent-special',
];

/** Golpe (de quien golpea) antes del que cambia el contador. */
const COUNT_MOMENT = {
  'unit-first-attack': 'first-attack',
  'foe-first-attack': 'first-attack',
  'unit-first-follow-up': 'first-follow-up',
  'foe-first-follow-up': 'first-follow-up',
  'foe-second-hit': 'second-hit',
  'unit-every-hit': 'every-hit',
  'unit-every-follow-up': 'every-follow-up',
  'after-first-special': 'after-first-special',
} as const;

/**
 * Aplica un efecto de combate. `value` calcula los valores con el contexto de
 * quien lleva la skill. Los bonus y penalizaciones calculados que dan menos de
 * 0 cuentan como 0 (un bonus nunca baja un stat).
 */
function applyCombatEffect(
  effect: CombatEffect,
  holder: Accumulator,
  foe: Accumulator,
  ev: Evaluators,
  mode: Mode,
  fromSpecial: SpecialOrigin = null,
): void {
  if (mode === 'area') {
    if (actsOnArea(effect)) applyDamageEffect(effect, holder, foe, ev, mode, fromSpecial);
    return;
  }
  if (DAMAGE_EFFECTS.includes(effect.type)) {
    // Las reducciones solo de área no actúan en los golpes del combate.
    if ((effect.type === 'damage-reduction' || effect.type === 'flat-damage-reduction') && effect.applies === 'aoe') return;
    if (effect.type === 'damage-boost' && effect.aoe === 'only') return;
    applyDamageEffect(effect, holder, foe, ev, mode, fromSpecial);
    return;
  }
  const defer = (fn: () => void) => holder.deferred.push(fn);
  const { value, from } = ev;
  const each = (stats: Readonly<Partial<Record<CombatStatKey, Amount>>>, apply: (k: CombatStatKey, n: number) => void) => {
    // Se calculan todos antes de aplicar ninguno: el valor de un stat no ve
    // el cambio de otro del mismo efecto.
    const values = COMBAT_STAT_KEYS.map((k) => [k, stats[k] === undefined ? 0 : Math.max(0, value(stats[k]))] as const);
    for (const [k, n] of values) apply(k, n);
  };
  switch (effect.type) {
    case 'stat-boost':
      each(effect.stats, (k, n) => changeStat(holder, k, n, from));
      break;
    case 'foe-stat-penalty':
      each(effect.stats, (k, n) => changeStat(foe, k, -n, from));
      break;
    case 'unit-stat-penalty':
      each(effect.stats, (k, n) => changeStat(holder, k, -n, from));
      break;
    case 'neutralize-bonuses': {
      const target = effect.of === 'unit' ? holder : foe;
      for (const k of effect.stats ?? COMBAT_STAT_KEYS) target.bonusesNeutralized.add(k);
      note(target, from, { type: 'bonuses-neutralized', stats: effect.stats ?? COMBAT_STAT_KEYS });
      break;
    }
    case 'neutralize-penalties':
      for (const k of effect.stats ?? COMBAT_STAT_KEYS) holder.penaltiesNeutralized.add(k);
      note(holder, from, { type: 'penalties-neutralized', stats: effect.stats ?? COMBAT_STAT_KEYS });
      break;
    case 'reverse-bonuses':
      holder.reverseBonuses = true;
      note(holder, from, { type: 'panic' });
      break;
    case 'neutralize-status':
      holder.panicNeutralized = true;
      note(holder, from, { type: 'panic-neutralized' });
      break;
    case 'neutralize': {
      const target = effect.of === 'unit' ? holder : foe;
      if (effect.what === 'guarantee-follow-up') target.guaranteeNeutralized = true;
      else target.preventNeutralized = true;
      note(target, from, { type: effect.what === 'guarantee-follow-up' ? 'guarantee-neutralized' : 'prevent-neutralized' });
      break;
    }
    case 'guarantee-follow-up':
      holder.guaranteed += 1;
      note(holder, from, { type: 'guaranteed' });
      break;
    case 'prevent-follow-up': {
      const target = effect.target === 'unit' ? holder : foe;
      target.prevented += 1;
      note(target, from, { type: 'prevented' });
      break;
    }
    case 'vantage':
      if (effect.target === 'foe') foe.vantage.add('foe');
      else holder.vantage.add('unit');
      note(effect.target === 'foe' ? foe : holder, from, { type: 'vantage' });
      break;
    case 'disable-priority-changes':
      if (effect.of) (effect.of === 'unit' ? holder : foe).priorityDisabled = true;
      else holder.disablePriority = true;
      note(effect.of === 'foe' ? foe : holder, from, { type: effect.of ? 'own-priority-disabled' : 'priority-disabled' });
      break;
    case 'follow-up-spd-difference': {
      const target = effect.target === 'unit' ? holder : foe;
      holder.deferredSpd.push(() => {
        const amount = value(effect.amount);
        target.spdDifference += amount;
        if (amount !== 0) note(target, from, { type: 'spd-difference', amount });
      });
      break;
    }
    case 'potent-follow':
      defer(() => {
        const percent = value(effect.percent);
        const alone = effect.percentNoFollowUp === undefined ? undefined : value(effect.percentNoFollowUp);
        if (percent <= 0 && (alone ?? 0) <= 0) return;
        holder.potent.push({
          percent,
          ...(alone !== undefined ? { percentNoFollowUp: alone } : {}),
          ...(effect.spdMargin !== undefined ? { spdMargin: effect.spdMargin } : {}),
        });
        note(holder, from, { type: 'potent', percent, ...(alone !== undefined ? { percentNoFollowUp: alone } : {}) });
      });
      break;
    case 'neutralize-special-charge': {
      const target = effect.of === 'unit' ? holder : foe;
      if (effect.what === 'bonus') target.chargeNeutralized.bonus = true;
      else target.chargeNeutralized.penalty = true;
      note(target, from, { type: 'charge-neutralized', what: effect.what === 'bonus' ? 'bonus' : 'penalty' });
      break;
    }
    case 'special-count': {
      // Se guarda en quien cambia su contador, visto desde esa unidad.
      const target = effect.target === 'unit' ? holder : foe;
      if (effect.before === 'area-special') break;
      const strikerIsHolder = !effect.before.startsWith('foe-');
      const strikerIsTarget = strikerIsHolder === (target === holder);
      const which = COUNT_MOMENT[effect.before];
      defer(() => {
        const change = value(effect.change);
        if (change === 0 && !effect.step) return;
        add(target, 'countChanges', { striker: strikerIsTarget ? 'self' : 'foe', which, change, ...resolveStep(effect.step, ev) }, from);
      });
      break;
    }
    case 'heal-on-hit':
      defer(() => {
        const fixed =
          (effect.amount !== undefined ? Math.max(0, value(effect.amount)) : 0) +
          (effect.percentOfMaxHp !== undefined ? Math.floor((holder.maxHp * effect.percentOfMaxHp) / 100) : 0);
        add(holder, 'healOnHit', {
          on: effect.on ?? 'all',
          fixed,
          percentOfDamage: effect.percentOfDamage ?? 0,
          ...(effect.hpBelow !== undefined ? { hpBelow: effect.hpBelow } : {}),
        }, from);
      });
      break;
    case 'prevent-healing': {
      const target = effect.target === 'unit' ? holder : foe;
      if (effect.when !== 'after') target.healingPrevented.combat = true;
      if (effect.when !== 'combat') target.healingPrevented.after = true;
      note(target, from, { type: 'healing-prevented' });
      break;
    }
    case 'reduce-healing-prevention':
      holder.healingReduction = Math.max(holder.healingReduction, effect.percent);
      note(holder, from, { type: 'healing-reduction', percent: effect.percent });
      break;
    case 'combat-begins-damage': {
      const target = effect.target === 'unit' ? holder : foe;
      const attacks = effect.target === 'unit' ? 'self' : 'foe';
      defer(() => {
        // Cada efecto se redondea por separado, como los de daño extra (combate.md §3).
        const amount = Math.floor(Math.max(0, ev.hundredths(effect.amount)) / 100);
        if (effect.alone) target.combatBeginsDamageAlone.push({ ...(effect.onlyIfAttacks ? { attacks } : {}), amount });
        else if (effect.onlyIfAttacks) target.combatBeginsDamageIfAttacks.push({ attacks, amount });
        else target.combatBeginsDamage += amount;
        if (amount > 0) note(target, from, { type: 'begins-damage', amount, ...(effect.onlyIfAttacks ? { attacks } : {}), ...(effect.alone ? { alone: true } : {}) });
      });
      break;
    }
    case 'combat-begins-heal':
      defer(() => {
        const heal =
          (effect.amount !== undefined ? Math.max(0, value(effect.amount)) : 0) +
          (effect.percentOfMaxHp !== undefined ? Math.floor((holder.maxHp * effect.percentOfMaxHp) / 100) : 0);
        if (effect.capPercentOfMaxHp !== undefined) {
          holder.combatBeginsHealCapped.push({ heal, cap: Math.floor((holder.maxHp * effect.capPercentOfMaxHp) / 100) });
        } else holder.combatBeginsHeal = Math.max(holder.combatBeginsHeal, heal);
        if (heal > 0) note(holder, from, { type: 'begins-heal', amount: heal });
      });
      break;
    case 'survive-lethal':
      if (effect.ifSpecialReady) holder.surviveIfReady = holder.surviveIfReady === 'either' ? 'either' : effect.ifSpecialReady;
      else if (fromSpecial) holder.surviveSpecial = true;
      else holder.survive = true;
      if (effect.nullifyDamage) holder.surviveNullifiesDamage = true;
      note(holder, from, { type: 'survive' });
      break;
    case 'neutralize-counter-prevention':
      (effect.of === 'foe' ? foe : holder).counterPreventionNeutralized = true;
      note(effect.of === 'foe' ? foe : holder, from, { type: 'counter-prevention-neutralized' });
      break;
    case 'disable-terrain':
      holder.terrainDisabled = true;
      note(holder, from, { type: 'terrain-disabled' });
      break;
    case 'vulnerable':
      if (effect.as) holder.vulnerableAs.push(effect.as);
      else holder.vulnerable = true;
      note(holder, from, { type: 'vulnerable' });
      break;
    case 'nullify-damage-after-miracle':
      holder.miracleNullifiesDamage = true;
      note(holder, from, { type: 'nullify-damage' });
      break;
    case 'triangle-color':
      holder.triangleColor = effect.color;
      note(holder, from, { type: 'triangle' });
      break;
    case 'triangle-stage':
      holder.triangleStages += 1;
      note(holder, from, { type: 'triangle' });
      break;
    case 'disable-ally-skills':
    case 'disable-statuses':
    case 'disable-support':
      // Ya se miraron antes de las demás fases (evaluateSides; el apoyo, en battle.ts).
      break;
    case 'repeat-special-reductions':
      holder.specialReductionTimes = Math.max(holder.specialReductionTimes, effect.unlimited ? Infinity : 2);
      break;
    case 'effective-against':
      holder.effectiveAgainst.push(...effect.targets);
      note(holder, from, { type: 'effective-against', targets: effect.targets });
      break;
    case 'neutralize-effectiveness':
      holder.effectivenessNeutralized.push(...effect.targets);
      note(holder, from, { type: 'effectiveness-neutralized', targets: effect.targets });
      break;
    case 'scale-foe-damage':
      add(holder, 'foeDamageScales', effect.percent, from);
      break;
    case 'raise-potent-follow':
      if (effect.ifSpecialReady) holder.potentRaiseIfReady = Math.max(holder.potentRaiseIfReady, effect.percent);
      else holder.potentRaise = Math.max(holder.potentRaise, effect.percent);
      note(holder, from, { type: 'potent-raise', percent: effect.percent, ...(effect.ifSpecialReady ? { ifReady: true } : {}) });
      break;
    case 'lost-hp-damage':
      add(holder, 'lostHpBoosts', { perHp: effect.perHp, min: effect.min, max: effect.max }, from);
      break;
    case 'lost-hp-cut-reduction':
      add(holder, 'lostHpReducers', { perHp: effect.perHp, min: effect.min, max: effect.max }, from);
      break;
    case 'defensive-special-twice':
      holder.defensiveSpecialTwice = true;
      note(holder, from, { type: 'defensive-special-twice' });
      break;
    case 'weaken-special':
      holder.specialWeakened += effect.amount;
      note(holder, from, { type: 'weaken-special' });
      break;
    case 'triangle-advantage':
      holder.triangleAdvantage = true;
      note(holder, from, { type: 'triangle' });
      break;
    case 'neutralize-affinity':
      holder.affinityNeutralized = true;
      note(holder, from, { type: 'triangle' });
      break;
    case 'neutralize-survive':
      (effect.of === 'unit' ? holder : foe).surviveNeutralized = true;
      note(effect.of === 'unit' ? holder : foe, from, { type: 'survive-neutralized' });
      break;
    case 'nullify-out-of-combat-damage':
      holder.nullifyOutOfCombatDamage = true;
      note(holder, from, { type: 'no-damage-after-combat' });
      break;
    case 'desperation':
      if (effect.target === 'foe') foe.desperation.add('foe');
      else holder.desperation.add('unit');
      note(effect.target === 'foe' ? foe : holder, from, { type: 'desperation' });
      break;
    case 'neutralize-desperation':
      foe.desperationNeutralized = true;
      note(foe, from, { type: 'desperation-neutralized' });
      break;
    case 'counter-any-range':
      holder.counterAnyRange = true;
      note(holder, from, { type: 'counter-any-range' });
      break;
    case 'prevent-counter':
      (effect.target === 'unit' ? holder : foe).counterPrevented = true;
      note(effect.target === 'unit' ? holder : foe, from, { type: 'counter-prevented' });
      break;
    case 'attacks-twice':
      holder.attacksTwice = true;
      note(holder, from, { type: 'attacks-twice' });
      break;
    case 'special-charge': {
      // Golpes de quien lleva la skill = golpes que da el holder y que recibe el rival.
      const target = effect.target === 'unit' ? holder : foe;
      const targetIsHolder = effect.target === 'unit';
      if (effect.on === 'unit-attacks' || effect.on === 'all-attacks') {
        markCharge(targetIsHolder ? target.onAttack : target.whenAttacked, effect.amount);
        note(target, from, { type: 'charge', on: targetIsHolder ? 'own' : 'foe', amount: effect.amount });
      }
      if (effect.on === 'foe-attacks' || effect.on === 'all-attacks') {
        markCharge(targetIsHolder ? target.whenAttacked : target.onAttack, effect.amount);
        note(target, from, { type: 'charge', on: targetIsHolder ? 'foe' : 'own', amount: effect.amount });
      }
      break;
    }
    case 'triangle-adept':
      holder.triangleAffinity = Math.max(holder.triangleAffinity, effect.percent);
      note(holder, from, { type: 'triangle' });
      break;
    case 'cancel-affinity':
      holder.cancelAffinity = Math.max(holder.cancelAffinity, effect.level) as 1 | 2 | 3;
      if (!effect.foeOnly) holder.keepsAffinity = false;
      note(holder, from, { type: 'triangle' });
      break;
    case 'staff-full-damage':
      holder.staffFullDamage = true;
      note(holder, from, { type: 'staff-full-damage' });
      break;
    case 'neutralize-staff-full-damage':
      foe.staffFullDamageNeutralized = true;
      break;
  }
}

/**
 * Después de la fase 0: decide Panic y aplica la neutralización de bonus y
 * penalizaciones de stats (estados.md §5).
 * - Panic activo = algún efecto lo da y nada lo neutraliza. Si no coincide
 *   con lo que ya traían los stats (panicApplied), se corrige ±2 × bonus.
 * - Bonus neutralizados (si no hay Panic): penalización de combate igual al bonus.
 * - Con Panic, los bonus invertidos cuentan en la penalización del stat (se
 *   suman a la que ya tenga): los miran así Sabotage y parecidos.
 * - Penalizaciones neutralizadas: bonus de combate igual a la penalización,
 *   incluidos los bonus invertidos por Panic (visto en el juego: Light and Dark II).
 */
function settleBonusState(acc: Accumulator, side: SkillSide): void {
  const bonuses = side.bonuses ?? {};
  const penalties = side.penalties ?? {};
  acc.panic = acc.reverseBonuses && !acc.panicNeutralized;
  const applied = side.panicApplied ?? false;
  const by = (type: CombatFact['type'], k?: CombatStatKey) =>
    acc.facts.find((f) => f.type === type && (k === undefined || ('stats' in f && f.stats.includes(k))))?.from;
  const settle = (stat: CombatStatKey, amount: number, why: NonNullable<StatChange['why']>, from: EffectOrigin | undefined) => {
    acc.stats[stat] += amount;
    if (amount !== 0) acc.statChanges.push({ stat, amount, why, ...(from ? { from } : {}) });
  };
  if (acc.panic !== applied) {
    for (const k of COMBAT_STAT_KEYS) {
      settle(k, (applied ? 2 : -2) * (bonuses[k] ?? 0), applied ? 'panic-neutralized' : 'panic', by(applied ? 'panic-neutralized' : 'panic'));
    }
  }
  if (acc.panic) acc.bonusesNeutralized.clear();
  const effBonuses: Partial<Record<CombatStatKey, number>> = {};
  const effPenalties: Partial<Record<CombatStatKey, number>> = {};
  for (const k of COMBAT_STAT_KEYS) {
    if (acc.bonusesNeutralized.has(k)) settle(k, -(bonuses[k] ?? 0), 'bonus-neutralized', by('bonuses-neutralized', k));
    else if (!acc.panic && bonuses[k] !== undefined) effBonuses[k] = bonuses[k];
    const penalty = (penalties[k] ?? 0) + (acc.panic ? (bonuses[k] ?? 0) : 0);
    if (acc.penaltiesNeutralized.has(k)) settle(k, penalty, 'penalty-neutralized', by('penalties-neutralized', k));
    else if (penalty > 0) effPenalties[k] = penalty;
  }
  acc.effectiveBonuses = effBonuses;
  acc.effectivePenalties = effPenalties;
}

/**
 * Los bonus y las penalizaciones que ve un Special de área: aún no se neutraliza nada, pero con Panic los bonus
 * cuentan como penalizaciones (wiki, plantillas EffectfromBonuses y EffectfromPenalties).
 */
function seeOutsideBonuses(acc: Accumulator, { bonuses = {}, penalties = {}, panicApplied }: SkillSide): void {
  acc.effectiveBonuses = panicApplied ? {} : bonuses;
  acc.effectivePenalties = panicApplied ? Object.fromEntries(COMBAT_STAT_KEYS.map((k) => [k, (penalties[k] ?? 0) + (bonuses[k] ?? 0)])) : penalties;
}

/** Los stats nunca bajan de 0 por penalizaciones (wiki, "Penalties" y "Temporary debuffs"). */
function clampStats(stats: Record<CombatStatKey, number>): CombatStats {
  return { atk: Math.max(0, stats.atk), spd: Math.max(0, stats.spd), def: Math.max(0, stats.def), res: Math.max(0, stats.res) };
}

function finish(acc: Accumulator, foe: Accumulator): ResolvedSkills {
  // Cada efecto de orden de ataque se anula si se anulan las skills de quien lo da.
  const priority = (from: ReadonlySet<Who>) => (from.has('unit') && !acc.priorityDisabled) || (from.has('foe') && !foe.priorityDisabled);
  return {
    stats: clampStats(acc.stats),
    unclampedStats: { ...acc.stats },
    guaranteedFollowUps: acc.guaranteeNeutralized ? 0 : acc.guaranteed,
    preventedFollowUps: acc.preventNeutralized ? 0 : acc.prevented,
    vantage: priority(acc.vantage),
    desperation: priority(acc.desperation) && !acc.desperationNeutralized,
    counterAnyRange: acc.counterAnyRange,
    counterPrevented: acc.counterPrevented && !acc.counterPreventionNeutralized,
    attacksTwice: acc.attacksTwice,
    // Tempo: lo neutralizado no cuenta; lo que queda se compensa como siempre.
    specialChargeOnAttack: netSpecialCharge(
      acc.onAttack.bonus && !acc.chargeNeutralized.bonus,
      acc.onAttack.penalty && !acc.chargeNeutralized.penalty,
    ),
    specialChargeWhenAttacked: netSpecialCharge(
      acc.whenAttacked.bonus && !acc.chargeNeutralized.bonus,
      acc.whenAttacked.penalty && !acc.chargeNeutralized.penalty,
    ),
    damage: {
      boosts: acc.boosts,
      // Lo normal es que valga para las de "una vez"; sin límite, para todas (también "dos veces").
      percentReductions: acc.percentReductions.map((r) =>
        r.fromSpecial && !r.fromEmblem && r.times !== undefined && (r.times === 1 || acc.specialReductionTimes === Infinity)
          ? { ...r, times: Math.max(r.times, acc.specialReductionTimes) }
          : r,
      ),
      flatReductions: acc.flatReductions,
      caps: acc.caps,
      reductionReducers: acc.reductionReducers,
      reductionsNeutralized: acc.reductionsNeutralized,
      neutralizeFoeReductionsOn: acc.neutralizeReductionsOn,
      readyReducers: acc.readyReducers,
      specialReducers: acc.specialReducers,
      useDefense: acc.useDefense,
      lowerDefense: acc.lowerDefense && !acc.lowerDefenseDisabled,
      lowerDefenseOnSpecial: acc.lowerDefenseOnSpecial && !acc.lowerDefenseDisabled,
      specialAttackStat: acc.specialAttackStat,
      damageFromReduction: acc.damageFromReduction,
      foeDamageScales: acc.foeDamageScales,
      lostHpBoosts: acc.lostHpBoosts,
      lostHpReducers: acc.lostHpReducers,
      specialWeakened: acc.specialWeakened,
      damageScales: acc.damageScales,
      damageFloor: acc.damageFloor,
      raiseToFoeHp: acc.raiseToFoeHp,
      missingHpBoosts: acc.missingHpBoosts,
      dealtReductions: acc.dealtReductions,
    },
    potentRaiseIfReady: acc.potentRaiseIfReady,
    specialPrevented: acc.specialPrevented,
    preventsFoeSpecialOn: acc.preventsFoeSpecialOn,
    triangleAdvantage: acc.triangleAdvantage,
    triangleColor: acc.triangleColor,
    triangleStages: acc.triangleStages,
    vulnerable: acc.vulnerable,
    vulnerableAs: acc.vulnerableAs,
    terrainDisabled: acc.terrainDisabled,
    miracleNullifiesDamage: acc.miracleNullifiesDamage,
    affinityNeutralized: acc.affinityNeutralized,
    potentRaise: acc.potentRaise,
    combatBeginsDamageIfAttacks: acc.combatBeginsDamageIfAttacks,
    combatBeginsDamageAlone: acc.combatBeginsDamageAlone,
    surviveNullifiesDamage: acc.surviveNullifiesDamage,
    defensiveSpecialTwice: acc.defensiveSpecialTwice,
    special: acc.special,
    effectiveAgainst: acc.effectiveAgainst,
    effectivenessNeutralized: acc.effectivenessNeutralized,
    activeAuras: acc.activeAuras,
    allySkillsDisabled: acc.allySkillsDisabled,
    afterCombatPending: acc.afterCombatPending,
    surviveUses: acc.surviveUses,
    triggerUses: acc.triggerUses,
    attackedUses: acc.attackedUses,
    uses: acc.uses,
    followUpSpdDifference: acc.spdDifference,
    potent: acc.potent,
    disablePriority: acc.disablePriority,
    specialCountChanges: acc.countChanges,
    healOnHit: acc.healOnHit,
    healingPrevented: { ...acc.healingPrevented },
    healingReduction: acc.healingReduction,
    combatBeginsDamage: acc.combatBeginsDamage,
    combatBeginsHeal: acc.combatBeginsHeal,
    combatBeginsHealCapped: acc.combatBeginsHealCapped,
    surviveIfReady: acc.surviveNeutralized ? null : acc.surviveIfReady,
    // Neutralizar solo afecta a los efectos que no son de Special.
    survive: (acc.survive && !acc.surviveNeutralized) || acc.surviveSpecial,
    nullifyOutOfCombatDamage: acc.nullifyOutOfCombatDamage,
    phantom: { ...acc.phantom },
    triangleAffinity: acc.triangleAffinity,
    cancelAffinity: acc.cancelAffinity,
    keepsAffinity: acc.keepsAffinity,
    staffFullDamage: acc.staffFullDamage && !acc.staffFullDamageNeutralized,
    afterCombat: acc.afterCombat,
    activeSkills: acc.activeSkills,
    activeStatuses: acc.activeStatuses,
    panic: acc.panic,
    neutralizedBonuses: COMBAT_STAT_KEYS.filter((k) => acc.bonusesNeutralized.has(k)),
    neutralizedPenalties: COMBAT_STAT_KEYS.filter((k) => acc.penaltiesNeutralized.has(k)),
    followUpNeutralized: { guarantee: acc.guaranteeNeutralized, prevent: acc.preventNeutralized },
    statChanges: acc.statChanges,
    facts: acc.facts,
    sources: acc.sources,
  };
}

/**
 * Evalúa las skills de las dos unidades. Orden (combate.md §2):
 * Antes de nada, los efectos que desactivan las skills de los demás aliados
 * (Feud, Secret Maneuver…): esas auras ya no se miran.
 * 0. Bloques que neutralizan bonus o penalizaciones de stats, o que dan o
 *    neutralizan Panic (estados.md §5). Al terminar se decide qué bonus y
 *    penalizaciones cuentan, antes de que nada los lea.
 *    TODO(verificar): la wiki no da el momento exacto; se pone primero porque
 *    lo que se calcula con los bonus del rival ya los ve neutralizados.
 * 1. Bloques que dan o quitan stats en combate: primero los del atacante y
 *    luego los del defensor, cada uno por orden de ranura. Las condiciones de
 *    stats leen los valores del momento (van cambiando).
 *    TODO(verificar): la regla dice "primero la unidad del jugador"; aquí se
 *    toma al atacante (en Summoner Duels juegan dos personas).
 * 2. El resto de bloques de combate, con los stats ya finales. Al final, los
 *    que preguntan quién puede atacar y, después, quién hace doble.
 * 3. Los bloques de después del combate (su condición se evalúa ahora; el
 *    efecto se aplica al terminar el combate).
 * 4. Al final se calculan el daño extra y las reducciones de todos los
 *    bloques activos, con los stats finales (combate.md §3).
 * Un bloque activo aplica todos sus efectos.
 */
export function resolveSkills(
  attacker: SkillSide,
  defender: SkillSide,
  options: ResolveOptions = {},
): { attacker: ResolvedSkills; defender: ResolvedSkills } {
  const [a, d] = evaluateSides(attacker, defender, options, 'combat');
  return { attacker: finish(a, d), defender: finish(d, a) };
}

/**
 * Modificadores del Special de área del atacante: su daño extra "también de
 * área" y las reducciones de área del defensor (combate.md §8). Se evalúan
 * antes del área, con los HP de antes del área y los stats de fuera del
 * combate (SkillSide.stats); solo cuentan los efectos de área de cada bloque.
 * TODO(verificar): que las condiciones de estos bloques (p. ej. la Spd de
 * Dodge) se lean con los stats de fuera del combate.
 */
export function resolveAreaModifiers(
  attacker: SkillSide,
  defender: SkillSide,
  options: ResolveOptions = {},
): AreaModifiers & { readonly countChange: number } {
  const [a, d] = evaluateSides(attacker, defender, options, 'area');
  return {
    countChange: a.area.countChange,
    prevented: a.area.prevented,
    boosts: a.area.boosts,
    lowerDefense: a.area.lowerDefense && !a.area.lowerDefenseDisabled,
    ...(a.area.useDefense ? { useDefense: a.area.useDefense } : {}),
    percentReductions: d.area.percentReductions,
    flatReductions: d.area.flatReductions,
    sources: {
      boosts: a.area.sources.boosts,
      percentReductions: d.area.sources.percentReductions,
      flatReductions: d.area.sources.flatReductions,
    },
  };
}

/** Efectos de después del combate con sus cantidades calculadas (las que dan 0 no hacen nada). */
function settleAfterCombat(effects: readonly AfterCombatEffect[], ctx: ConditionContext, source: EffectSource): ResolvedAfterCombatEffect[] {
  const owner = source.owner?.nearby?.id;
  return effects.flatMap((e): ResolvedAfterCombatEffect[] => {
    if (isAfterCombatMapEffect(e)) return [{ ...e, source: source.id, ...(owner === undefined ? {} : { owner }) }];
    if ('stats' in e) {
      const stats = Object.fromEntries(Object.entries(e.stats).map(([k, v]) => [k, Math.max(0, evaluateAmount(v, ctx))]));
      return [{ type: e.type, target: e.target, stats }];
    }
    if (e.type !== 'damage' && e.type !== 'heal') return [e];
    const amount = Math.max(0, evaluateAmount(e.amount, ctx));
    if (amount === 0) return [];
    return [{ type: e.type, target: e.target, amount, ...(e.type === 'heal' && e.ignoresDeepWounds ? { ignoresDeepWounds: true } : {}), ...(owner === undefined ? {} : { owner }) }];
  });
}

/** Junta en su "otra acción" lo demás de un bloque de la propia unidad y su límite; null si no la da. */
function bundleAgain(effects: readonly ResolvedAfterCombatEffect[], limit: EffectUse | undefined, source: EffectSource): ResolvedAfterCombatEffect[] | null {
  const again = effects.find((e): e is SourcedMapEffect => e.type === 'another-action' && e.target === 'unit');
  const rest = effects.flatMap((e) => (e.type === 'inflict-status' && e.target === 'unit' ? [{ type: e.type, target: 'unit' as const, status: e.status }] : []));
  if (!again || source.owner || limit?.team || rest.length !== effects.length - 1 || (rest.length === 0 && !limit)) return null;
  return [{ ...again, rider: { effects: rest, ...(limit?.key === undefined ? {} : { use: limit.key }) } }];
}

/** La cuenta que comparten las skills con el límite 'triangle': se gasta con el segundo combate. */
const TRIANGLE_USES = '#triangle';
/** Final de la clave de los que valen dos veces. */
const TWICE = '#x2';

/** Los límites gastados, de los usos apuntados (MatchUnit.used). */
export const spentLimits = (used: Readonly<Record<string, number>>): string[] =>
  Object.entries(used).flatMap(([key, times]) => ((key === TRIANGLE_USES || key.endsWith(TWICE)) && times < 2 ? [] : [key]));

/** El límite por turno del bloque: de quién es y con qué clave se apunta. */
function limitUse(block: CombatBlock, source: EffectSource): Required<Pick<EffectUse, 'key'>> & EffectUse | undefined {
  if (!block.limit) return undefined;
  const key = block.limit === 'triangle' ? TRIANGLE_USES : `${source.id}#combat${{ turn: '', rest: '#rest', map: '#map' }[block.limit]}${block.times === 2 ? TWICE : ''}`;
  const ownerId = source.owner?.nearby?.id;
  const team = block.teamLimit ? ({ team: true } as const) : {};
  return source.owner ? { who: 'owner', key, ...team, ...(ownerId ? { ownerId } : {}) } : { who: 'unit', key, ...team };
}

/** Si la condición depende de un "una vez por mapa", de quién es. */
function mapEffectOf(cond: SkillCondition | undefined, owner: ConditionUnitView | undefined): EffectUse | undefined {
  if (!cond) return undefined;
  if (cond.type === 'flag' && cond.flag === 'map-effect-used') {
    const ownerId = owner?.nearby?.id;
    return cond.who === 'owner' ? { who: 'owner', ...(ownerId ? { ownerId } : {}) } : { who: 'unit' };
  }
  if (cond.type === 'not') return mapEffectOf(cond.condition, owner);
  if (cond.type !== 'all' && cond.type !== 'any') return undefined;
  return cond.of.map((c) => mapEffectOf(c, owner)).find((m) => m !== undefined);
}

function evaluateSides(
  attacker: SkillSide,
  defender: SkillSide,
  options: ResolveOptions,
  mode: Mode,
): [Accumulator, Accumulator] {
  const sides = [
    { side: attacker, acc: newAccumulator(attacker.stats, attacker.maxHp), initiates: true },
    { side: defender, acc: newAccumulator(defender.stats, defender.maxHp), initiates: false },
  ] as const;
  // El alcance de quien inicia, también con un Style (wiki, "Range: 2 Style": cuenta como rango 1).
  const distance = attacker.range ?? 1;
  // "Rivales a X casillas o menos" y "the number of spaces from unit's space to foe's space" (wiki,
  // nota "SpacesFromUnittoFoe"): cuentan las casillas de verdad. En una Cadenza
  // el rival puede quedar más lejos que la zona (visto en el juego: Anathema, a 5 casillas).
  const apart = options.spacesApart ?? distance;
  let sources = [effectSources(attacker, apart), effectSources(defender, apart)] as const;

  const otherSide = (s: (typeof sides)[number]) => (s === sides[0] ? sides[1] : sides[0]);
  /** Puede atacar: quien inicia, siempre; el otro, si contraataca. */
  const canAttack = (s: (typeof sides)[number]): boolean =>
    s.initiates ||
    canCounterattack({
      attackerRange: distance,
      defenderRange: s.side.range,
      ...(options.counterRanges ? { counterRanges: options.counterRanges } : {}),
      counterAnyRange: s.acc.counterAnyRange,
      counterPrevented: s.acc.counterPrevented && !s.acc.counterPreventionNeutralized,
    });
  const doubles = (s: (typeof sides)[number]): boolean =>
    canAttack(s) &&
    makesFollowUp({
      spd: Math.max(0, s.acc.stats.spd),
      foeSpd: Math.max(0, otherSide(s).acc.stats.spd),
      guaranteed: s.acc.guaranteeNeutralized ? 0 : s.acc.guaranteed,
      prevented: s.acc.preventNeutralized ? 0 : s.acc.prevented,
      spdDifference: DEFAULT_FOLLOW_UP_SPD_DIFFERENCE + s.acc.spdDifference,
    });
  const flushSpd = () => {
    for (const { acc } of sides) for (const fn of acc.deferredSpd.splice(0)) fn();
  };

  const view = (s: (typeof sides)[number], situation: CombatSituation | undefined): ConditionUnitView => ({
    weapon: s.side.weapon,
    ...(s.side.moveType ? { moveType: s.side.moveType } : {}),
    mythic: s.side.mythic ?? false,
    dragonflowers: s.side.dragonflowers ?? 0,
    ...(s.side.greatTalent ? { greatTalent: s.side.greatTalent } : {}),
    // También lo que dan sus estados, desde el principio: Loptous y Dark Scripture lo miran (wiki, "Effective against dragons").
    effectiveAgainst: [
      ...s.side.skills.flatMap((k) => ('effectiveAgainst' in k && k.effectiveAgainst ? k.effectiveAgainst : [])),
      ...[...s.side.skills, ...(s.side.statuses ?? [])].flatMap((k) => plainEffectiveness(k.effects)),
      ...s.acc.effectiveAgainst,
    ],
    canAttack: () => canAttack(s),
    makesFollowUp: () => doubles(s),
    range: s.side.range,
    hp: s.side.hp,
    maxHp: s.side.maxHp,
    stats: s.acc.stats,
    startStats: s.side.startStats ?? s.side.stats,
    battleStats: s.side.battleStats ?? s.side.startStats ?? s.side.stats,
    battleMaxHp: s.side.battleMaxHp ?? s.side.maxHp,
    ...(s.side.assist ? { assist: s.side.assist } : {}),
    engaged: s.side.skills.some((k) => k.slot === 'emblem'),
    carriesSavior: [...s.side.skills, ...(s.side.statuses ?? [])].some((k) => k.savior?.protects !== undefined),
    ...(situation ? { situation } : {}),
    statuses: (s.side.statuses ?? []).map((st) => ({ id: st.id, kind: st.kind })),
    ...(s.side.bonuses ? { bonuses: s.side.bonuses } : {}),
    ...(s.side.penalties ? { penalties: s.side.penalties } : {}),
    ...(s.acc.effectiveBonuses ? { effectiveBonuses: s.acc.effectiveBonuses } : {}),
    ...(s.acc.effectivePenalties ? { effectivePenalties: s.acc.effectivePenalties } : {}),
    neutralizedPenalties: s.acc.penaltiesNeutralized,
    phantom: s.acc.phantom,
    ...(s.side.special ? { special: s.side.special } : {}),
    triangle: { ...(s.acc.triangleColor ? { color: s.acc.triangleColor } : {}), stages: s.acc.triangleStages, advantage: s.acc.triangleAdvantage },
    attacksTwice: s.acc.attacksTwice,
    alliesSilenced: s.acc.allySkillsDisabled,
  });
  const situationOf = ({ side }: (typeof sides)[number], after: boolean) => (after ? side.afterSituation : undefined) ?? side.situation;
  /** `after`: para lo que pasa después del combate. */
  const context = (i: 0 | 1, owner?: ConditionUnitView, after = false): ConditionContext => ({
    unit: view(sides[i], situationOf(sides[i], after)),
    foe: view(sides[i === 0 ? 1 : 0], situationOf(sides[i === 0 ? 1 : 0], after)),
    ...(owner ? { owner } : {}),
    unitInitiates: sides[i].initiates,
    turn: options.turn ?? 1,
    spacesMoved: options.spacesMoved ?? 0,
    distance: apart,
  });

  const run = (pick: (block: CombatBlock) => boolean) => {
    for (const i of [0, 1] as const) {
      const me = sides[i];
      const other = sides[i === 0 ? 1 : 0];
      for (const source of sources[i]) {
        const from = originOf(source, me.initiates ? 'attacker' : 'defender');
        for (const block of source.effects) {
          if (!pick(block)) continue;
          if (mode === 'area' && (block.when !== 'during-combat' || !block.then.some(actsOnArea))) continue;
          const limit = limitUse(block, source);
          const holder = source.owner ? source.owner.nearby : me.side.situation;
          if (limit && (holder?.flags?.includes('turn-effect-used') || holder?.usedEffects?.includes(limit.key))) continue;
          // Condiciones que dependen del resultado: se miran al terminar el combate.
          if (block.when === 'after-combat' && needsOutcome(block.if)) {
            const cond = block.if;
            const c = context(i, source.owner, true);
            const settled = settleAfterCombat(block.then, c, source);
            const bundled = bundleAgain(settled, limit, source);
            const effects = bundled ?? settled;
            const use = bundled ? undefined : (limit ?? mapEffectOf(cond, source.owner));
            me.acc.afterCombatPending.push({
              ...(use ? { use } : {}),
              source: source.id,
              from,
              isStatus: source.kind === 'status',
              afterDefeat: afterDefeat(cond),
              effects,
              check: (outcome) => cond === undefined || evaluateCondition(outcome.unitHpPercent === 0 && afterDefeat(cond) ? onceFallen(cond) : cond, { ...c, outcome }),
            });
            continue;
          }
          if (block.if && !evaluateCondition(block.if, context(i, source.owner, block.when === 'after-combat'))) continue;
          const active =
            source.kind === 'status' ? me.acc.activeStatuses : source.kind === 'aura' ? me.acc.activeAuras : me.acc.activeSkills;
          if (!active.includes(source.id)) active.push(source.id);
          if (block.when === 'during-combat') {
            const c = context(i, source.owner);
            const ev: Evaluators = {
              value: (a) => evaluateAmount(a, c),
              hundredths: (a) => evaluateAmountHundredths(a, c),
              from,
            };
            for (const effect of block.then) applyCombatEffect(effect, me.acc, other.acc, ev, mode, source.special);
            if (block.then.some((e) => e.type === 'survive-lethal')) {
              const use = limit ?? mapEffectOf(block.if, source.owner);
              if (use) me.acc.surviveUses.push(use);
            } else if (limit && block.then.some((e) => e.type === 'special-count' && e.before === 'after-first-special')) {
              me.acc.triggerUses.push(limit);
            } else if (limit?.team && block.times === undefined) {
              me.acc.attackedUses.push(limit);
            } else if (limit && !block.then.some((e) => e.type === 'nullify-damage-after-miracle')) {
              // Vengeful God: el uso lo gasta su efecto de después del combate, si Miracle se activó.
              me.acc.uses.push(limit);
            }
          } else {
            const settled = settleAfterCombat(block.then, context(i, source.owner, true), source);
            const bundled = bundleAgain(settled, limit, source);
            if (limit && !bundled) me.acc.uses.push(limit);
            for (const e of bundled ?? settled) add(me.acc, 'afterCombat', e, from);
          }
        }
      }
    }
  };

  // Skills de aliados y estados desactivados, antes que nada. Los textos dicen "durante el combate": el
  // Special de área va antes, y ahí siguen contando (wiki, Treachery: Ploy lo anula "solo durante el combate").
  // TODO(verificar): Feud y las que desactivan las skills de los demás rivales, contra un Special de área.
  const disabled = [new Set<EffectSource>(), new Set<EffectSource>()] as const;
  for (const i of mode === 'area' ? [] : ([0, 1] as const)) {
    for (const source of sources[i]) {
      for (const block of source.effects) {
        if (!disablesSources(block) || (block.if && !evaluateCondition(block.if, context(i, source.owner)))) continue;
        for (const e of block.then) {
          if (e.type === 'disable-statuses') {
            for (const s of sources[i]) if (s.kind === 'status' && e.statuses.includes(s.id)) disabled[i].add(s);
          } else if (e.type === 'disable-ally-skills') {
            const target = e.of === 'unit' ? i : i === 0 ? 1 : 0;
            if (!e.colors) sides[target].acc.allySkillsDisabled = true;
            note(sides[target].acc, originOf(source, i === 0 ? 'attacker' : 'defender'), { type: 'ally-skills-disabled' });
            for (const s of sources[target]) {
              if (s.kind === 'aura' && (!e.colors || (s.ownerColor && e.colors.includes(s.ownerColor)))) disabled[target].add(s);
            }
          }
        }
      }
    }
  }
  sources = [sources[0].filter((s) => !disabled[0].has(s)), sources[1].filter((s) => !disabled[1].has(s))];

  run(isBonusStateBlock);
  if (mode === 'area') for (const { side, acc } of sides) seeOutsideBonuses(acc, side);
  if (mode === 'combat') {
    settleBonusState(sides[0].acc, attacker);
    settleBonusState(sides[1].acc, defender);
    run((b) => hasStatEffect(b) && !b.afterStats);
    run((b) => hasStatEffect(b) && b.afterStats === true);
    // "Ataca dos veces" antes que lo demás: hay skills que lo miran (Atk/Res Aria, Rally Spectrum).
    const rest = (b: CombatBlock) =>
      b.when === 'during-combat' && !isBonusStateBlock(b) && !hasStatEffect(b) && latePhase(b) === null;
    run((b) => rest(b) && grantsTwoHits(b));
    run((b) => rest(b) && !grantsTwoHits(b));
    for (const phase of LATE_PHASES) {
      flushSpd();
      run((b) => !isBonusStateBlock(b) && latePhase(b) === phase);
    }
    flushSpd();
    run((b) => b.when === 'after-combat');
  } else {
    run((b) => b.when === 'during-combat' && !isBonusStateBlock(b));
  }
  // Daño extra y reducciones, con los stats ya finales.
  for (const { acc } of sides) for (const fn of acc.deferred) fn();
  // Porcentajes calculados del Special, también con los stats finales.
  for (const i of [0, 1] as const) {
    const special = sides[i].side.skills.find((s) => s.slot === 'special');
    if (special && 'special' in special) sides[i].acc.special = resolveSpecial(special.special, context(i));
  }

  return [sides[0].acc, sides[1].acc];
}
