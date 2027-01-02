/**
 * Lo que un combate deja en el mapa además de los dos que combaten: daño,
 * curación, estados y stats de otras unidades, y los movimientos de después del
 * combate. Orden y fuentes en docs/mecanicas/combate.md §9 y mapa.md §6.
 */
import { applyAfterCombat, highestStats, type BattleResult, type BattleSideResult } from '../battle';
import { comparedStats, matchesFilters } from '../skills/amount';
import type { AgainRider } from '../skills/resolve';
import { COMBAT_STAT_KEYS, type AfterCombatGroup, type AfterCombatMove, type NearbyUnit } from '../types';
import { ALL_SQUARES, distance, fromGrid, toGrid, type Square } from './board';
import { orderedStatuses, propertiesOf, raiseTalent, received, refusesPenalties, refusesStatus, reversedBonuses, dances, talentAllowed, withoutEffects } from './effects';
import { specialAreaOf, specialAreaSquares } from './area';
import type { AfterCombatMapEffect, AssistMove } from './format';
import { propertiesAt } from './mobility';
import { againTerms, refusesAgain, type VeinPlaced } from './moments';
import { canStandOn, entryCost } from './movement';
import { isTarget } from './range';
import type { PreparedBattle } from './situation';
import {
  boardUnits,
  livingHeroes,
  matchBoard,
  matchHero,
  matchUnit,
  otherSide,
  squareOf,
  type ActionEnd,
  type AgainOffer,
  type Match,
  type MatchState,
  type MatchUnit,
  type StatValues,
} from './state';

export type CadenzaReach = Extract<AfterCombatMapEffect, { type: 'cadenza' }>;

/** Cómo queda una unidad que no combatió, con lo que cambió. */
export interface GroupChange {
  readonly unit: string;
  readonly hp: number;
  readonly specialCount: number | null;
  readonly bonuses: StatValues;
  readonly penalties: StatValues;
  readonly statuses: readonly string[];
  readonly sinceActing?: MatchUnit['sinceActing'];
}

/** A qué unidades llega un efecto de grupo. El protegido por Savior no recibe ninguno. */
function reached(battle: PreparedBattle, result: BattleResult, from: 'attacker' | 'defender', target: AfterCombatGroup, owner?: string): string[] {
  const side = battle[from];
  const units = side.situation?.[target.who === 'allies' ? 'allies' : 'foes'] ?? [];
  const { who: _who, evenIfDefeated: _always, owner: onlyOwner, specialArea, around, nearest, highest, ...filters } = target;
  const middle = result[around === 'unit' ? from : from === 'attacker' ? 'defender' : 'attacker'];
  const center = comparedStats(middle.statsBeforeCombat, middle.skills.phantom);
  const most = (list: readonly NearbyUnit[], value: (u: NearbyUnit) => number) => {
    const top = Math.max(...list.map(value));
    return list.filter((u) => value(u) === top);
  };
  let found: readonly NearbyUnit[] = units
    .filter((u) => u.id !== undefined && u.id !== battle.protectedId)
    .filter((u) => !onlyOwner || u.id === owner)
    .filter((u) => !specialArea || (battle.area?.hits.some((h) => h.unit === u.id) ?? false))
    .filter((u) => {
      if (around === 'unit') return matchesFilters(u, filters, center);
      const { distance: _d, rowsColumns: _r, position: _p, ...rest } = u;
      return matchesFilters(
        {
          ...rest,
          distance: u.foeDistance ?? u.distance,
          ...(u.foeRowsColumns === undefined ? {} : { rowsColumns: u.foeRowsColumns }),
          ...(u.foePosition ? { position: u.foePosition } : {}),
        },
        filters,
        center,
      );
    });
  if (nearest) found = most(found, (u) => -(around === 'unit' ? u.distance : (u.foeDistance ?? u.distance)));
  if (highest) found = most(found, (u) => highest.reduce((sum, k) => sum + (u.stats?.[k] ?? 0), 0));
  return found.map((u) => u.id!);
}

