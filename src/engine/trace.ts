/**
 * De dónde sale cada cosa de un combate: qué skill, estado, aliado o regla la da.
 * Es solo un registro para explicar el resultado en pantalla: el motor lo escribe,
 * pero no lo lee para decidir nada.
 */
import type { Hundredths, TriangleEffect } from './damage';
import type { CombatStatKey, EffectivenessTarget, SpecialDamageFormula, AfterCombatEffect } from './types';

type Side = 'attacker' | 'defender';
type StatValues = Readonly<Partial<Record<CombatStatKey, number>>>;

export interface EffectOrigin {
  /** Id de la skill o del estado; en una regla, su nombre. */
  readonly id: string;
  /** 'aura': la skill (o el estado) de un aliado de ese lado. */
  readonly kind: 'skill' | 'status' | 'aura' | 'rule';
  /** De qué lado es. */
  readonly side: Side;
  /** Auras: el aliado que la lleva (NearbyUnit.id), si se sabe. */
  readonly owner?: string;
}

/** Reglas que cambian stats en combate sin venir de una skill. */
export type StatRule = 'range-1' | 'ally-support';

/** Un cambio de un stat durante el combate. La suma de todos es `combatChanges`. */
export interface StatChange {
  readonly from?: EffectOrigin;
  readonly stat: CombatStatKey;
  /** Negativo si lo baja. */
  readonly amount: number;
  /** Lo que se deshace o se invierte, si no es un bonus normal. */
  readonly why?: 'bonus-neutralized' | 'penalty-neutralized' | 'panic' | 'panic-neutralized';
}

interface Owned {
  readonly from: EffectOrigin;
}

/** Lo que actúa sobre una unidad en el combate y no es una cantidad de daño. */
export type CombatFact = Owned & (
  | {
      readonly type:
        | 'guaranteed'
        | 'prevented'
        | 'guarantee-neutralized'
        | 'prevent-neutralized'
        | 'vantage'
        | 'desperation'
        | 'desperation-neutralized'
        /** Anula los cambios de orden de los dos (Hardy Bearing), o solo los que dan sus skills. */
        | 'priority-disabled'
        | 'own-priority-disabled'
        | 'counter-any-range'
        | 'counter-prevented'
        | 'counter-prevention-neutralized'
        | 'attacks-twice'
        | 'healing-prevented'
        | 'survive'
        | 'survive-neutralized'
        | 'special-prevented'
        | 'reductions-neutralized'
        | 'triangle'
        | 'lower-defense'
        | 'lower-defense-disabled'
        | 'use-defense'
        | 'special-attack-stat'
        | 'staff-full-damage'
        | 'terrain-disabled'
        | 'vulnerable'
        | 'defensive-special-twice'
        | 'weaken-special'
        | 'damage-floor'
        | 'nullify-damage'
        | 'no-damage-after-combat'
        | 'ally-skills-disabled'
        | 'panic'
        | 'panic-neutralized';
    }
  | { readonly type: 'spd-difference'; readonly amount: number }
  /** Carga extra del Special: en los golpes que da (own) o en los que recibe (foe). */
  | { readonly type: 'charge'; readonly on: 'own' | 'foe'; readonly amount: 1 | -1 }
  | { readonly type: 'charge-neutralized'; readonly what: 'bonus' | 'penalty' }
  | { readonly type: 'potent'; readonly percent: number; readonly percentNoFollowUp?: number }
  | { readonly type: 'potent-raise'; readonly percent: number; readonly ifReady?: true }
  | { readonly type: 'begins-damage'; readonly amount: number; readonly attacks?: 'self' | 'foe'; readonly alone?: true }
  | { readonly type: 'begins-heal'; readonly amount: number }
  | { readonly type: 'healing-reduction'; readonly percent: number }
  | { readonly type: 'bonuses-neutralized' | 'penalties-neutralized'; readonly stats: readonly CombatStatKey[] }
  | { readonly type: 'effective-against' | 'effectiveness-neutralized'; readonly targets: readonly EffectivenessTarget[] }
);
/** Un CombatFact sin decir de quién viene. */
export type FactBody = WithoutOrigin<CombatFact>;
type WithoutOrigin<F> = F extends unknown ? Omit<F, keyof Owned> : never;

/** Listas de modificadores de las que se apunta el origen de cada elemento, en el mismo orden. */
export const SOURCED_LISTS = [
  'boosts',
  'percentReductions',
  'flatReductions',
  'caps',
  'reductionReducers',
  'neutralizeReductionsOn',
  'readyReducers',
  'specialReducers',
  'damageFromReduction',
  'foeDamageScales',
  'damageScales',
  'lostHpBoosts',
  'lostHpReducers',
  'missingHpBoosts',
  'dealtReductions',
  'raiseToFoeHp',
  'countChanges',
  'healOnHit',
  'afterCombat',
] as const;
export type SourcedList = (typeof SOURCED_LISTS)[number];
export type ModifierSources = Readonly<Record<SourcedList, readonly EffectOrigin[]>>;

