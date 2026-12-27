/**
 * Valores calculados de las skills ("X = 20 % de Spd", "4 + nº de efectos
 * Penalty, máx. 8", diferencias de stats…). Formato y reglas:
 * docs/mecanicas/estados.md §4.
 */
import type { Hundredths } from '../damage';
import {
  COMBAT_STAT_KEYS,
  type Amount,
  type AmountTerm,
  type CombatStatKey,
  type Comparison,
  type NearbyFilters,
  type NearbyUnit,
  type Percent,
  type SkillData,
} from '../types';
import type { CombatStats } from '../combat/simulate';
import { weaponTypeInfo } from '../weapons';
import type { ConditionContext, ConditionUnitView } from './conditions';

/** Filtros de una condición: como los de los valores, pero la distancia se llama `distance`. */
export interface NearbyFilter extends Omit<NearbyFilters, 'within'> {
  readonly distance?: number;
}

/**
 * Una unidad está dentro de las N filas o N columnas centradas en otra si se
 * separan como mucho (N − 1) / 2 casillas en vertical o en horizontal. Si no
 * se indica (`known`), se deduce de la distancia solo cuando no hay duda: a 3
 * casillas o menos siempre está dentro de 3 filas o 3 columnas; a 4 o más
 * puede no estarlo, y entonces cuenta como que no.
 */
export function inRowsColumns(distance: number, known: number | undefined, n: number): boolean {
  if (known !== undefined) return known <= n;
  return Math.floor(distance / 2) <= (n - 1) / 2;
}

/**
 * Dentro de las R filas y las C columnas centradas en otra unidad. Sin su
 * posición, solo si por la distancia lo está seguro.
 */
export function inArea(distance: number, position: readonly [number, number] | undefined, area: readonly [number, number]): boolean {
  const reach = [(area[0] - 1) / 2, (area[1] - 1) / 2] as const;
  if (position) return position[0] <= reach[0] && position[1] <= reach[1];
  return distance <= Math.min(...reach);
}

const hasNearbyEffect = (effects: number | undefined, stats: StatMap | undefined) =>
  (effects ?? 0) > 0 || Object.values(stats ?? {}).some((v) => (v ?? 0) > 0);

/** Bonus de stats de una unidad cercana: con Panic (y sin Null Panic) no cuentan. */
const nearbyBonuses = (u: NearbyUnit): StatMap | undefined => (nearbyPanic(u) ? undefined : u.bonuses);

/** Penalizaciones de stats de una unidad cercana: con Panic se suman sus bonus invertidos. */
function nearbyPenalties(u: NearbyUnit): StatMap | undefined {
  if (!nearbyPanic(u) || !u.bonuses) return u.penalties;
  const total: Partial<Record<CombatStatKey, number>> = { ...u.penalties };
  for (const k of ['atk', 'spd', 'def', 'res'] as const) {
    if (u.bonuses[k]) total[k] = (total[k] ?? 0) + u.bonuses[k];
  }
  return total;
}

const nearbyPanic = (u: NearbyUnit) => (u.statuses ?? []).includes('panic') && !(u.statuses ?? []).includes('null-panic');

/**
 * La unidad cumple todos los filtros. Con un filtro, una unidad sin ese dato
 * no cuenta. `center`: los stats de la unidad desde la que se mira, con los
 * "fantasma" (comparedStats), para el filtro de stats sin valor fijo ("aliados con más Def que ella"). `owner`:
 * quien lleva el aura, para no contarlo con notOwner.
 */