/** Las unidades que no combatieron y reciben algo después del combate. */
export function groupChanges(match: Match, state: MatchState, battle: PreparedBattle, result: BattleResult): GroupChange[] {
  const hpChange = new Map<string, number>();
  const changes = new Map<string, GroupChange>();
  const of = (id: string): GroupChange => {
    const { hp, specialCount, bonuses, penalties, statuses, sinceActing } = matchUnit(state, id);
    return changes.get(id) ?? { unit: id, hp, specialCount, bonuses, penalties, statuses, ...(sinceActing ? { sinceActing } : {}) };
  };
  for (const { from, effect } of result.groupEffects) {
    for (const id of reached(battle, result, from, effect.target, 'owner' in effect ? effect.owner : undefined)) {
      const u = of(id);
      // Con lo que tenían antes de este combate, igual que los dos que pelean.
      const had = matchUnit(state, id).statuses;
      switch (effect.type) {
        case 'damage':
          if (had.includes('en-garde')) break;
          hpChange.set(id, (hpChange.get(id) ?? 0) - effect.amount);
          changes.set(id, u);
          break;
        case 'heal':
          if (!had.includes('deep-wounds') || effect.ignoresDeepWounds) {
            hpChange.set(id, (hpChange.get(id) ?? 0) + effect.amount);
            changes.set(id, u);
          }
          break;
        case 'inflict-status':
          if ((u.statuses.includes(effect.status) && !u.sinceActing) || refusesStatus(match, state, id, effect.status)) break;
          changes.set(id, { ...u, statuses: [...new Set([...u.statuses, effect.status])], ...received(u, {}, [effect.status]) });
          break;
        case 'remove-status':
          if (u.statuses.includes(effect.status)) changes.set(id, { ...u, statuses: u.statuses.filter((s) => s !== effect.status) });
          break;
        case 'stat-bonus':
          changes.set(id, { ...u, bonuses: highestStats(u.bonuses, effect.stats) });
          break;
        case 'stat-penalty':
          if (refusesPenalties(match, state, id)) break;
          changes.set(id, { ...u, penalties: highestStats(u.penalties, effect.stats), ...received(u, effect.stats) });
          break;
        case 'special-count': {
          const max = matchHero(match, id).maxSpecialCount;
          if (max !== null) changes.set(id, { ...u, specialCount: Math.min(max, Math.max(0, (u.specialCount ?? max) + effect.change)) });
          break;
        }
      }
    }
  }
  return [...changes.values()].map((u) => ({ ...u, hp: applyAfterCombat(u.hp, matchHero(match, u.unit).maxHp, hpChange.get(u.unit) ?? 0) }));
}

/** Lo que un combate deja y solo existe en el mapa. */
export interface CombatMapEffects {
  /** Great Talent y estados que quedan después de quitar los neutralizados. */
  readonly units: Readonly<Record<string, Partial<MatchUnit>>>;
  /** Otra acción: a quién y de dónde viene. */
  readonly again: readonly (AgainOffer & { readonly unit: string })[];
  readonly renewed: readonly string[];
  readonly veins: readonly VeinPlaced[];
  readonly cadenza: readonly CadenzaReach[];
  /** Se les acaba la acción si aún no habían actuado. */
  readonly ends: readonly ActionEnd[];
  /** Pierden la Divine Vein de su casilla. */
  readonly cleared: readonly string[];
}

/** Lo que un combate hace a la vez que da la "otra acción", listo para cuando se la den. */
const combatRider = (unit: string, source: string, { effects, use }: AgainRider): NonNullable<AgainOffer['rider']> => ({
  moment: 'after-combat',
  effects: effects.map((effect) => ({ actor: { unit }, source, effect, targets: [unit], amount: 0, stats: {} })),
  spent: use ? [{ unit, key: use, team: false }] : [],
});

/** Las veces que las skills de su equipo dan a la "otra acción" de ese estado (Fight and Flight). */
const moreTimes = (match: Match, state: MatchState, id: string, status: string): number[] =>
  livingHeroes(match, state, matchHero(match, id).side).flatMap((h) =>
    propertiesOf(propertiesAt(match, state, h.id), 'more-again').flatMap((p) => (p.status === status ? [p.times] : [])),
  );

/**
 * Los efectos del combate que `runBattle` no aplica porque solo existen en el
 * mapa. `before` es el estado de antes del combate: lo que se neutraliza es lo
 * que ya tenían, no lo que deja este mismo combate.
 */
