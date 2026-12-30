/**
 * Efectos de mapa: qué bloques tiene cada unidad, a quién llegan y cómo dejan a
 * cada una. No sabe nada de turnos ni de acciones (eso es de match.ts): recibe un
 * estado y devuelve lo que cambia. Reglas y fuentes en docs/mecanicas/mapa.md §8.
 *
 * Todo lo de un mismo momento actúa a la vez: las condiciones y las cantidades
 * se miran con el estado de antes, y luego se aplica todo junto.
 */
import { applyAfterCombat, highestStats } from '../battle';
import { comparedStats, evaluateAmount, matchesFilters, phantomStats } from '../skills/amount';
import { compare, evaluateCondition, type CombatOutcome, type ConditionContext, type ConditionUnitView } from '../skills/conditions';
import { panicOutsideCombat } from '../skills/resolve';
import { COMBAT_STAT_KEYS, type CombatStatAmounts, type CombatStatKey, type SkillEffectBlock, type SituationFlag, type StatusData } from '../types';
import { weaponTypeInfo } from '../weapons';
import type { MapBlock, MapEffect, MapGroup, MapMoment, MapProperty, MapTarget, VeinArea } from './format';
import { distance, toGrid, type Square } from './board';
import { carriesSavior } from './savior';
import { neighborsOf, ownFlags, unitStats } from './situation';
import { captureZone, livingHeroes, matchHero, matchUnit, otherSide, squareOf, startStat, type ActionEnd, type Match, type MatchState, type MatchUnit, type StatValues } from './state';

// ── De dónde vienen los efectos ──────────────────────────────────────────

export interface MapSource {
  /** Id de la skill, el estado o el botón. */
  readonly id: string;
  readonly effects: readonly SkillEffectBlock[];
}

/** Skills y estados de una unidad. La Captain Skill solo actúa si la lleva el capitán. */
export function mapSources(match: Match, state: MatchState, id: string): MapSource[] {
  const hero = matchHero(match, id);
  return [
    ...hero.skills.filter((s) => s.slot !== 'captain' || hero.isCaptain),
    ...matchUnit(state, id).statuses.flatMap((s) => match.status(s) ?? []),
  ];
}

/** Marcas del mapa que pueden mirar las condiciones de estos bloques. */
function mapFlags(match: Match, state: MatchState, id: string, { canto, fought, style, hitMany }: MapActor): SituationFlag[] {
  const u = matchUnit(state, id);
  const { side } = matchHero(match, id);
  const iced = (...veins: readonly string[]) => Object.values(state.veins).some((v) => v.side === side && veins.includes(v.status));
  return [
    ...u.flags,
    ...ownFlags(match, state, id),
    ...(u.assisted ? (['used-assist'] as const) : []),
    ...(u.usedSpecial ? (['used-special'] as const) : []),
    ...(u.helped ? (['got-assist'] as const) : []),
    ...(fought ? (['just-fought'] as const) : []),
    ...(hitMany ? (['special-hit-many'] as const) : []),
    ...(canto ? (['canto'] as const) : []),
    ...(style ? (['style'] as const) : []),
    ...(u.styleFrom > state.turn ? (['style-resting'] as const) : []),
    ...(u.square !== null && captureZone(state).has(u.square) ? (['in-zone'] as const) : []),
    ...(iced('divine-vein-icicle') ? (['team-icicle'] as const) : []),
    ...(iced('divine-vein-ice') ? (['team-ice'] as const) : []),
    ...(iced('divine-vein-ice', 'divine-vein-icicle') ? (['team-any-ice'] as const) : []),
  ];
}

/** Lo que las condiciones y las cantidades pueden mirar de una unidad en el mapa. */
function unitView(match: Match, state: MatchState, actor: MapActor): ConditionUnitView {
  const { unit: id } = actor;
  const hero = matchHero(match, id);
  const u = matchUnit(state, id);
  const stats = unitStats(match, state, id);
  const special = hero.skills.find((s) => s.slot === 'special');
  const assist = hero.skills.find((s) => s.slot === 'assist');
  return {
    weapon: weaponTypeInfo(hero.unit.weaponType),
    moveType: hero.unit.moveType,
    range: hero.hasWeapon ? hero.range : null,
    arcane: hero.skills.some((s) => s.slot === 'weapon' && s.id.startsWith('arcane-')),
    hp: u.hp,
    maxHp: hero.maxHp,
    stats,
    startStats: stats,
    phantom: phantomStats(hero.skills),
    ...(assist?.slot === 'assist' ? { assist: assist.assistKind, exclusiveAssist: assist.exclusive } : {}),
    engaged: hero.skills.some((s) => s.slot === 'emblem'),
    statuses: u.statuses.flatMap((s) => match.status(s) ?? []),
    bonuses: u.bonuses,
    penalties: u.penalties,
    ...(special?.slot === 'special' && hero.maxSpecialCount !== null
      ? {
          special: {
            trigger: special.special.trigger,
            maxCooldown: hero.maxSpecialCount,
            baseCooldown: special.cooldown,
            ready: u.specialCount === 0,
            count: u.specialCount ?? hero.maxSpecialCount,
            id: special.id,
          },
        }
      : {}),
    greatTalent: u.greatTalent,
    dragonflowers: hero.build.dragonflowers,
    situation: { ...neighborsOf(match, state, id), isCaptain: hero.isCaptain, flags: mapFlags(match, state, id, actor) },
  };
}