export function matchesFilters(
  u: NearbyUnit,
  f: NearbyFilters,
  center?: Readonly<Record<CombatStatKey, number>>,
  owner?: ConditionUnitView,
): boolean {
  if (f.notOwner && owner?.nearby === u) return false;
  if (f.marked && !u.marked) return false;
  if (f.within !== undefined && u.distance > f.within) return false;
  if (f.rowsColumns !== undefined && !inRowsColumns(u.distance, u.rowsColumns, f.rowsColumns)) return false;
  if (f.area && !inArea(u.distance, u.position, f.area)) return false;
  if (f.moveTypes && (u.moveType === undefined || !f.moveTypes.includes(u.moveType))) return false;
  if (f.families && (u.weaponType === undefined || !f.families.includes(weaponTypeInfo(u.weaponType).family))) return false;
  if (f.status !== undefined && !(u.statuses ?? []).includes(f.status)) return false;
  if (f.lacks !== undefined && u.statuses?.includes(f.lacks)) return false;
  if (f.hpAtMost !== undefined && (u.hpPercent ?? 100) > f.hpAtMost) return false;
  if (f.hpAtLeast !== undefined && (u.hpPercent ?? 100) < f.hpAtLeast) return false;
  if (f.hasBonus && !hasNearbyEffect(u.bonusEffects, u.bonuses)) return false;
  if (f.hasPenalty && !hasNearbyEffect(u.penaltyEffects, u.penalties)) return false;
  if (f.bonusTotalAtLeast !== undefined && statValue(nearbyBonuses(u), 'total') < f.bonusTotalAtLeast) return false;
  if (f.acted !== undefined && (u.acted ?? false) !== f.acted) return false;
  if (f.fought && !u.flags?.includes('fought')) return false;
  if (f.assisted && !u.flags?.includes('used-assist')) return false;
  if (f.partner && !u.partner) return false;
  if (f.target && !u.partner && !u.target) return false;
  if (f.engaged && !u.engaged) return false;
  if (f.mythic && !u.mythic) return false;
  if (f.otherTitle && !u.otherTitle) return false;
  if (f.statIs) {
    const { value } = f.statIs;
    const stat = u.stats?.[f.statIs.key];
    // Contra un número fijo no se comparan dos unidades: el stat fantasma no cuenta.
    const own = stat === undefined || value !== undefined ? stat : stat + (u.phantom?.[f.statIs.key] ?? 0);
    const other = value ?? center?.[f.statIs.key];
    if (own === undefined || other === undefined || !compareNumbers(own, f.statIs.op, other + (f.statIs.plus ?? 0) + (f.statIs.perSpace ?? 0) * u.distance)) return false;
  }
  return true;
}

export function compareNumbers(a: number, op: Comparison, b: number): boolean {
  switch (op) {
    case '>=':
      return a >= b;
    case '<=':
      return a <= b;
    case '>':
      return a > b;
    case '<':
      return a < b;
    case '=':
      return a === b;
  }
}

/** Cuántas unidades de la lista encajan con los filtros. */
export function countNearby(
  units: readonly NearbyUnit[] | undefined,
  filter: NearbyFilter,
  center?: Readonly<Record<CombatStatKey, number>>,
  owner?: ConditionUnitView,
): number {
  const { distance, ...rest } = filter;
  const filters: NearbyFilters = distance === undefined ? rest : { ...rest, within: distance };
  return (units ?? []).filter((u) => matchesFilters(u, filters, center, owner)).length;
}

/**
 * value × percent / 100, redondeado hacia cero (a la baja si es positivo).
 * TODO(verificar): el redondeo de un término negativo (p. ej. 70 % de una
 * diferencia de −5); los datos acotan con min: 0 cuando hace falta.
 */
export function percentOf(value: number, percent = 100): number {
  return Math.trunc((value * percent) / 100);
}

/** Stats al empezar el combate de una vista (por defecto, los actuales). */
export function startStats(view: ConditionUnitView): Readonly<Record<CombatStatKey, number>> {
  return view.startStats ?? view.stats;
}

type StatMap = Readonly<Partial<Record<CombatStatKey, number>>>;

