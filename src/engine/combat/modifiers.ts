/**
 * Daño extra y reducciones ya resueltos, listos para el combate, y en qué
 * golpes actúa cada uno. Reglas y fuentes: docs/mecanicas/combate.md §3
 * ("Daño extra y reducciones") y §8 (Specials de área).
 */
import { applyPercentReductions, type Hundredths, type PercentReduction } from '../damage';
import type { EffectOrigin } from '../trace';
import type { CombatStatKey, LiveStep, StrikeScope } from '../types';

/** Un valor que crece con los HP perdidos en este combate (Resonance): HP perdidos × perHp, entre min y max. */
export interface LostHpValue {
  readonly perHp: number;
  readonly min: number;
  readonly max: number;
}

export function lostHpValue(v: LostHpValue, lost: number): number {
  return Math.min(v.max, Math.max(v.min, lost * v.perHp));
}

/**
 * Golpes en los que actúa un modificador, ya vistos desde el golpe:
 * 'attacker-special' = se activa el Special ofensivo de quien golpea;
 * 'defender-special' = se activa el Special defensivo de quien recibe;
 * 'first-follow-up' = el primer golpe del ataque doble de quien golpea;
 * '…-special-ready' = el Special de quien golpea, de quien recibe o de
 * cualquiera de los dos está listo o ya se activó en este combate.
 */
export type HitScope =
  | StrikeScope
  | 'first-follow-up'
  | 'attacker-special'
  | 'defender-special'
  | 'attacker-special-ready'
  | 'defender-special-ready'
  | 'either-special-ready'
  /** Primer golpe de quien golpea después de activar su Special defensivo. */
  | 'after-defensive-special'
  /** Primer golpe de quien golpea después de activar su Special ofensivo. */
  | 'attacker-after-special'
  /** Primer golpe de quien golpea después de que quien recibe activó su Special ofensivo. */
  | 'defender-after-special'
  /** Es el golpe de Potent Follow. */
  | 'potent'
  /** No es un golpe seguido ('consecutive'). */
  | 'non-consecutive'
  /** Segundo golpe del primer ataque de quien ataca dos veces. */
  | 'second-hit';

/** Parte de una cantidad que cambia golpe a golpe, ya calculada (LiveStep). */
export interface ResolvedStep {
  readonly by: LiveStep['by'];
  readonly amount: number;
  readonly max?: number;
  readonly untilSpecial?: boolean;
}

/** Lo que cuentan los LiveStep de una unidad en el momento de un golpe. */
export interface LiveCounters {
  readonly specialCount: number;
  readonly unitAttacks: number;
  readonly foeAttacks: number;
  readonly specialTriggers: number;
}

/** Lo que suma (o resta) la parte variable en ese momento. */
export function stepValue(step: ResolvedStep | undefined, live: LiveCounters | undefined): number {
  if (!step || !live || (step.untilSpecial && live.specialTriggers > 0)) return 0;
  const n = {
    'special-count': live.specialCount,
    'unit-attacks': live.unitAttacks,
    'foe-attacks': live.foeAttacks,
    'special-triggers': live.specialTriggers,
  }[step.by];
  return step.amount * Math.min(n, step.max ?? n);
}

/** Una cantidad (en centésimas) que actúa en ciertos golpes. */
export interface ScopedAmount {
  readonly on: HitScope;
  readonly amount: Hundredths;
  /** Solo si quien golpea tiene en ese momento este % de HP o menos. */
  /** Es parte de su Special defensivo: si se activa dos veces, suma dos veces. */
  readonly ofSpecial?: true;
  readonly hpAtMost?: number;
  /** Solo si tiene en ese momento este % de HP o más. */
  readonly hpAtLeast?: number;
  /** Parte que cambia golpe a golpe, en centésimas. */
  readonly step?: ResolvedStep;
}

/** Una reducción porcentual en ciertos golpes. */
export interface ScopedPercent {
  readonly on: HitScope;
  readonly percent: number;
  /** Solo en los primeros N golpes en que se cumple `on` ("N veces por combate"). */
  readonly times?: number;
  /**
   * Viene de la skill del Special (Armored Beacon): como la del Special
   * defensivo, no se rebaja ni se anula. TODO(verificar).
   */
  readonly fromSpecial?: boolean;
  /** Viene del anillo de Engage: cuenta como de Special, pero no se puede repetir. */
  readonly fromEmblem?: boolean;
  /** Parte que cambia golpe a golpe. */
  readonly step?: ResolvedStep;
}

