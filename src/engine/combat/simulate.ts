/**
 * Combate completo entre dos unidades: Special de área antes del combate, y
 * luego golpe a golpe con daño, Specials, carga de cooldown y HP.
 * Reglas y fuentes: docs/mecanicas/combate.md §1, §3, §7 y §8.
 *
 * Recibe todo ya resuelto (stats en combate, efectos activos). Calcular eso a
 * partir de las skills es trabajo del sistema de skills.
 */
import { applyDefensiveTerrain, computeHit, flat, percentOf, reducedPercent } from '../damage';
import type { AreaParts, EffectOrigin, ModifierSources, SourcedAmount, SourcedList, StrikeCount, StrikeParts } from '../trace';
import { NO_TRIANGLE_SKILLS, triangleEffect, type TriangleSkills } from '../triangle';
import type { SpecialDamageFormula, SpecialEffect, WeaponRange, WeaponTypeId } from '../types';
import { mitigatingStat, weaponTypeInfo } from '../weapons';
import { planAttacks, type AttackPlan, type CombatSide, type FollowUpModifiers, type PotentFollow, type Strike } from './order';
import {
  amountsFor,
  applyAreaModifiers,
  capFor,
  inScope,
  lostHpValue,
  percentReductionsFor,
  stepValue,
  type AreaModifiers,
  type DamageModifiers,
  type LiveCounters,
  type ResolvedStep,
  type StrikeInfo,
} from './modifiers';
import { aoeDamage, specialDamage, specialHeal } from './specials';

export interface CombatStats {
  readonly atk: number;
  readonly spd: number;
  readonly def: number;
  readonly res: number;
}

export interface SpecialState {
  readonly effect: SpecialEffect;
  /** Cooldown máximo, ya con acelerar/ralentizar (ver maxCooldown). */
  readonly maxCooldown: number;
  /** Contador al empezar (0 = listo). */
  readonly count: number;
}

export interface CombatantInput {
  readonly weaponType: WeaponTypeId;
  /** null: sin arma. */
  readonly range: WeaponRange | null;
  readonly maxHp: number;
  /** HP al empezar el combate (1 a maxHp). */
  readonly hp: number;
  /** Stats en combate: visibles + bonus/penalizaciones + bonus de combate. */
  readonly stats: CombatStats;
  /**
   * Stats de fuera del combate (visibles + bonus − penalizaciones), para los
   * Specials de área. Si no se dan, se usan los de combate.
   */
  readonly statsBeforeCombat?: CombatStats;
  readonly special?: SpecialState;
  /** Su Special ya se activó antes del combate (de área). */
  readonly specialTriggered?: boolean;
  /** Carga extra de Special en cada golpe que da (ver netSpecialCharge). */
  readonly specialChargeOnAttack?: -1 | 0 | 1;
  /** Carga extra de Special en cada golpe que recibe. */
  readonly specialChargeWhenAttacked?: -1 | 0 | 1;
  /** Sus golpes son efectivos contra el rival. */
  readonly effective?: boolean;
  readonly triangleSkills?: TriangleSkills;
  /** Está en una casilla defensiva (afecta a los golpes que recibe). */
  readonly defensiveTerrain?: boolean;
  /** Bastón sin la penalización de la mitad de daño (p. ej. Wrathful Staff). */
  readonly ignoreStaffPenalty?: boolean;
  /** Daño extra, reducciones y demás modificadores del daño (combat/modifiers.ts). */
  readonly damage?: DamageModifiers;
  readonly followUpModifiers?: FollowUpModifiers;
  readonly attacksTwice?: boolean;
  /** Efectos Potent Follow (order.ts). */
  readonly potent?: readonly PotentFollow[];
  /** Si su Potent Follow es de menos de X %, pasa a ser de X %. */
  readonly potentRaise?: number;
  /** Cambios fijos de su contador de Special antes de ciertos golpes. */
  readonly specialCountChanges?: readonly CountChange[];
  /** Curación cuando hace daño con un golpe. */
  readonly healOnHit?: readonly HitHeal[];
  /**
   * No puede recuperar HP en combate (Deep Wounds o similar). Con
   * healingReduction, el efecto se reduce un X % (100 = anulado).
   */
  readonly healingPrevented?: boolean;
  readonly healingReduction?: number;
  /** Daño que recibe al empezar el combate (sin reducciones; nunca baja de 1 HP). */
  readonly combatBeginsDamage?: number;
  /** Lo mismo, pero solo si la unidad que lo causa ('self' = ella misma) puede atacar. */
  readonly combatBeginsDamageIfAttacks?: readonly { readonly attacks: 'self' | 'foe'; readonly amount: number }[];
  /** Los que no se suman a los otros: vale el mayor entre uno de estos y la suma del resto (Dosing Fang). */
  readonly combatBeginsDamageAlone?: readonly { readonly attacks?: 'self' | 'foe'; readonly amount: number }[];
  /** Curación al empezar el combate, después de ese daño. */
  readonly combatBeginsHeal?: number;
  /** Lo mismo, con un máximo de `cap` + el daño que recibió al empezar el combate; vale la mayor de todas. */
  readonly combatBeginsHealCapped?: readonly { readonly heal: number; readonly cap: number }[];
  /** "Sobrevive con 1 HP" que no es un Special (ya sin los neutralizados). */
  readonly survive?: boolean;
  /** Lo mismo, solo si en ese momento el Special de la unidad (o el de cualquiera) está listo o ya se activó. */
  readonly surviveIfReady?: 'unit' | 'either' | null;
  /** Desde que sobrevive así, el daño de las dos unidades en ese combate es 0. */
  readonly surviveNullifiesDamage?: boolean;
  /** Lo mismo desde que activa Miracle (Vengeful God). */
  readonly miracleNullifiesDamage?: boolean;
  /** Su Special defensivo, si se activa, reduce el daño dos veces (Shield Fighter). */
  readonly defensiveSpecialTwice?: boolean;
  /** No puede activar Specials en el combate (ofensivos, defensivos ni Miracle). */
  readonly specialPrevented?: boolean;
  /**
   * Cuando se activa su Special ofensivo ('unit-special': en cualquier golpe;
   * 'unit-special-follow-up': en uno de su ataque doble), el rival no puede
   * activar su Special con ese golpe.
   */
  readonly preventsFoeSpecialOn?: readonly ('unit-special' | 'unit-special-follow-up')[];
  /**
   * Si al llegar su golpe de Potent Follow su Special está listo o ya se
   * activó, el % es como mínimo este (Astra Storm: 100).
   */
  readonly potentRaiseIfReady?: number;
  /** Quién da cada modificador (trace.ts): solo para explicar el resultado. */
  readonly sources?: ModifierSources;
}