/** Quién hace el efecto y, en una asistencia, el otro. */
export interface MapActor {
  readonly unit: string;
  readonly ally?: string;
  /** Canto se activó en esta acción. */
  readonly canto?: boolean;
  /** Combatió en esta acción. */
  readonly fought?: boolean;
  /** Usó su Style en esta acción. */
  readonly style?: boolean;
  /** En 'after-combat': lo que pasó en ese combate, y si su Special de área alcanzó a varios. */
  readonly outcome?: CombatOutcome;
  readonly hitMany?: boolean;
  /** En 'ally-fell': la casilla del que cayó, y si había iniciado él el combate. */
  readonly fell?: { readonly square: Square; readonly initiated: boolean };
}

/** Lo que miran las condiciones de los bloques de mapa. */
export function unitContext(match: Match, state: MatchState, actor: MapActor): ConditionContext {
  const view = unitView(match, state, actor);
  // Fuera del combate no hay rival: el validador no deja que estos bloques lo miren.
  return { unit: view, foe: view, unitInitiates: actor.fell?.initiated ?? false, turn: state.turn, ...(actor.outcome ? { outcome: actor.outcome } : {}) };
}

/** Solo se construye si algún bloque lo necesita: mira a todas las unidades. */
function lazyContext(match: Match, state: MatchState, actor: MapActor): () => ConditionContext {
  let built: ConditionContext | undefined;
  return () => (built ??= unitContext(match, state, actor));
}

/** Las propiedades activas de una unidad ('always'), con la skill o el estado del que vienen. */
export function activeProperties(match: Match, state: MatchState, id: string): readonly { readonly source: string; readonly property: MapProperty }[] {
  const context = lazyContext(match, state, { unit: id });
  return mapSources(match, state, id).flatMap((source) =>
    source.effects.flatMap((b) =>
      b.when === 'always' && (!b.if || evaluateCondition(b.if, context())) ? b.then.map((property) => ({ source: source.id, property })) : [],
    ),
  );
}

export const propertiesOf = <T extends MapProperty['type']>(
  list: readonly { readonly property: MapProperty }[],
  type: T,
): Extract<MapProperty, { type: T }>[] => list.flatMap(({ property }) => (property.type === type ? [property as Extract<MapProperty, { type: T }>] : []));

// ── A quién llega ────────────────────────────────────────────────────────

const without = <T>(o: MapGroup, keys: readonly T[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !(keys as readonly unknown[]).includes(k)));
const GROUP_ONLY = ['who', 'withUnit', 'around', 'among', 'range', 'hpIs', 'maxHpIs', 'nearest', 'nearestToFoes', 'highest', 'lowest', 'atStart', 'sameTitles', 'orStatus', 'spent', 'canAct', 'pairedApart', 'notRangedCavalry', 'specialAtMax', 'charged', 'countAtMost', 'attackSpecial', 'bonusesAtLeast', 'mostBonuses', 'savior', 'notAlly', 'isAlly', 'onlyOne', 'besideOwn', 'apartOwn', 'notRefresher', 'mostHp', 'leastHp', 'mostDamaged', 'orUnit', 'ifNone', 'sameMoveAtMost', 'spread'] as const;