function statValue(map: StatMap | undefined, key: CombatStatKey | 'total' | readonly CombatStatKey[]): number {
  if (typeof key === 'object') return key.reduce((sum, k) => sum + (map?.[k] ?? 0), 0);
  if (key === 'total') return COMBAT_STAT_KEYS.reduce((sum, k) => sum + (map?.[k] ?? 0), 0);
  return map?.[key] ?? 0;
}

/**
 * Nº de tipos distintos de efectos Bonus y Penalty activos en los dos equipos
 * (Empathy). Cuenta los estados de las dos unidades y los de las unidades
 * cercanas que se hayan indicado, vistas desde cualquiera de los dos lados.
 */
function countEffectTypes(ctx: ConditionContext): number {
  const ids = new Set<string>();
  for (const v of [ctx.unit, ctx.foe]) {
    for (const s of v.statuses ?? []) ids.add(s.id);
    for (const u of [...(v.situation?.allies ?? []), ...(v.situation?.foes ?? [])]) for (const id of u.statuses ?? []) ids.add(id);
  }
  return ids.size;
}

/** Los stats "fantasma" que dan unas skills (Phantom Res 3, Close Call 4…); se suman entre sí. */
export function phantomStats(skills: readonly SkillData[]): Partial<Record<CombatStatKey, number>> {
  const total: Partial<Record<CombatStatKey, number>> = {};
  for (const block of skills.flatMap((s) => s.effects)) {
    if (block.when !== 'during-combat' || block.aura) continue;
    for (const e of block.then) {
      if (e.type !== 'phantom-stat') continue;
      for (const [k, n] of Object.entries(e.stats) as [CombatStatKey, number][]) total[k] = (total[k] ?? 0) + n;
    }
  }
  return total;
}

/** Los stats con los que se compara una unidad: los suyos más los "fantasma". */
export function comparedStats(stats: CombatStats, phantom: StatMap | undefined): CombatStats {
  if (!phantom) return stats;
  return {
    atk: stats.atk + (phantom.atk ?? 0),
    spd: stats.spd + (phantom.spd ?? 0),
    def: stats.def + (phantom.def ?? 0),
    res: stats.res + (phantom.res ?? 0),
  };
}

/** Los stats al empezar el combate de una vista, para compararlos con los de otra unidad. */
const comparedStart = (view: ConditionUnitView) => comparedStats(startStats(view), view.phantom);

/**
 * Stat con el que se compara una unidad: el suyo más su stat "fantasma"
 * (Spurn, Close Call), que solo cuenta al compararlo con el de otra unidad.
 */
export function comparedStat(view: ConditionUnitView, stats: Readonly<Record<CombatStatKey, number>>, key: CombatStatKey): number {
  return stats[key] + (view.phantom?.[key] ?? 0);
}