/**
 * Cambio fijo del contador de Special de una unidad, justo antes del primer
 * ataque, del segundo golpe de ese ataque, del primer ataque doble, de cada
 * golpe o de cada golpe de los ataques dobles, suyo ('self') o de su rival ('foe').
 */
export interface CountChange {
  readonly striker: 'self' | 'foe';
  /** 'after-first-special': justo después de la primera vez que la unidad activa su Special (striker 'self'). */
  readonly which: 'first-attack' | 'second-hit' | 'first-follow-up' | 'every-hit' | 'every-follow-up' | 'after-first-special';
  /** −1 = contador −1. */
  readonly change: number;
  readonly step?: ResolvedStep;
}

/** Curación por golpe ya calculada: fija + % del daño del golpe. */
export interface HitHeal {
  readonly on: 'all' | 'special' | 'special-ready' | 'follow-up';
  readonly fixed: number;
  readonly percentOfDamage: number;
  /** Solo con menos de este % de HP en el momento del golpe. */
  readonly hpBelow?: number;
}

export interface CombatInput {
  readonly attacker: CombatantInput & {
    readonly range: WeaponRange;
    /** Desperation activo. */
    readonly desperation?: boolean;
  };
  readonly defender: CombatantInput & {
    readonly vantage?: boolean;
    readonly followUpImmediately?: boolean;
    readonly counterRanges?: readonly number[];
    readonly counterAnyRange?: boolean;
    readonly counterPrevented?: boolean;
  };
  /** Modificadores del Special de área del atacante (daño extra y reducciones). */
  readonly area?: AreaModifiers;
  /**
   * El Special de área ya se resolvió fuera (lo hace runBattle, antes de las
   * skills del combate): aquí no se vuelve a mirar, aunque siga listo porque
   * algo impidió activarlo (Cadenza, un efecto del rival…).
   */
  readonly areaResolved?: boolean;
}

/** De dónde sale el daño de un golpe (combate.md §3). */
export interface StrikeDetail {
  /** máx(0, Atk − Def/Res) con efectividad, triángulo y casilla. */
  readonly baseDamage: number;
  /** Atk − Def/Res sin pasar a 0: el Special se suma a esto (puede ser negativo). */
  readonly difference: number;
  /** Daño del Special ofensivo. */
  readonly special: number;
  /** Daño extra de skills y estados (incluido el daño reducido que se devuelve). */
  readonly extra: number;
  /** Lo que cambió "el daño se calcula al X %" (después de las reducciones). */
  readonly scaled: number;
  /** Lo que cambió el % de Potent Follow (después de las reducciones). */
  readonly potent: number;
  /** Lo que subió antes de las reducciones ("hasta los HP del rival − 1"). */
  readonly raised: number;
  /** Lo que subió al final ("como mínimo 1 de daño"). */
  readonly floored: number;
  /** Daño antes de las reducciones. */
  readonly beforeReductions: number;
  /** Lo que quitaron las reducciones % (incluida la del Special defensivo). */
  readonly percentReduced: number;
  /** Lo que quitaron las reducciones fijas y los topes. */
  readonly flatReduced: number;
}

export interface StrikeResult extends Strike {
  /** Daño final del golpe (puede ser mayor que los HP que le quedaban al rival). */
  readonly damage: number;
  /** Se activó el Special ofensivo de quien golpea. */
  readonly offensiveSpecial: boolean;
  /** Se activó el Special defensivo (reducción) de quien recibe. */
  readonly defensiveSpecial: boolean;
  /** Se activó Miracle en quien recibe. */
  readonly miracle: boolean;
  /** Quien recibe sobrevivió con 1 HP por un efecto que no es un Special. */
  readonly survived: boolean;
  /** HP que recuperó quien golpea (Sol, Aether, "cura X al hacer daño"…). */
  readonly heal: number;
  /** Contador del Special de cada unidad justo antes del golpe (tras los cambios fijos). */
  readonly countsBefore: { readonly attacker: number | null; readonly defender: number | null };
  readonly detail: StrikeDetail;
  /** De dónde sale cada parte de ese daño y de la curación. */
  readonly parts: StrikeParts;
  /** Qué hizo el golpe con el contador de Special de cada unidad (null: no tiene Special). */
  readonly counts: Readonly<Record<CombatSide, StrikeCount | null>>;
  /** HP de cada unidad después del golpe. */
  readonly attackerHp: number;
  readonly defenderHp: number;
}