/** Las unidades de un grupo (ver MapGroup para el orden). */
export function groupMembers(match: Match, state: MatchState, actor: MapActor, group: MapGroup): string[] {
  if (group.ifNone && groupMembers(match, state, actor, group.ifNone).length > 0) return [];
  const hero = matchHero(match, actor.unit);
  const own = matchUnit(state, actor.unit);
  const side = group.who === 'allies' ? hero.side : otherSide(hero.side);
  const centers = [...(group.around === 'ally' ? [] : [actor.unit]), ...(group.around && group.around !== 'unit' && actor.ally ? [actor.ally] : [])];
  const filters = without(group, GROUP_ONLY);
  const ownStats = comparedStats(unitStats(match, state, actor.unit), phantomStats(hero.skills));
  // Las Tactic cuentan solo a los que siguen en el tablero (wiki, "Tactic Passive notes").
  const team = livingHeroes(match, state, side);

  const candidates = (group.among ? groupMembers(match, state, actor, group.among) : livingHeroes(match, state, side).map((h) => h.id)).filter((id) => {
    if (id === actor.unit) {
      if (!group.withUnit) return false;
    }
    const other = matchHero(match, id);
    if (group.range !== undefined && other.range !== group.range) return false;
    if (group.hpIs && !compare(matchUnit(state, id).hp, group.hpIs.op, (group.hpIs.ofMax ? hero.maxHp : own.hp) + (group.hpIs.plus ?? 0))) return false;
    if (group.maxHpIs && !compare(other.maxHp, group.maxHpIs.op, hero.maxHp + (group.maxHpIs.plus ?? 0))) return false;
    const u = matchUnit(state, id);
    if (group.sameTitles && id !== actor.unit && !other.unit.origins.some((o) => hero.unit.origins.includes(o)) && !group.orStatus?.some((s) => u.statuses.includes(s))) return false;
    if (group.spent && !u.acted) return false;
    if (group.canAct && u.acted) return false;
    if (group.pairedApart && (!other.partner || other.partner.id === actor.unit)) return false;
    if (group.notRangedCavalry && other.unit.moveType === 'cavalry' && other.range === 2) return false;
    if (group.countAtMost !== undefined && (u.specialCount === null || u.specialCount > group.countAtMost)) return false;
    if (group.attackSpecial && !other.skills.some((s) => s.slot === 'special' && ['offensive', 'before-combat'].includes(s.special.trigger))) return false;
    if (group.specialAtMax && (u.specialCount === null || u.specialCount !== other.maxSpecialCount)) return false;
    if (group.charged !== undefined && (u.specialCount === null || u.specialCount !== (other.maxSpecialCount ?? 0) - group.charged)) return false;
    if (group.bonusesAtLeast !== undefined && orderedStatuses(match, u.statuses, 'bonus').length < group.bonusesAtLeast) return false;
    if (group.savior && !carriesSavior(other)) return false;
    if (group.notAlly && id === actor.ally) return false;
    if (group.isAlly && id !== actor.ally) return false;
    if (group.besideOwn !== undefined && !neighborsOf(match, state, id).allies.some((a) => a.distance <= group.besideOwn!)) return false;
    if (group.apartOwn !== undefined && neighborsOf(match, state, id).allies.some((a) => a.distance <= group.apartOwn!)) return false;
    if (group.notRefresher && isRefresher(match, state, id)) return false;
    return group.sameMoveAtMost === undefined || team.filter((h) => h.unit.moveType === other.unit.moveType).length <= group.sameMoveAtMost;
  });

  const seen = centers.map((center) => {
    const around = new Map(neighborsOf(match, state, center, true).all.map((u) => [u.id!, u]));
    const near = candidates.flatMap((id) => {
      const u = around.get(id);
      return u && matchesFilters(u, filters, ownStats) ? [u] : [];
    });
    if (!group.nearest || near.length === 0) return near;
    const least = Math.min(...near.map((u) => u.distance));
    return near.filter((u) => u.distance === least);
  });
  let members = [...new Set(seen.flat().map((u) => u.id!))];
  if (group.orUnit && members.length === 0) members = [actor.unit];
  if (group.mostHp) {
    const most = Math.max(...members.map((id) => matchUnit(state, id).hp));
    members = members.filter((id) => matchUnit(state, id).hp === most);
    if (members.length > 1) members = [];
  }

  const lostHp = (id: string) => matchHero(match, id).maxHp - matchUnit(state, id).hp;
  const effects = (id: string) => orderedStatuses(match, matchUnit(state, id).statuses, 'bonus').length;
  const toFoe = (id: string) => -Math.min(...neighborsOf(match, state, id).foes.map((u) => u.distance));
  for (const [on, value] of [
    [group.nearestToFoes, toFoe],
    [group.leastHp, (id: string) => -matchUnit(state, id).hp],
    [group.mostDamaged, lostHp],
    [group.mostBonuses, effects],
  ] as const) {
    if (!on || members.length === 0) continue;
    const most = Math.max(...members.map(value));
    members = members.filter((id) => value(id) === most);
  }
  // Sin nadie herido, no hay "el que más daño ha recibido".
  if (group.mostDamaged) members = members.filter((id) => lostHp(id) > 0);
  if (group.mostBonuses) {
    members = members.filter((id) => effects(id) > 0);
    // Si empatan, el que tiene un Bonus de más arriba en la lista del juego; con los mismos Bonus, todos (wiki, "Thief").
    const list = (id: string) => orderedStatuses(match, matchUnit(state, id).statuses, 'bonus').map((s) => String(match.status(s)?.order ?? 999).padStart(3, '0')).join();
    const first = members.map(list).sort()[0];
    members = members.filter((id) => list(id) === first);
  }

  for (const [keys, pick] of [[group.highest, Math.max], [group.lowest, Math.min]] as const) {
    if (!keys || members.length === 0) continue;
    const total = (id: string) => keys.reduce((sum, k) => sum + (group.atStart ? startStat(matchHero(match, id), k) : unitStats(match, state, id)[k]), 0);
    const best = pick(...members.map(total));
    members = members.filter((id) => total(id) === best);
  }
  if (group.onlyOne && members.length > 1) members = [];
  if (group.spread !== undefined) {
    const { spread } = group;
    const around = members.flatMap((id) => neighborsOf(match, state, id).allies.filter((u) => u.distance <= spread).map((u) => u.id!));
    members = [...new Set([...members, ...around])];
  }
  return members;
}