/** "Reduce el daño a un máximo de N" en ciertos golpes. */
export interface ScopedCap {
  readonly on: HitScope;
  readonly max: number;
  /** Solo en los primeros N golpes en que se cumple `on`. */
  readonly times?: number;
}

/** "El siguiente ataque hace + el daño reducido" (ver CombatEffect 'damage-from-reduction'). */
export interface DamageFromReduction {
  readonly from: 'first-attack' | 'first-strike' | 'all' | 'unit-special';
  readonly percent?: number;
  /** Lo mínimo que suma. */
  readonly min?: number;
}

/** Daño extra = % de los HP que le faltan a quien golpea en ese momento (Berserker Axe). */
export interface MissingHpBoost {
  readonly percent: number;
  readonly max?: number;
  readonly on: 'all' | 'attacker-special';
}

/** Reducción fija = HP que le faltan a quien golpea en ese momento (Dosing Fang). */
export interface DealtDamageReduction {
  readonly min: number;
  readonly max: number;
  readonly on: 'all' | 'attacker-special';
}

/** Momento en que el daño antes de las reducciones sube hasta los HP del rival − 1 (Bane). */
export type RaiseToFoeHp = 'attacker-special' | 'first-attack' | 'first-strike';

/** Modificadores de daño de una unidad durante el combate. */
export interface DamageModifiers {
  /** Daño extra en los golpes que DA. */
  readonly boosts?: readonly ScopedAmount[];
  /** Reducciones % (no de Special) de los golpes que RECIBE. */
  readonly percentReductions?: readonly ScopedPercent[];
  /** Reducciones fijas de los golpes que recibe. */
  readonly flatReductions?: readonly ScopedAmount[];
  /** Topes de daño de los golpes que recibe. */
  readonly caps?: readonly ScopedCap[];
  /** Rebajas (%) que sufren sus reducciones % que no son de Special. */
  readonly reductionReducers?: readonly number[];
  /** Sus reducciones % que no son de Special están anuladas. */
  readonly reductionsNeutralized?: boolean;
  /** En estos golpes suyos, anula las reducciones % del rival que no son de Special. */
  readonly neutralizeFoeReductionsOn?: readonly HitScope[];
  /** Rebajas (%) de las reducciones del rival en los golpes que da con su Special listo o ya activado. */
  readonly readyReducers?: readonly number[];
  /** Lo mismo, solo en los golpes que activan su Special ofensivo. */
  readonly specialReducers?: readonly number[];
  /** Sus golpes usan la menor entre la Def y la Res del rival. */
  readonly lowerDefense?: boolean;
  /** Lo mismo, solo en el golpe que activa su Special ofensivo. */
  readonly lowerDefenseOnSpecial?: boolean;
  /** Sus golpes usan siempre este stat del rival (Hel Scythe: la Res). */
  readonly useDefense?: 'def' | 'res' | null;
  /** El golpe que activa su Special ofensivo usa este % de un stat suyo en lugar de su Atk. */
  readonly specialAttackStat?: { readonly stat: CombatStatKey; readonly percent: number } | null;
  readonly damageFromReduction?: readonly DamageFromReduction[];
  /** Los golpes que recibe se calculan a este % (Black Eagle Reign: 50). */
  readonly foeDamageScales?: readonly number[];
  /** Daño extra según los HP que ha perdido en el combate. */
  readonly lostHpBoosts?: readonly LostHpValue[];
  /** Rebajas (%) de las reducciones del rival según los HP que ha perdido. */
  readonly lostHpReducers?: readonly LostHpValue[];
  /** Lo que baja el daño de su propio Special ofensivo (Emblem Marth). */
  readonly specialWeakened?: number;
  /** Los golpes que da se calculan a este % (Hunter's Volley: 80). */
  readonly damageScales?: readonly number[];
  /** Daño mínimo de los golpes que da, después de las reducciones. */
  readonly damageFloor?: number;
  readonly raiseToFoeHp?: readonly RaiseToFoeHp[];
  readonly missingHpBoosts?: readonly MissingHpBoost[];
  /** En los golpes que recibe. */
  readonly dealtReductions?: readonly DealtDamageReduction[];
}