export function combatMapEffects(
  match: Match,
  before: MatchState,
  after: MatchState,
  battle: PreparedBattle,
  ids: { readonly attacker: string; readonly defender: string },
  result: BattleResult,
): CombatMapEffects {
  const units: Record<string, Partial<MatchUnit>> = {};
  const change = (id: string, next: Partial<MatchUnit>) => (units[id] = { ...units[id], ...next });
  const again: (AgainOffer & { unit: string })[] = [];
  const renewed: string[] = [];
  const veins: VeinPlaced[] = [];
  const cadenza: CadenzaReach[] = [];
  const ends: ActionEnd[] = [];
  const cleared: string[] = [];
  /** Lo que le deja este mismo combate a una unidad: no se quita ni se roba. */
  const landed = (id: string): ReadonlySet<string> =>
    new Set(id === ids.attacker ? result.attacker.statusesAfterCombat : id === ids.defender ? result.defender.statusesAfterCombat : []);
  /** Le quita los efectos de esa clase que ya tenía; con `count`, los primeros. */
  const lose = (id: string, kind: 'bonus' | 'penalty', count?: number, only?: 'statuses' | 'stats') => {
    const { statuses } = matchUnit(before, id);
    if (only !== 'stats') {
      const kept = withoutEffects(match, statuses, kind, count);
      const stay = landed(id);
      const gone = new Set(statuses.filter((s) => !kept.includes(s) && !stay.has(s)));
      change(id, { statuses: (units[id]?.statuses ?? matchUnit(after, id).statuses).filter((s) => !gone.has(s)) });
    }
    if (count !== undefined || only === 'statuses') return;
    // Los bonus que Panic tiene invertidos ni se quitan ni se roban (wiki, notas "Bonus effect removal" y "CopyBonus").
    if (kind === 'bonus' && reversedBonuses(match, statuses)) return;
    const own = id === ids.attacker ? result.attacker : id === ids.defender ? result.defender : undefined;
    change(id, kind === 'bonus' ? { bonuses: own?.bonusesAfterCombat ?? {} } : { penalties: own?.penaltiesAfterCombat ?? {} });
  };
  for (const { from, effect } of result.mapEffects) {
    const own = ids[from];
    const other = ids[from === 'attacker' ? 'defender' : 'attacker'];
    if (effect.type === 'divine-vein') {
      veins.push({ unit: own, source: effect.source, vein: effect.vein, area: effect.area, turns: effect.turns, target: squareOf(match, before, other) });
      continue;
    }
    if (effect.type === 'clear-vein') {
      cleared.push(own);
      continue;
    }
    if (effect.type === 'cadenza') {
      if (from === 'attacker') cadenza.push(effect);
      continue;
    }
    if (effect.type === 'steal-bonuses') {
      const victims = [other, ...reached(battle, result, from, { who: 'foes', around: 'foe', within: effect.within })];
      if (victims.some((id) => propertiesOf(propertiesAt(match, before, id), 'keeps-bonuses').length > 0)) {
        lose(own, 'bonus');
        continue;
      }
      const taken = victims.flatMap((id) => orderedStatuses(match, matchUnit(before, id).statuses, 'bonus'));
      const stats = victims.map((id) => matchUnit(before, id)).reduce<StatValues>((sum, u) => (reversedBonuses(match, u.statuses) ? sum : highestStats(sum, u.bonuses)), {});
      for (const id of victims) lose(id, 'bonus');
      const takers = livingHeroes(match, after, matchHero(match, own).side).filter((h) => h.id === own || matchUnit(before, h.id).statuses.includes(effect.sharedWith));
      for (const { id } of takers) {
        const u = { ...matchUnit(after, id), ...units[id] };
        // Perform no se puede dar a quien lleva Sing o Dance.
        const given = taken.filter((s) => s !== 'perform' || !dances(match, id));
        change(id, { statuses: [...new Set([...u.statuses, ...given])], ...(COMBAT_STAT_KEYS.some((k) => stats[k]) ? { bonuses: highestStats(u.bonuses, stats) } : {}) });
      }
      continue;
    }
    const targets = effect.target === 'unit' ? [own] : effect.target === 'foe' ? [other] : reached(battle, result, from, effect.target);
    for (const id of targets) {
      const u = matchUnit(after, id);
      if (u.square === null || u.hp === 0) continue;
      switch (effect.type) {
        case 'great-talent': {
          const max = id === effect.owner ? (effect.ownerMax ?? effect.max) : effect.max;
          change(id, { greatTalent: raiseTalent(units[id]?.greatTalent ?? u.greatTalent, talentAllowed(match, before, own, id, effect), max) });
          break;
        }
        case 'neutralize-effects':
          lose(id, effect.kind, effect.count, effect.only);
          break;
        case 'another-action':
          if (!refusesAgain(match, before, id, effect.source)) {
            const terms = againTerms(effect);
            const { rider } = effect;
            again.push({
              unit: id,
              source: effect.source,
              ...terms,
              times: Math.max(terms.times, ...moreTimes(match, before, id, effect.source)),
              ...(rider ? { rider: combatRider(own, effect.source, rider) } : {}),
            });
          }
          break;
        case 'end-action':
          ends.push({ unit: id, orStatus: effect.orStatus });
          break;
        case 'renew-canto':
          if (!refusesAgain(match, before, id, effect.source)) renewed.push(id);
          break;
      }
    }
  }
  return { units, again, renewed, veins, cadenza, ends, cleared };
}