export function targetsOf(match: Match, state: MatchState, actor: MapActor, target: MapTarget): string[] {
  if (target === 'unit') return [actor.unit];
  if (target === 'ally') return actor.ally === undefined ? [] : [actor.ally];
  return groupMembers(match, state, actor, target);
}

// ── Reunir y aplicar ─────────────────────────────────────────────────────

/** Un efecto listo para aplicar: con sus objetivos y sus cantidades. */
export interface ReadyEffect {
  readonly actor: MapActor;
  readonly source: string;
  readonly effect: MapEffect;
  readonly targets: readonly string[];
  readonly amount: number;
  readonly stats: StatValues;
}

/** Bloque que gastó una de sus veces. */
export interface SpentLimit {
  readonly unit: string;
  readonly key: string;
  readonly team: boolean;
}

/**
 * Bloque con límite que da otra acción a la propia unidad: si a la vez se activan varios, solo cuenta uno, y los
 * demás ni gastan su vez ni hacen nada (moments.ts, grantAgain).
 */
export interface Bid {
  readonly effects: readonly ReadyEffect[];
  readonly spent: readonly SpentLimit[];
}

export interface Gathered {
  readonly effects: readonly ReadyEffect[];
  readonly spent: readonly SpentLimit[];
  readonly bids: readonly Bid[];
}

/** Momentos en que varias skills pueden darle a la vez otra acción a quien actúa. */
const BID_MOMENTS: ReadonlySet<MapMoment> = new Set(['after-combat', 'after-acting']);

/**
 * Da otra acción a quien actúa: lo que el bloque hace a la vez (Gravity, quitar Perform a su equipo) y su límite solo
 * cuentan si la acción acaba saliendo de él. Con las de un aliado, las que ceden ante las suyas (Gladsbok).
 */
const isBid = (block: MapBlock, moment: MapMoment): boolean =>
  block.then.some((e) => e.type === 'another-action' && (BID_MOMENTS.has(moment) ? e.target === 'unit' : moment === 'ally-combat' && e.alsoSpent === 'unless-own'));

const settleStats = (stats: CombatStatAmounts, ctx: ConditionContext): StatValues =>
  Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, Math.max(0, evaluateAmount(v, ctx))]));

const usedTimes = (state: MatchState, side: 'blue' | 'red', unit: string, key: string, team: boolean) =>
  (team ? state.sides[side].used : matchUnit(state, unit).used)[key] ?? 0;

/** Turnos que descansa lo que "no vuelve en 2 turnos". El del uso ya cuenta: usado en el 1, vuelve en el 3. */
const REST_TURNS = 2;

/**
 * Apunta un uso. Las claves acaban en "#map" si no vuelven en toda la partida y en
 * "#rest" si descansan: estas guardan los turnos que les quedan, con el de ahora.
 */
export const withUse = (used: Readonly<Record<string, number>>, key: string): Record<string, number> => ({
  ...used,
  [key]: key.endsWith('#rest') ? REST_TURNS : (used[key] ?? 0) + 1,
});

/** Lo que sigue gastado al cambiar de turno. */
export const keptLimits = (used: Readonly<Record<string, number>>): Record<string, number> =>
  Object.fromEntries(Object.entries(used).flatMap(([key, n]) => (key.endsWith('#map') ? [[key, n]] : key.endsWith('#rest') && n > 1 ? [[key, n - 1]] : [])));