export interface CombatantResult {
  /** HP al empezar (antes del Special de área). */
  readonly hpBefore: number;
  readonly hpAfter: number;
  /** Contador del Special al terminar (null si no tiene Special). */
  readonly specialCount: number | null;
  /** Su Special se activó antes o durante el combate. */
  readonly specialTriggered: boolean;
  /** Daño y curación que recibió al empezar el combate (lo que cambió en sus HP). */
  readonly combatBeginsDamage: number;
  /** Ese daño entero, aunque no pueda dejarlo en 0 HP: es el que enseña el pronóstico del juego. */
  readonly combatBeginsHit: number;
  readonly combatBeginsHeal: number;
  /** Esa curación sin contar sus HP máximos: es la que enseña el pronóstico del juego. */
  readonly combatBeginsHealing: number;
  /** Sobrevivió con 1 HP por un efecto que no es un Special. */
  readonly survived: boolean;
}

export interface CombatResult {
  readonly plan: AttackPlan;
  /** Daño del Special de área antes del combate (null si no se activó). */
  readonly aoeDamage: number | null;
  /** Golpes que llegaron a darse (el combate se corta cuando alguien llega a 0). */
  readonly strikes: readonly StrikeResult[];
  readonly attacker: CombatantResult;
  readonly defender: CombatantResult;
}

interface LiveUnit {
  readonly input: CombatantInput;
  hp: number;
  count: number | null;
  /** Su Special se activó antes o durante el combate. */
  triggered: boolean;
  /** Ya usó su "sobrevive con 1 HP" que no es un Special. */
  survived: boolean;
  /** Golpes y golpes de ataque doble que ya dio. */
  attacks: number;
  followUps: number;
  /** Activó su Special defensivo y todavía no volvió a golpear. */
  defensiveFired: boolean;
  /** Veces que activó su Special en los golpes de este combate. */
  triggers: number;
  /** Activó su Special ofensivo y todavía no volvió a golpear / a recibir un golpe. */
  offensiveFired: boolean;
  offensiveGuard: boolean;
}

/**
 * Curación en combate con Deep Wounds: sin él, entera; con él, nada, salvo
 * que se reduzca su efecto un X % (cura ⌈X % de la curación⌉: hacia arriba,
 * confirmado jugando).
 */
export function healAfterWounds(heal: number, prevented: boolean, reduction: number): number {
  if (!prevented || heal <= 0) return Math.max(0, heal);
  return Math.ceil((heal * Math.min(100, reduction)) / 100);
}

const origin = (from: EffectOrigin | undefined): { readonly from?: EffectOrigin } => (from ? { from } : {});

function checkCombatant(c: CombatantInput, side: CombatSide): void {
  const fail = (msg: string) => {
    throw new Error(`Combate no válido (${side === 'attacker' ? 'atacante' : 'defensor'}): ${msg}`);
  };
  if (!Number.isInteger(c.maxHp) || c.maxHp < 1) fail(`HP máximos no válidos: ${c.maxHp}`);
  if (!Number.isInteger(c.hp) || c.hp < 1 || c.hp > c.maxHp) fail(`HP ${c.hp} fuera de 1..${c.maxHp}`);
  if (c.special) {
    const { maxCooldown: max, count } = c.special;
    if (!Number.isInteger(max) || max < 1) fail(`cooldown máximo no válido: ${max}`);
    if (!Number.isInteger(count) || count < 0 || count > max) fail(`contador de Special ${count} fuera de 0..${max}`);
  }
}

export interface BeforeCombatSpecialResult {
  readonly damage: number;
  readonly defenderHp: number;
  /** Contador del Special del atacante después de activarlo (su máximo). */
  readonly attackerCount: number;
  readonly parts: AreaParts;
}

/**
 * Special de área antes del combate que inicia `attacker`, si está listo.
 * Devuelve null si no se activa. Daño fuera de combate: nunca deja en 0 HP.
 */
export function resolveBeforeCombatSpecial(
  attacker: Pick<CombatantInput, 'weaponType' | 'special' | 'stats' | 'statsBeforeCombat'>,
  defender: Pick<CombatantInput, 'hp' | 'stats' | 'statsBeforeCombat'>,
  area?: AreaModifiers,
): BeforeCombatSpecialResult | null {
  const special = attacker.special;
  if (special?.effect.trigger !== 'before-combat' || special.count !== 0 || area?.prevented) return null;
  const a = attacker.statsBeforeCombat ?? attacker.stats;
  const d = defender.statsBeforeCombat ?? defender.stats;
  const defenseStat = area?.lowerDefense ? (d.def <= d.res ? 'def' : 'res') : (area?.useDefense ?? mitigatingStat(attacker.weaponType));
  const { multiplierPercent } = special.effect;
  const base = aoeDamage(multiplierPercent, a.atk, d[defenseStat]);
  const { damage, percentReduced, flatReduced } = applyAreaModifiers(base, area);
  const from = (list: 'boosts' | 'percentReductions' | 'flatReductions', i: number) => origin(area?.sources?.[list][i]);
  const parts: AreaParts = {
    atk: a.atk,
    defenseStat,
    defense: d[defenseStat],
    multiplierPercent,
    base,
    boosts: (area?.boosts ?? []).map((amount, i) => ({ amount, ...from('boosts', i) })),
    percents: (area?.percentReductions ?? []).map((percent, i) => ({ percent, ...from('percentReductions', i) })),
    percentReduced,
    flats: (area?.flatReductions ?? []).map((amount, i) => ({ amount, ...from('flatReductions', i) })),
    flatReduced,
  };
  return { damage, defenderHp: Math.max(1, defender.hp - damage), attackerCount: special.maxCooldown, parts };
}