/** Valor de un término antes de aplicarle su porcentaje. */
function rawTermValue(term: AmountTerm, ctx: ConditionContext): number {
  const who = (w: 'unit' | 'foe' | 'owner' | undefined) => (w === 'foe' ? ctx.foe : w === 'owner' ? (ctx.owner ?? ctx.unit) : ctx.unit);
  if ('stat' in term) {
    const v = who(term.who);
    const phantom = ctx.comparing ? (v.phantom?.[term.stat] ?? 0) : 0;
    if (term.moment === 'battle') return (v.battleStats ?? startStats(v))[term.stat] + phantom;
    return (term.moment === 'start' ? startStats(v) : v.stats)[term.stat] + phantom;
  }
  if ('diff' in term) {
    const pick = (v: ConditionUnitView) => (term.moment === 'start' ? startStats(v) : v.stats);
    return comparedStat(ctx.unit, pick(ctx.unit), term.diff) - comparedStat(ctx.foe, pick(ctx.foe), term.foeStat ?? term.diff);
  }
  if ('count' in term) {
    if (term.count === 'allies' || term.count === 'foes') {
      const v = who(term.who);
      const units = (term.count === 'allies' ? v.situation?.allies : v.situation?.foes) ?? [];
      const self =
        term.includeUnit && (term.status === undefined || (v.statuses ?? []).some((s) => s.id === term.status)) ? 1 : 0;
      return self + units.filter((u) => matchesFilters(u, term, comparedStart(v), ctx.owner)).length;
    }
    if (term.count === 'titles') {
      const allies = (ctx.unit.situation?.allies ?? []).filter((u) => matchesFilters(u, term, comparedStart(ctx.unit)));
      return new Set(allies.flatMap((u) => u.titles ?? [])).size;
    }
    if (term.count === 'effect-types') return countEffectTypes(ctx);
    const kind = term.count === 'bonus-effects' ? 'bonus' : 'penalty';
    const v = who(term.who);
    const among = 'among' in term ? term.among : undefined;
    const others = among ? (v.situation?.allies ?? []).filter((u) => matchesFilters(u, among, comparedStart(v))) : [];
    return (
      (v.statuses ?? []).filter((s) => s.kind === kind).length +
      others.reduce((sum, u) => sum + ((kind === 'bonus' ? u.bonusEffects : u.penaltyEffects) ?? 0), 0)
    );
  }
  if ('bonus' in term) {
    const v = who(term.who);
    return highestAmong(v, v.effectiveBonuses ?? v.bonuses, nearbyBonuses, term.bonus, term.among, term.alliesOnly);
  }
  if ('penalty' in term) {
    const v = who(term.who);
    return highestAmong(v, v.effectivePenalties ?? v.penalties, nearbyPenalties, term.penalty, term.among, term.alliesOnly);
  }
  if ('topAllyBonuses' in term) {
    const { among } = term;
    const allies = ctx.unit.situation?.allies ?? [];
    const totals = (among ? allies.filter((u) => matchesFilters(u, among, comparedStart(ctx.unit))) : allies).map((u) => statValue(nearbyBonuses(u), 'total')).sort((a, b) => b - a);
    return totals.slice(0, term.topAllyBonuses).reduce((a, b) => a + b, 0);
  }
  if ('allyGreatTalent' in term) {
    return Math.max(0, ...(ctx.unit.situation?.allies ?? []).map((u) => u.greatTalent?.[term.allyGreatTalent] ?? 0));
  }
  if ('greatTalent' in term) return who(term.who).greatTalent?.[term.greatTalent] ?? 0;
  if ('turn' in term) return ctx.turn ?? 1;
  if ('spacesMoved' in term) return ctx.spacesMoved ?? 0;
  if ('combatDistance' in term) return ctx.distance ?? 1;
  if ('maxHp' in term) return (term.moment === 'battle' ? who(term.who).battleMaxHp : undefined) ?? who(term.who).maxHp;
  if ('hp' in term) return term.who === 'owner' && ctx.owner ? (ctx.owner.nearby?.hp ?? 0) : who(term.who).hp;
  if ('allyHp' in term) {
    const hps = (ctx.unit.situation?.allies ?? []).flatMap((u) => u.hp ?? []).sort((a, b) => a - b);
    return hps[term.allyHp - 1] ?? 0;
  }
  if ('allyStat' in term) {
    const own = startStats(ctx.unit);
    const allies = (ctx.unit.situation?.allies ?? []).filter(
      (u) => u.stats?.[term.allyStat] !== undefined && matchesFilters(u, term.among, comparedStart(ctx.unit), ctx.owner),
    );
    if (allies.length === 0) return 0;
    const nearest = Math.min(...allies.map((u) => u.distance));
    const best = Math.max(...allies.filter((u) => !term.nearest || u.distance === nearest).map((u) => u.stats?.[term.allyStat] ?? 0));
    return best - (term.lessOwn ? own[term.allyStat] : 0);
  }
  if ('hpPercent' in term) return (who(term.who).hp * 100) / who(term.who).maxHp;
  if ('specialCount' in term) return who(term.who).special?.count ?? 0;
  if ('missingHp' in term) {
    const { among } = term;
    const allies = (ctx.unit.situation?.allies ?? []).filter((u) => !among || matchesFilters(u, among, comparedStart(ctx.unit)));
    return allies.reduce((sum, u) => sum + (u.hp === undefined || u.maxHp === undefined ? 0 : u.maxHp - u.hp), 0);
  }
  if ('dragonflowers' in term) return ctx.unit.dragonflowers ?? 0;
  if ('of' in term) return Math.trunc(evaluateAmount(term.of, ctx) / (term.dividedBy ?? 1));
  if ('maxOf' in term) {
    return term.maxOf.reduce((best, t) => Math.max(best, termValue(t, ctx)), -Infinity);
  }
  return who(term.who).special?.maxCooldown ?? 0;
}