/** Lo que se sabe de un golpe para decidir qué modificadores actúan. */
export interface StrikeInfo {
  /** Pertenece al ataque doble de quien golpea. */
  readonly followUp: boolean;
  /** Posición dentro de una racha de golpes seguidos de quien golpea (1, 2…). */
  readonly consecutive: number;
  /** Se activa el Special ofensivo de quien golpea. */
  readonly attackerSpecial: boolean;
  /** Se activa el Special defensivo de quien recibe. */
  readonly defenderSpecial: boolean;
  /** El Special de quien golpea está listo (contador 0) o ya se activó en este combate. */
  readonly attackerSpecialReady?: boolean;
  /** Lo mismo con el de quien recibe. */
  readonly defenderSpecialReady?: boolean;
  /** Es el primer golpe del ataque doble de quien golpea. */
  readonly firstFollowUp?: boolean;
  /** Es el primer golpe de quien golpea después de activar su Special defensivo. */
  readonly afterDefensiveSpecial?: boolean;
  /** % de HP de quien golpea en ese momento (sin redondear). */
  readonly attackerHpPercent?: number;
  /** Es el primer golpe de quien golpea después de activar su Special ofensivo. */
  readonly attackerAfterSpecial?: boolean;
  /** Es el primer golpe que recibe quien recibe después de activar su Special ofensivo. */
  readonly defenderAfterSpecial?: boolean;
  /** Es el golpe de Potent Follow. */
  readonly potent?: boolean;
  /** Es el segundo golpe del primer ataque de quien ataca dos veces. */
  readonly secondHit?: boolean;
}

export function inScope(on: HitScope, strike: StrikeInfo): boolean {
  switch (on) {
    case 'all':
      return true;
    case 'first-attack':
      return !strike.followUp;
    case 'first-strike':
      return !strike.followUp && !(strike.secondHit ?? false);
    case 'follow-up':
      return strike.followUp;
    case 'first-follow-up':
      return strike.firstFollowUp ?? false;
    case 'consecutive':
      return strike.consecutive >= 2;
    case 'attacker-special':
      return strike.attackerSpecial;
    case 'defender-special':
      return strike.defenderSpecial;
    case 'attacker-special-ready':
      return strike.attackerSpecialReady ?? false;
    case 'defender-special-ready':
      return strike.defenderSpecialReady ?? false;
    case 'either-special-ready':
      return (strike.attackerSpecialReady ?? false) || (strike.defenderSpecialReady ?? false);
    case 'after-defensive-special':
      return strike.afterDefensiveSpecial ?? false;
    case 'attacker-after-special':
      return strike.attackerAfterSpecial ?? false;
    case 'defender-after-special':
      return strike.defenderAfterSpecial ?? false;
    case 'potent':
      return strike.potent ?? false;
    case 'non-consecutive':
      return strike.consecutive < 2;
    case 'second-hit':
      return strike.secondHit ?? false;
  }
}

/**
 * Las cantidades de la lista que actúan en el golpe, con su puesto en ella (dice de quién
 * es cada una: trace.ts). `live`: lo que cuentan los `step` de su dueño.
 */
export function amountsFor(list: readonly ScopedAmount[] | undefined, strike: StrikeInfo, live?: LiveCounters): { readonly index: number; readonly amount: Hundredths }[] {
  const hp = strike.attackerHpPercent ?? 100;
  return (list ?? []).flatMap((m, index) =>
    inScope(m.on, strike) && hp <= (m.hpAtMost ?? Infinity) && hp >= (m.hpAtLeast ?? 0)
      ? [{ index, amount: m.step ? Math.max(0, m.amount + stepValue(m.step, live)) : m.amount }]
      : [],
  );
}

/** Una reducción % que se cumple en el golpe. */
export interface ActivePercent {
  /** Su puesto en percentReductions; null = la del Special defensivo. */
  readonly index: number | null;
  /** Lo que se aplica; null = anulada. */
  readonly reduction: PercentReduction | null;
}

/**
 * Reducciones % que actúan en el golpe sobre quien recibe: las suyas (sin
 * las anuladas, con sus rebajas) y la de su Special defensivo, que no se
 * puede rebajar ni anular (tampoco las que vienen de la skill del Special).
 * `options.neutralized`: anuladas en este golpe aunque mods no lo diga
 * (Special del atacante que las anula). `options.reducedBy`: rebajas solo de
 * este golpe. `options.used`: cuántas veces se usó cada reducción limitada;
 * las que se aplican ahora se suman. Devuelve también las anuladas, para poder decirlo.
 */