/** Casillas a las que llega Cadenza desde donde quedó la unidad. `target`: casilla de quien se defendió; `aimed`: la del rival al que se atacó. */
export function cadenzaSquares(match: Match, state: MatchState, id: string, reaches: readonly CadenzaReach[], { target, aimed }: { readonly target: Square; readonly aimed: Square }): Square[] {
  const hero = matchHero(match, id);
  const at = squareOf(match, state, id);
  const t = toGrid(target);
  const board = matchBoard(match, state, hero.side);
  const area = specialAreaOf(hero.skills);
  const zone = area ? specialAreaSquares(area, at, aimed) : new Set<Square>();
  return ALL_SQUARES.filter((square) => {
    if (square === at || !isTarget(board, square)) return false;
    const g = toGrid(square);
    return reaches.some((r) => {
      if ('specialArea' in r) return zone.has(square);
      if ('within' in r) return distance(at, square) <= r.within;
      if ('beyond' in r) return distance(at, square) <= hero.range + r.beyond;
      if ('square' in r) return Math.max(Math.abs(g.column - t.column), Math.abs(g.line - t.line)) <= (r.square - 1) / 2;
      return (g.column === t.column || g.line === t.line) && distance(target, square) <= r.fromTarget;
    });
  });
}

/** Casilla a la que va cada uno en ese movimiento; null si alguno no puede. */
function destinations(move: Exclude<AfterCombatMove, 'swap-partner'>, unit: Square, foe: Square): { readonly unit: Square; readonly foe: Square } | null {
  if (move === 'swap') return { unit: foe, foe: unit };
  const u = toGrid(unit);
  const f = toGrid(foe);
  const dx = Math.sign(u.column - f.column);
  const dy = Math.sign(u.line - f.line);
  // TODO(verificar): hacia dónde se aleja quien ataca en diagonal (con un Style): aquí no se mueve.
  if (dx !== 0 && dy !== 0) return null;
  if (move === 'push') {
    const to = fromGrid(f.column - dx, f.line - dy);
    return to === undefined ? null : { unit, foe: to };
  }
  const to = fromGrid(u.column + dx, u.line + dy);
  return to === undefined ? null : { unit: to, foe: move === 'drag-back' ? unit : foe };
}

/**
 * Dónde quedan los dos que combatieron y, con 'swap-partner', la pareja de apoyo. Solo se mueven si todos los que tienen
 * que moverse pueden entrar en su casilla; con Savior, o si alguno de los dos cayó,
 * nadie se mueve (lo segundo, confirmado jugando).
 */