/** El valor de la unidad o, con `among`, el mayor entre ella y sus aliados que cumplan los filtros. */
function highestAmong(
  view: ConditionUnitView,
  own: StatMap | undefined,
  pick: (u: NearbyUnit) => StatMap | undefined,
  key: CombatStatKey | 'total' | readonly CombatStatKey[],
  among: NearbyFilters | undefined,
  alliesOnly = false,
): number {
  const mine = alliesOnly ? 0 : statValue(own, key);
  if (!among) return mine;
  const others = (view.situation?.allies ?? []).filter((u) => matchesFilters(u, among, comparedStart(view))).map((u) => statValue(pick(u), key));
  return Math.max(mine, ...others);
}

/** De qué unidades mira stats un valor. */
function statOwners(amount: Amount): string[] {
  return typeof amount === 'number' ? [] : amount.terms.flatMap((t) => ('stat' in t ? [t.who ?? 'unit'] : []));
}

/**
 * Los dos valores comparan stats de unidades distintas ("su Res < la de la unidad"): entonces
 * cuentan los stats fantasma. Con un número fijo o dos stats de la misma unidad, no.
 */
export function comparesUnits(left: Amount, right: Amount): boolean {
  const [a, b] = [statOwners(left), statOwners(right)];
  return a.length > 0 && b.length > 0 && !a.some((w) => b.includes(w));
}

/** Un porcentaje fijo o calculado (por defecto, 100). */
export function evaluatePercent(percent: Percent | undefined, ctx: ConditionContext): number {
  return percent === undefined ? 100 : evaluateAmount(percent, ctx);
}

function termValue(term: AmountTerm, ctx: ConditionContext): number {
  return percentOf(rawTermValue(term, ctx), evaluatePercent(term.percent, ctx));
}

/**
 * Calcula un valor en centésimas, para el daño extra y las reducciones fijas:
 * los términos de un mismo efecto se suman con sus decimales y el resultado se
 * redondea hacia abajo. Cada efecto se redondea por su cuenta, sin juntar sus
 * decimales con los de los demás (visto en el juego; combate.md §3). min y max
 * van en unidades enteras, como en evaluateAmount.
 */
export function evaluateAmountHundredths(amount: Amount, ctx: ConditionContext): Hundredths {
  if (typeof amount === 'number') return amount * 100;
  let total = (amount.base ?? 0) * 100;
  for (const term of amount.terms) total += rawTermValue(term, ctx) * evaluatePercent(term.percent, ctx);
  if (amount.min !== undefined) total = Math.max(amount.min * 100, total);
  if (amount.max !== undefined) total = Math.min(amount.max * 100, total);
  return Math.trunc(total / 100) * 100;
}

/** Calcula un valor: base + términos, acotado a [min, max]. */
export function evaluateAmount(amount: Amount, ctx: ConditionContext): number {
  if (typeof amount === 'number') return amount;
  let total = amount.base ?? 0;
  for (const term of amount.terms) total += termValue(term, ctx);
  if (amount.min !== undefined) total = Math.max(amount.min, total);
  if (amount.max !== undefined) total = Math.min(amount.max, total);
  return total;
}