/** Los efectos de una unidad en un momento, con el estado de ese momento. */
export function gatherEffects(
  match: Match,
  state: MatchState,
  actor: MapActor,
  moment: MapMoment,
  options: { readonly sources?: readonly MapSource[]; readonly accepts?: (block: MapBlock, source: string) => boolean } = {},
): Gathered {
  const context = lazyContext(match, state, actor);
  const { side } = matchHero(match, actor.unit);
  const effects: ReadyEffect[] = [];
  const spent: SpentLimit[] = [];
  const bids: Bid[] = [];
  for (const source of options.sources ?? mapSources(match, state, actor.unit)) {
    source.effects.forEach((block, i) => {
      if (block.when !== 'on-map' || !block.at.includes(moment) || (options.accepts && !options.accepts(block, source.id))) return;
      const per = block.limit?.per ?? 'turn';
      const key = `${source.id}#${i}${per === 'turn' ? '' : `#${per}`}`;
      const team = block.limit?.team ?? false;
      if (block.limit && usedTimes(state, side, actor.unit, key, team) >= block.limit.times) return;
      if (block.if && !evaluateCondition(block.if, context())) return;
      const ready = block.then.map((effect): ReadyEffect => {
        const target = 'target' in effect ? effect.target : 'to' in effect ? effect.to : 'unit';
        const both = effect.type === 'swap-hp' && actor.ally !== undefined ? [actor.unit, actor.ally] : undefined;
        return {
          actor,
          source: source.id,
          effect,
          targets: both ?? targetsOf(match, state, actor, target),
          amount: 'amount' in effect ? Math.max(0, evaluateAmount(effect.amount, context())) : 'change' in effect ? evaluateAmount(effect.change, context()) : 0,
          stats: effect.type === 'stat-bonus' || effect.type === 'stat-penalty' ? settleStats(effect.stats, context()) : {},
        };
      });
      const uses = block.limit && (!block.limit.ifReached || ready.some((e) => e.targets.length > 0)) ? [{ unit: actor.unit, key, team }] : [];
      if (isBid(block, moment)) {
        bids.push({ effects: ready, spent: uses });
        return;
      }
      spent.push(...uses);
      effects.push(...ready);
    });
  }
  return { effects, spent, bids };
}

/** Lo que cambia en el tablero además de las unidades. */
export interface MapOutcome {
  /** Cómo queda cada unidad a la que le llegó algo. */
  readonly units: Readonly<Record<string, Partial<MatchUnit>>>;
  readonly veins: readonly { readonly unit: string; readonly source: string; readonly vein: string; readonly area: VeinArea; readonly turns: 1 | 2; readonly ally?: string; readonly fell?: Square }[];
  /** Otra acción que alguien da a `target`. */
  readonly again: readonly { readonly unit: string; readonly target: string; readonly source: string; readonly effect: Extract<MapEffect, { type: 'another-action' }> }[];
  readonly renewed: readonly string[];
  readonly ends: readonly ActionEnd[];
  /** Pasan al otro lado de `unit`. */
  readonly across: readonly { readonly unit: string; readonly movers: readonly string[] }[];
  readonly uses: readonly { readonly unit: string; readonly of: 'weapon' | 'special' | 'style' }[];
  /** Quién mueve la zona de captura hacia su equipo. */
  readonly zone: readonly string[];
  /** Quién rompe el hielo del rival, y en cuántas filas o columnas. */
  readonly iceBroken: readonly { readonly unit: string; readonly rowsColumns: number }[];
  /** Acciones que pierde el equipo rival de `unit`. */
  readonly fewer: readonly { readonly unit: string; readonly count: number }[];
}

const kindOf = (match: Match, id: string): StatusData['kind'] | undefined => match.status(id)?.kind;

/** Los estados de una clase, en el orden de la lista del juego (estados.md §6). */
export function orderedStatuses(match: Match, statuses: readonly string[], kind: StatusData['kind']): string[] {
  const place = (id: string) => match.status(id)?.order ?? Infinity;
  return statuses.filter((id) => kindOf(match, id) === kind).sort((a, b) => (place(a) === place(b) ? 0 : place(a) - place(b)));
}

/**
 * Los estados sin los efectos de una clase que se quitan: los `count` primeros, o
 * todos. Las skills con un número fijo (Blue Lion Fang, Pure Atrocity, Unfledged God, el
 * botón de Freyja) son de héroes distintos: no coinciden sobre el mismo rival.
 */
export const withoutEffects = (match: Match, statuses: readonly string[], kind: 'bonus' | 'penalty', count = Infinity): string[] => {
  const gone = new Set(orderedStatuses(match, statuses, kind).slice(0, count));
  // Con Schism se van también los tres Bonus que anula (wiki, "Schism").
  if (gone.has('schism')) for (const s of ['triangle-attack', 'dual-strike', 'pathfinder']) gone.add(s);
  return statuses.filter((s) => !gone.has(s));
};