export function squaresAfterCombat(
  match: Match,
  state: MatchState,
  battle: PreparedBattle,
  ids: { readonly attacker: string; readonly defender: string },
  result: BattleResult,
): Readonly<Partial<Record<string, Square>>> {
  if (battle.protectedId !== null || result.attacker.hpFinal <= 0 || result.defender.hpFinal <= 0) return {};
  const at = { attacker: matchUnit(state, ids.attacker).square!, defender: matchUnit(state, ids.defender).square! };
  const start = { ...at };
  const others = new Set(boardUnits(match, state).flatMap((u) => (u.id === ids.attacker || u.id === ids.defender ? [] : [u.square])));
  const partners: Partial<Record<string, Square>> = {};
  const boards = { attacker: matchBoard(match, state, matchHero(match, ids.attacker).side), defender: matchBoard(match, state, matchHero(match, ids.defender).side) };
  const canEnter = (square: Square, who: 'attacker' | 'defender') =>
    !others.has(square) && entryCost(boards[who].tiles.get(square)!, matchHero(match, ids[who]).unit.moveType) !== null;
  for (const { from, move } of result.moves) {
    const other = from === 'attacker' ? 'defender' : 'attacker';
    if (move === 'swap-partner') {
      // TODO(verificar): que tampoco se cambien si el rival cayó, como los demás movimientos.
      const partner = battle[from].situation?.allies?.find((u) => u.partner)?.id;
      if (partner === undefined) continue;
      const mine = at[from];
      const theirs = partners[partner] ?? squareOf(match, state, partner);
      const enters = (id: string, square: Square) => entryCost(boards[from].tiles.get(square)!, matchHero(match, id).unit.moveType) !== null;
      if (!enters(ids[from], theirs) || !enters(partner, mine)) continue;
      others.delete(theirs);
      others.add(mine);
      at[from] = theirs;
      partners[partner] = mine;
      continue;
    }
    const to = destinations(move, at[from], at[other]);
    if (!to) continue;
    const movers = [
      { who: from, to: to.unit },
      { who: other, to: to.foe },
    ] as const;
    if (movers.every((m) => m.to === at[m.who] || canEnter(m.to, m.who))) {
      for (const m of movers) at[m.who] = m.to;
    }
  }
  return { ...partners, ...Object.fromEntries((['attacker', 'defender'] as const).filter((k) => at[k] !== start[k]).map((k) => [ids[k], at[k]])) };
}

/**
 * Dónde quedan los dos con una asistencia de movimiento, si `unit` la usa desde
 * `at` sobre `ally`; null si no se puede (wiki, "Assists"; mapa.md §11).
 */
export function assistSquares(
  match: Match,
  state: MatchState,
  move: AssistMove,
  unit: string,
  at: Square,
  ally: string,
): { readonly unit: Square; readonly ally: Square } | null {
  const target = squareOf(match, state, ally);
  const board = matchBoard(match, state, matchHero(match, unit).side);
  const others = boardUnits(match, state).filter((u) => u.id !== unit && u.id !== ally);
  const u = toGrid(at);
  const a = toGrid(target);
  const dx = a.column - u.column;
  const dy = a.line - u.line;
  const stands = (id: string, square: Square | undefined): square is Square =>
    square !== undefined && canStandOn(board, { id, moveType: matchHero(match, id).unit.moveType }, square, others);
  const ends = (to: { readonly unit: Square | undefined; readonly ally: Square | undefined }) =>
    stands(unit, to.unit) && stands(ally, to.ally) ? { unit: to.unit, ally: to.ally } : null;
  if (move === 'swap') return ends({ unit: target, ally: at });
  // Las demás solo se usan sobre un aliado que está al lado.
  if (distance(at, target) !== 1) return null;
  switch (move) {
    case 'reposition':
      return ends({ unit: at, ally: fromGrid(u.column - dx, u.line - dy) });
    case 'draw-back':
      return ends({ unit: fromGrid(u.column - dx, u.line - dy), ally: at });
    case 'pivot':
      return ends({ unit: fromGrid(a.column + dx, a.line + dy), ally: target });
    case 'shove':
      return ends({ unit: at, ally: fromGrid(a.column + dx, a.line + dy) });
    case 'smite': {
      const one = fromGrid(a.column + dx, a.line + dy);
      const two = fromGrid(a.column + 2 * dx, a.line + 2 * dy);
      // Pasa por encima de agua, montañas y unidades, pero no de un muro.
      const blocked = one === undefined || board.tiles.get(one)!.terrain === 'wall';
      return (blocked ? null : ends({ unit: at, ally: two })) ?? ends({ unit: at, ally: one });
    }
  }
}