export function percentReductionsFor(
  mods: DamageModifiers | undefined,
  strike: StrikeInfo,
  specialPercent: number | null,
  options: {
    readonly neutralized?: boolean;
    readonly reducedBy?: readonly number[];
    readonly used?: Map<object, number>;
    /** Lo que cuentan los `step` de quien recibe. */
    readonly live?: LiveCounters;
  } = {},
): ActivePercent[] {
  const list: ActivePercent[] = [];
  const neutralized = (mods?.reductionsNeutralized ?? false) || (options.neutralized ?? false);
  const reducedBy = [...(mods?.reductionReducers ?? []), ...(options.reducedBy ?? [])];
  for (const [index, r] of (mods?.percentReductions ?? []).entries()) {
    if (!inScope(r.on, strike)) continue;
    const used = options.used?.get(r) ?? 0;
    if (r.times !== undefined && used >= r.times) continue;
    const percent = r.step ? Math.min(100, Math.max(0, r.percent + stepValue(r.step, options.live))) : r.percent;
    if (percent === 0) continue;
    if (r.fromSpecial) list.push({ index, reduction: percent });
    else if (neutralized) {
      list.push({ index, reduction: null });
      continue;
    } else list.push({ index, reduction: reducedBy.length > 0 ? { percent, reducedBy } : percent });
    if (r.times !== undefined) options.used?.set(r, used + 1);
  }
  if (specialPercent !== null) list.push({ index: null, reduction: specialPercent });
  return list;
}

/** El menor tope que actúa en el golpe (y su puesto en la lista), o undefined. `used`: usos de los que tienen `times`. */
export function capFor(mods: DamageModifiers | undefined, strike: StrikeInfo, used?: Map<object, number>): { readonly index: number; readonly max: number } | undefined {
  let lowest: { index: number; max: number } | undefined;
  for (const [index, c] of (mods?.caps ?? []).entries()) {
    const uses = used?.get(c) ?? 0;
    if (!inScope(c.on, strike) || (c.times !== undefined && uses >= c.times)) continue;
    if (c.times !== undefined) used?.set(c, uses + 1);
    if (!lowest || c.max < lowest.max) lowest = { index, max: c.max };
  }
  return lowest;
}

// ── Specials de área ─────────────────────────────────────────────────────

/** Modificadores del daño de un Special de área (combate.md §8). */
export interface AreaModifiers {
  /** El objetivo impide que se active (Sentinel Bow). */
  readonly prevented?: boolean;
  /** Daño extra del atacante que también suma al área (Wo Dao+, Treachery…). */
  readonly boosts?: readonly Hundredths[];
  /** El atacante usa la menor entre Def y Res del objetivo (Hexblade). */
  readonly lowerDefense?: boolean;
  /** El atacante usa siempre este stat del objetivo. */
  readonly useDefense?: 'def' | 'res' | null;
  /** Reducciones % del objetivo contra Specials de área (Dodge, Dragon Wall…). */
  readonly percentReductions?: readonly number[];
  /** Reducciones fijas del objetivo contra Specials de área. */
  readonly flatReductions?: readonly Hundredths[];
  /** Quién da cada elemento de esas tres listas, en el mismo orden (trace.ts). */
  readonly sources?: {
    readonly boosts: readonly EffectOrigin[];
    readonly percentReductions: readonly EffectOrigin[];
    readonly flatReductions: readonly EffectOrigin[];
  };
}

const floorSum = (list: readonly Hundredths[] | undefined) =>
  Math.floor((list ?? []).reduce((a, b) => a + b, 0) / 100);

/**
 * Daño de área con sus modificadores: área + ⌊daño extra⌋, luego las
 * reducciones % (⌈ ⌉), luego las fijas, sin bajar de 0 (plantillas
 * AoEDamageReduction y FlatAoEDamageReduction de la wiki). El orden y el
 * redondeo, confirmados con un combate del juego.
 */
export function applyAreaModifiers(
  base: number,
  mods: AreaModifiers | undefined,
): { readonly damage: number; readonly percentReduced: number; readonly flatReduced: number } {
  const boosted = base + floorSum(mods?.boosts);
  const afterPercent = applyPercentReductions(boosted, mods?.percentReductions ?? []);
  const damage = Math.max(0, afterPercent - floorSum(mods?.flatReductions));
  return { damage, percentReduced: boosted - afterPercent, flatReduced: afterPercent - damage };
}