/** Una cantidad con quien la da. Sin `from`, no viene de una skill (o el combate se armó a mano). */
export interface SourcedAmount {
  readonly from?: EffectOrigin;
  readonly amount: number;
}

export interface SourcedPercent {
  readonly from?: EffectOrigin;
  readonly percent: number;
}

/** Una reducción % que actuó (o que se anuló) en un golpe. */
export interface PercentPart extends SourcedPercent {
  /** El % que se aplicó, ya con sus rebajas. */
  readonly applied: number;
  /** La del Special defensivo. */
  readonly special?: true;
}

/** De dónde sale el daño de un golpe, sumando a sumando. */
export interface StrikeParts {
  /** Atk (o el stat que lo sustituye) antes de la efectividad y del triángulo. */
  readonly atk: number;
  readonly atkStat?: { readonly stat: CombatStatKey; readonly percent: number };
  readonly effective: boolean;
  readonly triangle: TriangleEffect;
  /** Atk con la efectividad y el triángulo. */
  readonly attack: number;
  readonly defenseStat: 'def' | 'res';
  readonly defense: number;
  /** La casilla defensiva del rival contó. */
  readonly terrain: boolean;
  /** Def o Res con la casilla defensiva. */
  readonly mitigation: number;
  /** Cada fórmula del Special ofensivo, con lo que suma (en centésimas), y lo que le quita el rival. */
  readonly special: readonly { readonly formula: SpecialDamageFormula; readonly amount: Hundredths }[];
  readonly specialWeakened: number;
  /** Daño extra, en centésimas. 'returned': el daño que había reducido antes. */
  readonly extra: readonly (SourcedAmount & { readonly kind?: 'returned' | 'lost-hp' | 'missing-hp' })[];
  /** Lo que quitó la mitad de daño de los bastones. */
  readonly staffReduced: number;
  readonly scales: readonly SourcedPercent[];
  /** Quién sube el daño hasta los HP del rival − 1. */
  readonly raisedBy?: EffectOrigin;
  readonly percents: readonly PercentPart[];
  /** Lo que rebaja las reducciones % del rival en este golpe. */
  readonly weakenedBy: readonly SourcedPercent[];
  /** Reducciones % que no contaron porque algo las anuló, y qué las anuló. */
  readonly cancelled: readonly SourcedPercent[];
  readonly cancelledBy: readonly EffectOrigin[];
  /** Reducciones fijas, en centésimas. */
  readonly flats: readonly SourcedAmount[];
  readonly cap?: { readonly from?: EffectOrigin; readonly max: number };
  /** Todo el daño quedó en 0 porque alguien sobrevivió con un efecto que lo dice. */
  readonly nullified: boolean;
  /** Curación de quien golpea, sin Deep Wounds ni el máximo de HP. */
  readonly heals: readonly (SourcedAmount & { readonly special?: true })[];
  /** Lo que Deep Wounds (o parecidos) no dejó curar. */
  readonly healPrevented: number;
}

/** Qué le pasó al contador de Special de una unidad en un golpe. */
export interface StrikeCount {
  readonly start: number;
  /** Cambios fijos justo antes del golpe. */
  readonly changes: readonly SourcedAmount[];
  /** Se activó: vuelve al máximo. */
  readonly triggered: boolean;
  /** Lo que cargó el golpe (1 normal; 0 a 2 con carga extra). */
  readonly charge: number;
  /** Cambios justo después de activarlo por primera vez. */
  readonly after: readonly SourcedAmount[];
  readonly end: number;
}

/** Efecto de después del combate que llegó a una unidad, con su cantidad. */
export interface AfterCombatPart {
  readonly from?: EffectOrigin;
  readonly type: AfterCombatEffect['type'];
  readonly amount?: number;
  readonly status?: string;
  readonly stats?: StatValues;
}

/** Cómo se llega de la ficha a los stats de antes del combate. */
export interface BeforeCombatStats {
  /** "Atk +2" de una bestia transformada. */
  readonly transformed: StatValues;
  readonly greatTalent: StatValues;
  /** Con signo: con Panic, los bonus restan. */
  readonly bonuses: StatValues;
  readonly penalties: StatValues;
  /** Lo que no cupo por el tope de 99 o el mínimo de 0. */
  readonly limited: StatValues;
}

/** De dónde sale el daño del Special de área. */
export interface AreaParts {
  readonly atk: number;
  readonly defenseStat: 'def' | 'res';
  readonly defense: number;
  readonly multiplierPercent: number;
  /** Atk − Def/Res con el multiplicador. */
  readonly base: number;
  readonly boosts: readonly SourcedAmount[];
  readonly percents: readonly SourcedPercent[];
  readonly percentReduced: number;
  readonly flats: readonly SourcedAmount[];
  readonly flatReduced: number;
}