/** Great Talent con lo que suma una skill: no pasa del máximo de esa skill ni baja el que ya tuviera. */
export function raiseTalent(own: StatValues, stats: StatValues, max: number): StatValues {
  const total: Partial<Record<CombatStatKey, number>> = { ...own };
  for (const k of COMBAT_STAT_KEYS) {
    const now = own[k] ?? 0;
    if (stats[k]) total[k] = Math.max(now, Math.min(max, now + stats[k]));
  }
  return total;
}

/** Los stats en que ese Great Talent puede subir a `target` (`margin`: ver MapOnlyEffect). */
export function talentAllowed(match: Match, state: MatchState, giver: string, target: string, effect: { readonly stats: StatValues; readonly margin?: number }): StatValues {
  const { margin } = effect;
  if (margin === undefined) return effect.stats;
  const from = unitStats(match, state, giver);
  const to = unitStats(match, state, target);
  return Object.fromEntries(Object.entries(effect.stats).filter(([k]) => from[k as CombatStatKey] >= to[k as CombatStatKey] - margin));
}

const highestBonus = (u: MatchUnit): number => Math.max(0, ...Object.values(u.bonuses).map((v) => v ?? 0));

/** Lleva una asistencia que da otra acción (Sing, Dance…). */
export const dances = (match: Match, id: string): boolean =>
  matchHero(match, id).skills.some((s) => s.slot === 'assist' && [s.assistKind].flat().includes('refresh'));

/** Lleva una asistencia que da otra acción o cuenta como si la llevara. */
export const isRefresher = (match: Match, state: MatchState, id: string): boolean =>
  dances(match, id) || propertiesOf(activeProperties(match, state, id), 'refresher').length > 0;

/** Un aliado cercano, o ella misma, no deja que los efectos de los rivales le acaben la acción. */
export const keepsAction = (match: Match, state: MatchState, id: string): boolean =>
  livingHeroes(match, state, matchHero(match, id).side).some((h) =>
    propertiesOf(activeProperties(match, state, h.id), 'keeps-action').some((p) => distance(squareOf(match, state, id), squareOf(match, state, h.id)) <= p.within),
  );

/** El estado que acaba la acción después de los efectos de inicio de turno. */
export const ENDS_ACTION_LATER = 'action-ends-after-start-of-turn';

/** Las inmunidades que la protegen: las suyas y las de los aliados que la alcanzan. */
function immunities(match: Match, state: MatchState, id: string): Extract<MapProperty, { type: 'immune' }>[] {
  const immune = (b: SkillEffectBlock) => b.when === 'always' && b.then.some((p) => p.type === 'immune');
  return livingHeroes(match, state, matchHero(match, id).side)
    .filter((h) => h.skills.some((s) => s.effects.some(immune)))
    .flatMap((h) =>
      propertiesOf(activeProperties(match, state, h.id), 'immune').filter((p) => {
        if (h.id === id) return true;
        if (p.rowsColumns === undefined) return false;
        const [a, b] = [toGrid(squareOf(match, state, h.id)), toGrid(squareOf(match, state, id))];
        return Math.min(Math.abs(a.line - b.line), Math.abs(a.column - b.column)) <= (p.rowsColumns - 1) / 2;
      }),
    );
}

/** No le puede llegar ese estado: es inmune a él, o Firm Canto Curb la protege a ella y a los aliados cercanos. */
export const refusesStatus = (match: Match, state: MatchState, id: string, status: string): boolean =>
  (status === ENDS_ACTION_LATER && keepsAction(match, state, id)) ||
  immunities(match, state, id).some((p) => p.statuses?.includes(status) || (p.penalties && kindOf(match, status) === 'penalty'));

/** No le puede llegar ninguna penalización de stats (Dew Dragonstone). */
export const refusesPenalties = (match: Match, state: MatchState, id: string): boolean => immunities(match, state, id).some((p) => p.penalties);

/** Panic tiene invertidos los bonus de stats de quien lleva esos estados, y Null Panic no se lo quita. */
export const reversedBonuses = (match: Match, statuses: readonly string[]): boolean => panicOutsideCombat(statuses.flatMap((s) => match.status(s) ?? []));

/** Apunta las penalizaciones y los estados que le llegan a quien guarda otros ya gastados (MatchUnit.sinceActing). */
export const received = ({ sinceActing }: { readonly sinceActing?: MatchUnit['sinceActing'] }, penalties: StatValues, statuses: readonly string[] = []): Pick<Partial<MatchUnit>, 'sinceActing'> =>
  sinceActing ? { sinceActing: { penalties: highestStats(sinceActing.penalties, penalties), statuses: [...sinceActing.statuses, ...statuses] } } : {};