/** Simula el combate. Determinista: con los mismos datos, el mismo resultado. */
export function simulateCombat(input: CombatInput): CombatResult {
  checkCombatant(input.attacker, 'attacker');
  checkCombatant(input.defender, 'defender');

  const live = (c: CombatantInput): LiveUnit => ({
    input: c,
    hp: c.hp,
    count: c.special?.count ?? null,
    triggered: c.specialTriggered ?? false,
    survived: false,
    attacks: 0,
    followUps: 0,
    defensiveFired: false,
    triggers: 0,
    offensiveFired: false,
    offensiveGuard: false,
  });
  const units: Record<CombatSide, LiveUnit> = { attacker: live(input.attacker), defender: live(input.defender) };
  const other = (side: CombatSide): CombatSide => (side === 'attacker' ? 'defender' : 'attacker');
  // Distancia del combate: la del arma de quien inicia.
  const distance = input.attacker.range;

  // 1. Special de área antes del combate (solo quien inicia).
  const before = input.areaResolved ? null : resolveBeforeCombatSpecial(input.attacker, input.defender, input.area);
  const aoe = before?.damage ?? null;
  if (before) {
    units.defender.hp = before.defenderHp;
    units.attacker.count = before.attackerCount;
    units.attacker.triggered = true;
  }

  // 2. Contraataque, dobles y orden de los golpes (no dependen de los HP).
  const plan = planAttacks({
    attacker: {
      spd: input.attacker.stats.spd,
      range: input.attacker.range,
      ...(input.attacker.followUpModifiers ? { followUpModifiers: input.attacker.followUpModifiers } : {}),
      attacksTwice: input.attacker.attacksTwice ?? false,
      desperation: input.attacker.desperation ?? false,
      ...(input.attacker.potent ? { potent: input.attacker.potent } : {}),
      ...(input.attacker.potentRaise !== undefined ? { potentRaise: input.attacker.potentRaise } : {}),
    },
    defender: {
      spd: input.defender.stats.spd,
      range: input.defender.range,
      ...(input.defender.followUpModifiers ? { followUpModifiers: input.defender.followUpModifiers } : {}),
      attacksTwice: input.defender.attacksTwice ?? false,
      ...(input.defender.potent ? { potent: input.defender.potent } : {}),
      ...(input.defender.potentRaise !== undefined ? { potentRaise: input.defender.potentRaise } : {}),
      vantage: input.defender.vantage ?? false,
      followUpImmediately: input.defender.followUpImmediately ?? false,
      ...(input.defender.counterRanges ? { counterRanges: input.defender.counterRanges } : {}),
      counterAnyRange: input.defender.counterAnyRange ?? false,
      counterPrevented: input.defender.counterPrevented ?? false,
    },
  });
  const canAttack = (side: CombatSide) => side === 'attacker' || plan.defenderCounterattacks;

  // 2b. Al empezar el combate: primero el daño (nunca baja de 1 HP) y después
  // la curación (wiki: "triggers after effects that deal damage as combat begins").
  const begins: Record<CombatSide, { damage: number; hit: number; heal: number; healing: number }> = {
    attacker: { damage: 0, hit: 0, heal: 0, healing: 0 },
    defender: { damage: 0, hit: 0, heal: 0, healing: 0 },
  };
  for (const side of ['attacker', 'defender'] as const) {
    const u = units[side];
    const applies = (c: { readonly attacks?: 'self' | 'foe' }) => c.attacks === undefined || canAttack(c.attacks === 'self' ? side : other(side));
    const conditional = (u.input.combatBeginsDamageIfAttacks ?? []).filter(applies).reduce((sum, c) => sum + c.amount, 0);
    const alone = (u.input.combatBeginsDamageAlone ?? []).filter(applies).map((c) => c.amount);
    const damage = Math.max((u.input.combatBeginsDamage ?? 0) + conditional, ...alone);
    if (damage > 0) {
      const hp = Math.max(1, u.hp - damage);
      begins[side].damage = u.hp - hp;
      begins[side].hit = damage;
      u.hp = hp;
    }
  }
  for (const side of ['attacker', 'defender'] as const) {
    const u = units[side];
    const best = Math.max(
      u.input.combatBeginsHeal ?? 0,
      ...(u.input.combatBeginsHealCapped ?? []).map((h) => Math.min(h.heal, h.cap + begins[side].damage)),
    );
    const heal = healAfterWounds(best, u.input.healingPrevented ?? false, u.input.healingReduction ?? 0);
    const hp = Math.min(u.input.maxHp, u.hp + heal);
    begins[side].heal = hp - u.hp;
    begins[side].healing = heal;
    u.hp = hp;
  }

  // 3. Golpe a golpe.
  const hpAtStart: Record<CombatSide, number> = {
    attacker: input.attacker.hp,
    defender: before?.defenderHp ?? input.defender.hp,
  };
  const strikes: StrikeResult[] = [];
  // Racha de golpes seguidos (se corta cuando golpea el otro).
  let previousSide: CombatSide | null = null;
  let run = 0;
  // Daño pendiente de devolver en el siguiente golpe de cada unidad: lo reducido, por sus skills (Reflex), una cantidad por ataque
  // del rival (`during`); el X % del daño del rival (Briar Save), igual; y lo reducido por su Special, una por cada vez que se activa.
  interface Returned extends SourcedAmount {
    readonly during?: string;
  }
  const total = (list: readonly Returned[]) => list.reduce((sum, p) => sum + p.amount, 0);
  const pending: Record<CombatSide, { skills: Returned[]; share: Returned[]; special: Returned[] }> = { attacker: { skills: [], share: [], special: [] }, defender: { skills: [], share: [], special: [] } };
  // Cuántas veces se usó cada reducción de "N veces por combate".
  const usedReductions = new Map<object, number>();
  const counters = (side: CombatSide): LiveCounters => ({
    specialCount: units[side].count ?? 0,
    unitAttacks: units[side].attacks,
    foeAttacks: units[other(side)].attacks,
    specialTriggers: units[side].triggers,
  });
  // Desde que alguien sobrevive con 1 HP por un efecto que lo dice (Hirsute
  // Lance), los golpes siguientes de las dos unidades hacen 0 de daño.
  let damageNullified = false;
  // Quién hace un doble normal (sin contar el golpe de Potent Follow).
  const followsUp: Record<CombatSide, boolean> = { attacker: plan.attackerFollowUp, defender: plan.defenderFollowUp };
  /** Quién da el elemento `i` de esa lista de modificadores de una unidad. */
  const from = (side: CombatSide, list: SourcedList, i: number) => origin(units[side].input.sources?.[list][i]);
  for (const strike of plan.strikes) {
    run = strike.side === previousSide ? run + 1 : 1;
    previousSide = strike.side;
    const targetSide = other(strike.side);
    const source = units[strike.side];
    const target = units[targetSide];
    const s = source.input;
    const t = target.input;

    // Cambios fijos del contador antes del golpe (combate.md §8). El golpe de
    // Potent Follow cuenta como ataque doble (confirmado jugando).
    const isFirstAttack = source.attacks === 0;
    const isFirstFollowUp = strike.followUp && source.followUps === 0;
    const countStart = { attacker: units.attacker.count, defender: units.defender.count };
    const countChanges: Record<CombatSide, SourcedAmount[]> = { attacker: [], defender: [] };
    const countAfter: Record<CombatSide, SourcedAmount[]> = { attacker: [], defender: [] };
    for (const side of ['attacker', 'defender'] as const) {
      const u = units[side];
      if (u.count === null || !u.input.special) continue;
      let change = 0;
      for (const [i, c] of (u.input.specialCountChanges ?? []).entries()) {
        const strikerMatches = (c.striker === 'self') === (strike.side === side);
        if (!strikerMatches) continue;
        if (
          (c.which === 'first-attack' && isFirstAttack) ||
          (c.which === 'second-hit' && strike.hit === 2 && !strike.followUp) ||
          (c.which === 'first-follow-up' && isFirstFollowUp) ||
          c.which === 'every-hit' ||
          (c.which === 'every-follow-up' && strike.followUp)
        ) {
          change += c.change;
          countChanges[side].push({ amount: c.change, ...from(side, 'countChanges', i) });
        }
      }
      if (change !== 0) u.count = Math.min(u.input.special.maxCooldown, Math.max(0, u.count + change));
    }
    // Lo que cuentan las partes variables: el contador de este momento y los
    // golpes ya dados, sin contar este.
    const sLive = counters(strike.side);
    const tLive = counters(targetSide);
    source.attacks += 1;
    if (strike.followUp) source.followUps += 1;

    const sWeapon = weaponTypeInfo(s.weaponType);
    const sSpecial = s.special?.effect;
    const tSpecial = t.special?.effect;

    const offensive = sSpecial?.trigger === 'offensive' && source.count === 0 && !s.specialPrevented ? sSpecial : null;
    const targetPrevented =
      (t.specialPrevented ?? false) ||
      (offensive !== null &&
        (s.preventsFoeSpecialOn ?? []).some((on) => on === 'unit-special' || strike.followUp));
    const defensive =
      tSpecial?.trigger === 'defensive' &&
      target.count === 0 &&
      !targetPrevented &&
      (tSpecial.distance === undefined || tSpecial.distance === distance)
        ? tSpecial
        : null;
    const sourceReady = source.count === 0 || source.triggered;
    const afterDefensiveSpecial = source.defensiveFired;
    source.defensiveFired = false;
    const attackerAfterSpecial = source.offensiveFired;
    source.offensiveFired = false;
    const defenderAfterSpecial = target.offensiveGuard;
    target.offensiveGuard = false;

    const sMods = s.damage;
    const tMods = t.damage;
    const info: StrikeInfo = {
      followUp: strike.followUp,
      // El golpe de Potent Follow que ocupa el lugar del doble (la unidad no
      // dobla) no cuenta como ataque seguido; después de un doble normal, sí
      // (confirmado jugando, por lo visto con los Deflect).
      consecutive: strike.potent !== undefined && !followsUp[strike.side] ? 1 : run,
      attackerSpecial: offensive !== null,
      defenderSpecial: defensive !== null,
      attackerSpecialReady: sourceReady,
      defenderSpecialReady: target.count === 0 || target.triggered,
      firstFollowUp: isFirstFollowUp,
      afterDefensiveSpecial,
      attackerHpPercent: (source.hp * 100) / s.maxHp,
      attackerAfterSpecial,
      defenderAfterSpecial,
      potent: strike.potent !== undefined,
      secondHit: strike.hit === 2 && !strike.followUp,
    };
    // HP que le faltan a quien golpea en este momento.
    const missingHp = Math.max(0, s.maxHp - source.hp);
    const potent =
      strike.potent !== undefined && sourceReady && s.potentRaiseIfReady !== undefined
        ? Math.max(strike.potent, s.potentRaiseIfReady)
        : strike.potent;
    // HP que perdió quien golpea desde que empezó el combate (Resonance); el
    // daño de "al empezar el combate" también cuenta.
    const lostHp = Math.max(0, hpAtStart[strike.side] - source.hp);

    const lowest = (sMods?.lowerDefense ?? false) || (offensive !== null && (sMods?.lowerDefenseOnSpecial ?? false));
    // TODO(verificar): "usa la Res del rival" junto con "usa la menor entre Def
    // y Res" (aquí, la menor).
    const defenseStat = lowest ? (t.stats.def <= t.stats.res ? 'def' : 'res') : (sMods?.useDefense ?? mitigatingStat(s.weaponType));
    const defense = t.stats[defenseStat];
    const mitigation = t.defensiveTerrain ? applyDefensiveTerrain(defense) : defense;
    const formula = offensive?.damage;
    // TODO(verificar): de lo reducido, con una skill y un Special a la vez, aquí solo cuenta el mayor de los dos totales.
    // El X % del daño del rival se suma aparte: visto en el juego con Reflex y A/D Briar N Save (121 + 60, y 40 + 16).
    const { skills: bySkills, share, special: bySpecial } = pending[strike.side];
    const returned = [...(total(bySpecial) > total(bySkills) ? bySpecial : bySkills), ...share];
    pending[strike.side] = { skills: [], share: [], special: [] };
    const cap = capFor(tMods, info, usedReductions);
    // "Al activarse, usa el X % de su Def en lugar de su Atk" (Sandstorm).
    // TODO(verificar): redondeo (aquí hacia abajo).
    const swap = offensive ? sMods?.specialAttackStat : null;
    const atk = swap ? Math.floor(percentOf(s.stats[swap.stat], swap.percent) / 100) : s.stats.atk;
    const tWeapon = weaponTypeInfo(t.weaponType);

    // Todo lo que suma o quita daño en este golpe, con quien lo da.
    const extra: StrikeParts['extra'] = [
      // Con Hardy Fighter o Shield Fighter, lo demás que hace su Special también se activa dos veces (wiki).
      // TODO(verificar): el número de Ice Mirror, Negating Fang y parecidos con ellas.
      ...amountsFor(sMods?.boosts, info, sLive).map(({ index, amount }) => ({ amount: amount * (sMods!.boosts![index]!.ofSpecial && s.defensiveSpecialTwice ? 2 : 1), ...from(strike.side, 'boosts', index) })),
      ...(sMods?.lostHpBoosts ?? []).map((b, i) => ({ kind: 'lost-hp' as const, amount: flat(lostHpValue(b, lostHp)), ...from(strike.side, 'lostHpBoosts', i) })),
      // En centésimas; el tope va en unidades.
      ...(sMods?.missingHpBoosts ?? []).flatMap((b, i) =>
        inScope(b.on, info)
          ? [{ kind: 'missing-hp' as const, amount: Math.min(missingHp * b.percent, flat(b.max ?? 999)), ...from(strike.side, 'missingHpBoosts', i) }]
          : [],
      ),
      ...returned.map(({ during: _during, ...p }) => ({ ...p, kind: 'returned' as const, amount: flat(p.amount) })),
    ];
    const cancelling = (sMods?.neutralizeFoeReductionsOn ?? []).flatMap((on, i) => (inScope(on, info) ? [from(strike.side, 'neutralizeReductionsOn', i)] : []));
    // Las que ya rebajan siempre las suyas (reductionReducers) y las de este golpe.
    const strikeReducers = [
      ...(sMods?.lostHpReducers ?? []).map((l, i) => ({ percent: lostHpValue(l, lostHp), ...from(strike.side, 'lostHpReducers', i) })),
      ...(sourceReady ? (sMods?.readyReducers ?? []).map((percent, i) => ({ percent, ...from(strike.side, 'readyReducers', i) })) : []),
      ...(offensive ? (sMods?.specialReducers ?? []).map((percent, i) => ({ percent, ...from(strike.side, 'specialReducers', i) })) : []),
    ];
    const percents = percentReductionsFor(tMods, info, defensive ? defensive.reducePercent : null, {
      neutralized: cancelling.length > 0,
      reducedBy: strikeReducers.map((c) => c.percent),
      used: usedReductions,
      live: tLive,
    }).concat(defensive && t.defensiveSpecialTwice ? [{ index: null, reduction: defensive.reducePercent }] : []);
    const scales = [
      ...(tMods?.foeDamageScales ?? []).map((percent, i) => ({ percent, ...from(targetSide, 'foeDamageScales', i) })),
      ...(sMods?.damageScales ?? []).map((percent, i) => ({ percent, ...from(strike.side, 'damageScales', i) })),
    ];
    const flats: SourcedAmount[] = [
      ...amountsFor(tMods?.flatReductions, info, tLive).map(({ index, amount }) => ({ amount, ...from(targetSide, 'flatReductions', index) })),
      // "Daño total hecho al rival" = los HP que le faltan a quien golpea.
      // TODO(verificar): como "daño que ha recibido" en Berserker Axe (wiki).
      ...(tMods?.dealtReductions ?? []).flatMap((d, i) =>
        inScope(d.on, info) ? [{ amount: flat(Math.min(d.max, Math.max(d.min, missingHp))), ...from(targetSide, 'dealtReductions', i) }] : [],
      ),
    ];
    const raiser = (sMods?.raiseToFoeHp ?? []).findIndex((on) => inScope(on, info));
    const triangle = triangleEffect(sWeapon.color, tWeapon.color, s.triangleSkills ?? NO_TRIANGLE_SKILLS, t.triangleSkills ?? NO_TRIANGLE_SKILLS);
    const specialParts: { formula: SpecialDamageFormula; amount: number }[] = [];

    const hit = computeHit({
      atk,
      defense,
      effective: s.effective ?? false,
      triangle,
      defensiveTerrain: t.defensiveTerrain ?? false,
      staffPenalty: sWeapon.family === 'staff' && !s.ignoreStaffPenalty,
      ...(formula
        ? {
            specialDamage: (baseDamage: number) => {
              const context = {
                baseDamage,
                unitStats: s.stats,
                foeMitigation: defense,
                unitMaxHp: s.maxHp,
                unitHp: source.hp,
                foeStats: t.stats,
                foeFamily: tWeapon.family,
                live: sLive,
              };
              for (const one of [formula].flat() as SpecialDamageFormula[]) specialParts.push({ formula: one, amount: specialDamage(one, context) });
              return Math.max(0, specialParts.reduce((sum, p) => sum + p.amount, 0) - flat(sMods?.specialWeakened ?? 0));
            },
          }
        : {}),
      fixedDamage: extra.map((e) => e.amount),
      percentReductions: percents.flatMap((p) => (p.reduction === null ? [] : [p.reduction])),
      damageScales: scales.map((c) => c.percent),
      fixedReduction: flats.map((f) => f.amount),
      ...(raiser >= 0 ? { minBeforeReductions: target.hp - 1 } : {}),
      ...(sMods?.damageFloor ? { minDamage: sMods.damageFloor } : {}),
      ...(cap !== undefined ? { damageCap: cap.max } : {}),
      ...(potent !== undefined ? { potentPercent: potent } : {}),
    });
    // Potent Follow: el % va dentro de computeHit, después de las reducciones.
    // Su golpe puede activar el Special como un doble normal (confirmado
    // jugando).
    const damage = damageNullified ? 0 : hit.damage;

    // Sobrevivir con 1 HP: primero los efectos que no son Specials (una vez
    // por combate; no gastan el contador de Miracle) y después Miracle. Los
    // dos piden más de 1 HP (wiki, "Survive with 1 HP").
    const lethal = damage >= target.hp && target.hp > 1;
    const targetReady = target.count === 0 || target.triggered;
    const canSurvive =
      (t.survive ?? false) || (t.surviveIfReady != null && (targetReady || (t.surviveIfReady === 'either' && sourceReady)));
    const survived = lethal && canSurvive && !target.survived;
    const miracle = lethal && !survived && tSpecial?.trigger === 'miracle' && target.count === 0 && !targetPrevented;
    if (survived) {
      target.survived = true;
      if (t.surviveNullifiesDamage) damageNullified = true;
    }
    if (miracle && (tSpecial.nullifyDamage || t.miracleNullifiesDamage)) damageNullified = true;

    // "El siguiente ataque hace + el daño reducido" de quien recibe.
    const fromReduction = (tMods?.damageFromReduction ?? []).flatMap((e, i) =>
      inScope(e.from === 'unit-special' ? 'defender-special' : e.from, info) ? [{ ...e, by: from(targetSide, 'damageFromReduction', i) }] : [],
    );
    if (fromReduction.length > 0) {
      // Entre varios "X % del daño del rival" cuenta el mayor ("only highest value applied", en sus textos).
      // TODO(verificar): entre varios que devuelven lo reducido, también.
      // Sobrevivir con 1 HP también cuenta como daño reducido: el del rival menos los HP que se pierden de verdad.
      // Visto en el juego: 119 contra 40 HP le quita 39, y con Reflex vuelven 80. La wiki dice "todo menos 1", 118.
      // "40 % of foe's attack damage prior to reductions": "calculates damage from foe's attacks at 50%" ya cuenta ahí (wiki,
      // nota "DamageCalculation"). Visto en el juego: de 175 al 50 % vuelven 34 o 35, no 70. Con Reflex, lo mismo: de 81 reducidos a 0 vuelven 40.
      const prior = scales.reduce((x, s) => (x * s.percent) / 100, hit.beforeReductions);
      const reduced = Math.max(0, Math.floor(prior) - (survived || miracle ? target.hp - 1 : hit.damage));
      const during = strike.potent !== undefined ? 'potent' : strike.followUp ? 'follow-up' : 'first';
      const values = fromReduction.map((e) => ({
        ...e.by,
        of: e.from === 'unit-special' ? ('special' as const) : e.percent !== undefined ? ('share' as const) : ('skills' as const),
        during,
        amount: Math.max(e.min ?? 0, e.percent !== undefined ? Math.floor((prior * e.percent) / 100) : reduced) * (e.from === 'unit-special' && t.defensiveSpecialTwice ? 2 : 1),
      }));
      const greatest = (kind: 'skills' | 'share' | 'special') => values.filter((v) => v.of === kind && v.amount > 0).sort((x, y) => y.amount - x.amount).map(({ of: _of, ...v }): Returned => v)[0];
      const fired = greatest('special');
      if (fired) pending[targetSide].special.push(fired);
      // De los dos golpes de un mismo ataque vuelve uno solo, no la suma: visto en el juego con Reflex contra quien ataca
      // dos veces (85 y 85 reducidos, vuelven 85). TODO(verificar): si son distintos, cuál (aquí, el mayor).
      for (const kind of ['skills', 'share'] as const) {
        const list = pending[targetSide][kind];
        const own = greatest(kind);
        const same = list.findIndex((p) => p.during === during);
        if (own && same < 0) list.push(own);
        else if (own && own.amount > list[same]!.amount) list[same] = own;
      }
    }
    target.hp = survived || miracle ? 1 : Math.max(0, target.hp - damage);

    // Curación de quien golpea: Special (Sol…) y "cura X al hacer daño"; con
    // Deep Wounds, nada o la parte que deje su reducción.
    const heals: StrikeParts['heals'][number][] = [];
    if (offensive?.healPercent) heals.push({ amount: specialHeal(offensive.healPercent, damage), special: true });
    // Cura aunque el golpe haga 0: lo dice la descripción oficial de la mayoría
    // de estas skills (combate.md §9).
    for (const [i, h] of (s.healOnHit ?? []).entries()) {
      if (h.on === 'special' && offensive === null) continue;
      if (h.on === 'special-ready' && !sourceReady) continue;
      if (h.on === 'follow-up' && !strike.followUp) continue;
      if (h.hpBelow !== undefined && source.hp * 100 >= h.hpBelow * s.maxHp) continue;
      heals.push({ amount: h.fixed + Math.floor((damage * h.percentOfDamage) / 100), ...from(strike.side, 'healOnHit', i) });
    }
    const healTotal = heals.reduce((sum, h) => sum + h.amount, 0);
    const healAmount = healAfterWounds(healTotal, s.healingPrevented ?? false, s.healingReduction ?? 0);
    const hpBeforeHeal = source.hp;
    source.hp = Math.min(s.maxHp, source.hp + healAmount);
    const heal = source.hp - hpBeforeHeal;

    const countsBefore = { attacker: units.attacker.count, defender: units.defender.count };
    const fired = { [strike.side]: offensive !== null, [targetSide]: defensive !== null || miracle } as Record<CombatSide, boolean>;
    // Cooldowns: el Special que se activa vuelve al máximo; si no, el golpe carga.
    if (source.count !== null && s.special) {
      source.count = offensive ? s.special.maxCooldown : Math.max(0, source.count - (1 + (s.specialChargeOnAttack ?? 0)));
    }
    if (target.count !== null && t.special) {
      target.count =
        defensive || miracle
          ? t.special.maxCooldown
          : Math.max(0, target.count - (1 + (t.specialChargeWhenAttacked ?? 0)));
    }
    if (offensive) source.triggered = true;
    if (defensive || miracle) target.triggered = true;
    if (defensive) target.defensiveFired = true;
    if (offensive) {
      source.offensiveFired = true;
      source.offensiveGuard = true;
    }
    const countHit = { attacker: units.attacker.count, defender: units.defender.count };
    for (const side of [strike.side, targetSide]) {
      const u = units[side];
      if (!fired[side]) continue;
      u.triggers += 1;
      if (u.triggers > 1 || u.count === null || !u.input.special) continue;
      // Cambios del contador justo después de la primera activación.
      let change = 0;
      for (const [i, c] of (u.input.specialCountChanges ?? []).entries()) {
        if (c.which !== 'after-first-special') continue;
        const amount = c.change + stepValue(c.step, counters(side));
        change += amount;
        countAfter[side].push({ amount, ...from(side, 'countChanges', i) });
      }
      if (change !== 0) u.count = Math.min(u.input.special.maxCooldown, Math.max(0, u.count + change));
    }

    const countOf = (side: CombatSide): StrikeCount | null => {
      const [start, before, end] = [countStart[side], countsBefore[side], units[side].count];
      if (start === null || before === null || end === null || !units[side].input.special) return null;
      return { start, changes: countChanges[side], triggered: fired[side], charge: fired[side] ? 0 : before - countHit[side]!, after: countAfter[side], end };
    };
    const percentParts = percents.map((p) => {
      const own = p.index === null ? undefined : tMods?.percentReductions?.[p.index];
      const percent = typeof p.reduction === 'number' ? p.reduction : (p.reduction?.percent ?? own?.percent ?? 0);
      const applied = p.reduction === null ? 0 : typeof p.reduction === 'number' ? p.reduction : reducedPercent(p.reduction.percent, p.reduction.reducedBy);
      return { cancelled: p.reduction === null, part: { percent, applied, ...(p.index === null ? { special: true as const } : from(targetSide, 'percentReductions', p.index)) } };
    });
    strikes.push({
      ...strike,
      ...(potent !== undefined ? { potent } : {}),
      damage,
      offensiveSpecial: offensive !== null,
      defensiveSpecial: defensive !== null,
      miracle,
      survived,
      heal,
      countsBefore,
      detail: {
        baseDamage: hit.baseDamage,
        difference: hit.attack - hit.mitigation,
        special: hit.specialDamage,
        extra: hit.extraDamage,
        scaled: hit.scaled,
        potent: hit.potentChange,
        raised: hit.raised,
        floored: hit.floored,
        beforeReductions: hit.beforeReductions,
        percentReduced: hit.percentReduced,
        flatReduced: hit.flatReduced,
      },
      parts: {
        atk,
        ...(swap ? { atkStat: swap } : {}),
        effective: s.effective ?? false,
        triangle,
        attack: hit.attack,
        defenseStat,
        defense,
        terrain: t.defensiveTerrain ?? false,
        mitigation: hit.mitigation,
        special: specialParts,
        specialWeakened: formula ? (sMods?.specialWeakened ?? 0) : 0,
        extra: extra.filter((e) => e.amount > 0),
        staffReduced: hit.staffReduced,
        scales,
        ...(raiser >= 0 && hit.raised > 0 ? { raisedBy: units[strike.side].input.sources?.raiseToFoeHp[raiser] } : {}),
        percents: percentParts.filter((p) => !p.cancelled).map((p) => p.part),
        weakenedBy: [...(tMods?.reductionReducers ?? []).map((percent, i) => ({ percent, ...from(targetSide, 'reductionReducers', i) })), ...strikeReducers].filter((c) => c.percent > 0),
        cancelled: percentParts.filter((p) => p.cancelled).map((p) => p.part),
        cancelledBy: cancelling.flatMap((c) => c.from ?? []),
        flats,
        ...(cap !== undefined ? { cap: { max: cap.max, ...from(targetSide, 'caps', cap.index) } } : {}),
        nullified: damage !== hit.damage,
        heals: heals.filter((h) => h.amount > 0),
        healPrevented: healTotal - healAmount,
      },
      counts: { attacker: countOf('attacker'), defender: countOf('defender') },
      attackerHp: units.attacker.hp,
      defenderHp: units.defender.hp,
    });

    if (target.hp === 0) break;
  }

  const result = (side: CombatSide): CombatantResult => ({
    hpBefore: input[side].hp,
    hpAfter: units[side].hp,
    specialCount: units[side].count,
    specialTriggered: units[side].triggered,
    combatBeginsDamage: begins[side].damage,
    combatBeginsHit: begins[side].hit,
    combatBeginsHeal: begins[side].heal,
    combatBeginsHealing: begins[side].healing,
    survived: units[side].survived,
  });
  return { plan, aoeDamage: aoe, strikes, attacker: result('attacker'), defender: result('defender') };
}