/**
 * Aplica a la vez una lista de efectos. Con `hpLast`, el daño y la curación van después de los estados: quien
 * pierde Deep Wounds en ese momento sí se cura (wiki, "Deep Wounds": Odd Recovery sí, Restore+ no).
 * TODO(verificar): que, igual que con False Start, también cuenten Deep Wounds y En Garde si llegan en ese momento.
 * `measured`: el estado con el que Great Talent compara los stats de los dos (al asistir, con las penalizaciones que
 * aún tiene quien asiste).
 */
export function applyMapEffects(match: Match, state: MatchState, effects: readonly ReadyEffect[], hpLast = false, measured: MatchState = state): MapOutcome {
  const units: Record<string, Partial<MatchUnit>> = {};
  const byTarget = new Map<string, ReadyEffect[]>();
  for (const e of effects) for (const id of e.targets) byTarget.set(id, [...(byTarget.get(id) ?? []), e]);

  /** Los HP que recupera de verdad una unidad con estos efectos. */
  const heals = (id: string, { effect, amount }: Pick<ReadyEffect, 'effect' | 'amount'>) =>
    amount + ('belowHalf' in effect && effect.belowHalf ? Math.max(0, matchHero(match, id).maxHp - 2 * matchUnit(state, id).hp) : 0);
  const healed = (id: string) => {
    const u = matchUnit(state, id);
    const sum = (byTarget.get(id) ?? []).reduce((total, e) => total + (e.effect.type === 'heal' ? heals(id, e) : 0), 0);
    return u.statuses.includes('deep-wounds') ? 0 : Math.min(sum, matchHero(match, id).maxHp - u.hp);
  };

  for (const [id, list] of byTarget) {
    const before = matchUnit(state, id);
    if (before.square === null) continue;
    const hero = matchHero(match, id);
    let { statuses, bonuses, penalties, greatTalent } = before;
    let since: Pick<Partial<MatchUnit>, 'sinceActing'> = before;
    const immune = refusesPenalties(match, state, id);
    const reversed = reversedBonuses(match, before.statuses);
    const penalize = (stats: StatValues) => {
      if (immune) return;
      penalties = highestStats(penalties, stats);
      since = received(since, stats);
    };
    let count = 0;
    let hp = 0;
    let heal = 0;
    let damage = 0;
    /** La mayor de las curaciones que no se suman entre sí. */
    let shared = 0;
    const resisted = list.flatMap(({ effect }) => (effect.type === 'resist' ? [effect] : []));
    // Perform no se puede dar a quien lleva Sing o Dance (wiki, "Perform").
    const arrives = (status: string) =>
      !resisted.some((r) => r.statuses?.includes(status) || (r.penalties && kindOf(match, status) === 'penalty')) &&
      !(status === 'perform' && dances(match, id)) &&
      !refusesStatus(match, state, id, status);

    // 1. Lo que se quita o se convierte: solo lo que ya tenía.
    for (const { effect } of list) {
      if (effect.type === 'remove-status') statuses = statuses.filter((s) => s !== effect.status);
      if (effect.type === 'penalties-to-bonuses') {
        bonuses = highestStats(bonuses, before.penalties);
        penalties = {};
      }
      // Los que Panic ya tiene invertidos se quedan como están (wiki, nota "Bonus conversion").
      if (effect.type === 'bonuses-to-penalties' && !reversed) {
        penalize(before.bonuses);
        bonuses = {};
      }
      if (effect.type !== 'neutralize-effects') continue;
      if (effect.only !== 'stats') statuses = withoutEffects(match, statuses, effect.kind, effect.count);
      if (effect.count === undefined && effect.only !== 'statuses') {
        // Con Panic, los bonus de stats son penalizaciones: no se quitan con los Bonus.
        if (effect.kind === 'penalty') penalties = {};
        else if (!reversed) bonuses = {};
      }
    }
    // 2. Lo que llega.
    for (const { actor, effect, amount, stats } of list) {
      switch (effect.type) {
        case 'inflict-status':
          if (!arrives(effect.status)) break;
          if (!statuses.includes(effect.status)) statuses = [...statuses, effect.status];
          since = received(since, {}, [effect.status]);
          break;
        case 'stat-bonus':
          bonuses = highestStats(bonuses, stats);
          break;
        case 'stat-penalty':
          penalize(Object.fromEntries(Object.entries(stats).filter(([k]) => !resisted.some((r) => r.penalties || r.stats?.includes(k as CombatStatKey)))));
          break;
        case 'penalize-highest': {
          if (resisted.some((r) => r.penalties)) break;
          const own = unitStats(match, state, id);
          const worth = (k: CombatStatKey) => own[k] - (k === 'atk' ? 15 : 0);
          const limit = [...COMBAT_STAT_KEYS].map(worth).sort((a, b) => b - a)[(effect.count ?? 1) - 1]!;
          // TODO(verificar): si dos stats empatan en el último puesto, aquí bajan los dos.
          penalize(Object.fromEntries(COMBAT_STAT_KEYS.filter((k) => worth(k) >= limit).map((k) => [k, effect.amount])));
          break;
        }
        case 'special-count':
          count += amount;
          break;
        case 'heal':
          heal += heals(id, { effect, amount });
          break;
        case 'damage':
          damage += amount;
          break;
        case 'heal-share': {
          const other = id === actor.unit ? actor.ally : actor.unit;
          const share = other === undefined ? 0 : Math.trunc((healed(other) * effect.percent) / 100);
          if (share >= 0 && before.statuses.includes('deep-wounds')) break;
          if (effect.highest) shared = Math.max(shared, share);
          else hp += share;
          break;
        }
        case 'swap-hp': {
          const gain = matchUnit(state, id === actor.unit ? actor.ally! : actor.unit).hp - before.hp;
          // Con Deep Wounds no sube, pero el otro baja igual (wiki, nota de Reciprocal Aid).
          if (gain < 0 || !before.statuses.includes('deep-wounds')) hp += gain;
          break;
        }
        case 'raise-bonuses':
          bonuses = highestStats(bonuses, Object.fromEntries(COMBAT_STAT_KEYS.flatMap((k) => (before.bonuses[k] ? [[k, Math.min(effect.max, before.bonuses[k] + effect.amount)]] : []))));
          break;
        case 'spread-highest-bonus': {
          const most = highestBonus(before);
          if (most > 0) bonuses = highestStats(bonuses, { atk: most, spd: most, def: most, res: most });
          break;
        }
        case 'share-bonuses': {
          const from = targetsOf(match, state, actor, effect.from).filter((other) => other !== id);
          const shared = from.flatMap((other) => orderedStatuses(match, matchUnit(state, other).statuses, effect.kind ?? 'bonus'));
          const given = shared.filter((s) => arrives(s) && !effect.except?.includes(s));
          statuses = [...new Set([...statuses, ...given])];
          since = received(since, {}, given);
          if (effect.stats) {
            for (const other of from.map((o) => matchUnit(state, o))) {
              if (effect.kind === 'penalty') penalize(other.penalties);
              else if (!reversedBonuses(match, other.statuses)) bonuses = highestStats(bonuses, other.bonuses);
            }
          }
          break;
        }
        case 'great-talent': {
          greatTalent = raiseTalent(greatTalent, talentAllowed(match, measured, actor.unit, id, effect), effect.max);
          break;
        }
      }
    }
    const held = hpLast ? statuses : before.statuses;
    // En Garde anula el daño fuera de combate, menos el de los Specials de área (wiki, "En Garde").
    hp += shared + (held.includes('deep-wounds') ? 0 : heal) - (held.includes('en-garde') ? 0 : damage);
    const max = hero.maxSpecialCount;
    units[id] = {
      statuses,
      bonuses,
      penalties,
      ...(since.sinceActing ? { sinceActing: since.sinceActing } : {}),
      greatTalent,
      hp: applyAfterCombat(before.hp, hero.maxHp, hp),
      ...(max === null || count === 0 ? {} : { specialCount: Math.min(max, Math.max(0, (before.specialCount ?? max) + count)) }),
    };
  }

  const pick = <T extends MapEffect['type']>(type: T) =>
    effects.flatMap((e) => (e.effect.type === type ? [{ ...e, effect: e.effect as Extract<MapEffect, { type: T }> }] : []));
  return {
    units,
    veins: pick('divine-vein').map(({ actor, effect, source }) => ({ unit: actor.unit, source, vein: effect.vein, area: effect.area, turns: effect.turns, ...(actor.ally === undefined ? {} : { ally: actor.ally }), ...(actor.fell ? { fell: actor.fell.square } : {}) })),
    again: pick('another-action').flatMap(({ actor, effect, targets, source }) => targets.map((target) => ({ unit: actor.unit, target, source, effect }))),
    renewed: pick('renew-canto').flatMap((e) => e.targets),
    ends: pick('end-action').flatMap((e) => e.targets.map((unit) => ({ unit, orStatus: e.effect.orStatus, by: e.source }))),
    across: pick('across').map((e) => ({ unit: e.actor.unit, movers: e.targets })),
    uses: pick('renew-uses').flatMap((e) => e.targets.map((unit) => ({ unit, of: e.effect.of }))),
    zone: pick('shift-zone').map((e) => e.actor.unit),
    iceBroken: pick('break-ice').map((e) => ({ unit: e.actor.unit, rowsColumns: e.effect.rowsColumns })),
    fewer: pick('fewer-actions').map((e) => ({ unit: e.actor.unit, count: e.effect.count })),
  };
}
