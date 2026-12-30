/**
 * Los momentos del mapa: aplica los efectos de mapa de las unidades (effects.ts)
 * al estado de la partida. Aquí están el inicio de turno, lo de después de
 * actuar, las asistencias, los botones y las Divine Veins; cuándo toca cada uno lo
 * decide match.ts. Reglas y fuentes en docs/mecanicas/mapa.md §7, §8 y §11.
 */
import { evaluateCondition } from '../skills/conditions';
import type { StatusData } from '../types';
import { ALL_SQUARES, TEAM_SIDES, distance, fromGrid, tileAt, toGrid, type Square, type TeamSide } from './board';
import { ENDS_ACTION_LATER, applyMapEffects, gatherEffects, groupMembers, keepsAction, mapSources, propertiesOf, received, refusesStatus, unitContext, withUse, type Bid, type MapActor, type MapOutcome, type MapSource, type ReadyEffect, type SpentLimit } from './effects';
import type { MapBlock, MapEffect, MapMoment, VeinArea } from './format';
import type { MatchEvent } from './match';
import { propertiesAt, standsOn, styleOf } from './mobility';
import { neighborsOf } from './situation';
import { ICE_VEINS, isAlive, livingHeroes, matchBoard, matchHero, matchUnit, otherSide, squareOf, type ActionEnd, type AgainOffer, type Match, type MatchSide, type MatchState, type MatchUnit, type Vein } from './state';

/** Copia de trabajo de un paso: el estado va cambiando por piezas enteras. */
export interface Draft {
  state: MatchState;
  readonly events: MatchEvent[];
}

export const setUnit = (d: Draft, id: string, change: Partial<MatchUnit>): void => {
  d.state = { ...d.state, units: { ...d.state.units, [id]: { ...matchUnit(d.state, id), ...change } } };
};

export const setSide = (d: Draft, side: TeamSide, change: Partial<MatchSide>): void => {
  d.state = { ...d.state, sides: { ...d.state.sides, [side]: { ...d.state.sides[side], ...change } } };
};

/** Los estados de una unidad sin los de esa clase. */
export const without = (match: Match, statuses: readonly string[], kind: StatusData['kind']): string[] =>
  statuses.filter((id) => match.status(id)?.kind !== kind);

// ── Límites ──────────────────────────────────────────────────────────────

/** Veces por turno que ese efecto ya dio otra acción. */
export const againKey = (source: string, rest = false, apart = false): string => `${source}#again${apart ? '#apart' : ''}${rest ? '#rest' : ''}`;

function spend(match: Match, d: Draft, spent: readonly SpentLimit[]): void {
  for (const { unit, key, team } of spent) {
    const { side } = matchHero(match, unit);
    const used = team ? d.state.sides[side].used : matchUnit(d.state, unit).used;
    const next = withUse(used, key);
    if (team) setSide(d, side, { used: next });
    else setUnit(d, unit, { used: next });
  }
}

// ── Otra acción ──────────────────────────────────────────────────────────

/** Lo que dice de sí un efecto de "otra acción". */
export const againTerms = ({ times, rest, team, priority, alsoSpent, apart, slows }: Pick<Extract<MapEffect, { type: 'another-action' }>, 'times' | 'rest' | 'team' | 'priority' | 'alsoSpent' | 'apart' | 'slows'>) => ({
  times: times ?? 1,
  rest: rest ?? false,
  team: team ?? false,
  priority: priority ?? false,
  alsoSpent: alsoSpent === true,
  outside: alsoSpent === 'unless-own',
  apart: apart ?? false,
  slows: slows ?? false,
});

/**
 * Emblem Edelgard anula las demás skills que le dan otra acción después del
 * combate o de actuar; no las de su Special ni las de los estados.
 */
export function refusesAgain(match: Match, state: MatchState, id: string, source: string): boolean {
  const own = propertiesAt(match, state, id).filter((p) => p.property.type === 'only-this-again');
  if (own.length === 0 || own.some((p) => p.source === source)) return false;
  return match.status(source) === undefined && !matchHero(match, id).skills.some((s) => s.id === source && s.slot === 'special');
}

export function againLeft(match: Match, state: MatchState, unit: string, offer: AgainOffer): boolean {
  const { used } = offer.team ? state.sides[matchHero(match, unit).side] : matchUnit(state, unit);
  return (used[againKey(offer.source, offer.rest, offer.apart)] ?? 0) < offer.times;
}

/**
 * La unidad vuelve a poder actuar. Para las skills sigue contando como que ya
 * actuó en este turno (wiki, "Jam Session": "acted at least once").
 */
export function actAgain(d: Draft, id: string, by: string): void {
  setUnit(d, id, { acted: false });
  d.events.push({ type: 'again', unit: id, by });
}

/** Su Special, si es de los que actúan después del combate y da otra acción (Galeforce, Requiem Dance). */
export function specialGivingActions(match: Match, id: string): string | null {
  const special = matchHero(match, id).skills.find((s) => s.slot === 'special');
  if (special?.slot !== 'special' || special.special.trigger !== 'after-combat') return null;
  return special.effects.some((b) => b.then.some((e) => e.type === 'another-action')) ? special.id : null;
}

/**
 * De todas las "otra acción" que se activaron a la vez para una unidad, da una, con lo que haga a la vez:
 * primero Share Spoils, luego las skills con prioridad (Time and Light), las demás
 * skills, las del Special, las de un aliado y al final Perform (wiki, plantilla "Galeforce notes"). Devuelve si pudo.
 */
export function grantAgain(match: Match, d: Draft, id: string, offers: readonly AgainOffer[]): boolean {
  const ready = offers.filter((o) => againLeft(match, d.state, id, o));
  if (ready.length === 0 || !isAlive(d.state, id)) return false;
  const special = matchHero(match, id).skills.find((s) => s.slot === 'special')?.id;
  // Una skill de la propia unidad va antes que las que ceden ante ella (Gladsbok).
  const own = (o: AgainOffer) => matchHero(match, id).skills.some((s) => s.id === o.source);
  // Entre Share Spoils y Share Spoils+, el primero de la lista del juego: no tiene límite en el equipo.
  const status = (o: AgainOffer) => (match.status(o.source)?.order ?? 999) / 1000;
  const rank = (o: AgainOffer) => (o.priority ? status(o) : o.source === 'perform' ? 5 : o.outside ? 4 : o.source === special ? 3 : 2);
  const chosen = [...ready].sort((a, b) => rank(a) - rank(b))[0]!;
  const counted = ready.filter((o) => o === chosen || o.alsoSpent || (o.outside && !own(chosen)));
  for (const o of counted) spend(match, d, [{ unit: id, key: againKey(o.source, o.rest, o.apart), team: o.team }]);
  // Galeforce y los que son como él: su contador vuelve al máximo solo si la acción la da el Special.
  const giver = chosen.by ?? id;
  if (specialGivingActions(match, giver) === chosen.source) setUnit(d, giver, { specialCount: matchHero(match, giver).maxSpecialCount });
  for (const { rider } of counted) {
    if (!rider) continue;
    const outcome = applyMapEffects(match, d.state, rider.effects);
    spend(match, d, rider.spent);
    commit(d, rider.moment, outcome);
    for (const unit of outcome.renewed) setUnit(d, unit, { cantoUsed: false });
  }
  if (chosen.slows && !refusesStatus(match, d.state, id, 'gravity')) {
    const u = matchUnit(d.state, id);
    setUnit(d, id, { statuses: [...new Set([...u.statuses, 'gravity'])], ...received(u, {}, ['gravity']) });
  }
  actAgain(d, id, chosen.source);
  return true;
}

// ── Divine Veins ─────────────────────────────────────────────────────────

/** Daño al empezar el turno a los rivales de quien la puso (mapa.md §7). */
const VEIN_DAMAGE: Readonly<Record<string, number>> = { 'divine-vein-flame': 7, 'divine-vein-hell': 10 };

export interface VeinPlaced {
  readonly unit: string;
  /** Skill, estado o botón que la pone. */
  readonly source: string;
  readonly vein: string;
  readonly area: VeinArea;
  /** El otro de la asistencia, o el que cayó, con la casilla que tenía. */
  readonly ally?: string;
  readonly fell?: Square;
  readonly turns: 1 | 2;
  /** Casilla del objetivo del combate, para las que se ponen a su alrededor. */
  readonly target?: Square;
}

function veinSquares(match: Match, state: MatchState, { unit: id, area, target, ally, fell }: VeinPlaced): Square[] {
  const unit = squareOf(match, state, id);
  if ('rowsColumns' in area) {
    const half = (area.rowsColumns - 1) / 2;
    const from = toGrid(unit);
    return ALL_SQUARES.filter((s) => Math.min(Math.abs(toGrid(s).line - from.line), Math.abs(toGrid(s).column - from.column)) <= half);
  }
  if ('ring' in area) {
    // TODO(verificar): sin aliado objetivo cerca, aquí se pone solo alrededor de la unidad.
    const centers = [unit, ...groupMembers(match, state, { unit: id }, area.allies).map((a) => squareOf(match, state, a))];
    return ALL_SQUARES.filter((s) => Math.min(...centers.map((c) => distance(c, s))) === area.ring);
  }
  if ('diagonals' in area) {
    if (target === undefined) return [];
    const from = toGrid(target);
    return ALL_SQUARES.filter((s) => s === target || (Math.abs(toGrid(s).line - from.line) === 1 && Math.abs(toGrid(s).column - from.column) === 1));
  }
  if ('closestFoes' in area) {
    const group = { who: 'foes', nearest: true, ...(area.lowest ? { lowest: area.lowest } : {}) } as const;
    const foes = groupMembers(match, state, { unit: id }, group).map((foe) => squareOf(match, state, foe));
    return ALL_SQUARES.filter((s) => foes.some((foe) => distance(foe, s) <= area.closestFoes && distance(foe, s) >= (area.from ?? 0)));
  }
  if ('square' in area) {
    const middle = area.around === 'target' ? target : unit;
    if (middle === undefined) return [];
    const from = toGrid(middle);
    return ALL_SQUARES.filter((s) => Math.max(Math.abs(toGrid(s).line - from.line), Math.abs(toGrid(s).column - from.column)) <= (area.square - 1) / 2);
  }
  if ('line' in area) {
    if (target === undefined) return [];
    const from = toGrid(unit);
    const to = toGrid(target);
    const half = (area.line - 1) / 2;
    // Si el ataque no es recto, la fila va en diagonal, mirando hacia donde se atacó (wiki, "Flared Mirror" y
    // "Blazing Lion"; visto en el juego). También si no es una diagonal exacta (confirmado jugando).
    const behind = { x: Math.sign(to.column - from.column), y: Math.sign(to.line - from.line) };
    const along = { x: -behind.y, y: behind.x };
    return Array.from({ length: area.rows ?? 1 }, (_, row) => row).flatMap((row) =>
      Array.from({ length: area.line }, (_, i) => i - half).flatMap(
        (k) => fromGrid(to.column + k * along.x + row * behind.x, to.line + k * along.y + row * behind.y) ?? [],
      ),
    );
  }
  const center = area.around === 'target' ? target : area.around === 'ally' ? (fell ?? (ally === undefined ? undefined : squareOf(match, state, ally))) : unit;
  if (center === undefined) return [];
  return ALL_SQUARES.filter((s) => distance(center, s) <= area.within && distance(center, s) >= (area.from ?? 0));
}

/**
 * Pone a la vez unas Divine Veins. Una nueva sustituye a la que hubiera; si dos
 * skills ponen a la vez dos distintas en la misma casilla, no queda ninguna, aunque
 * sean del mismo equipo. Dos iguales del mismo equipo no se borran; de equipos
 * distintos, sí (docs/mecanicas/mapa.md §7). El hielo no se pone donde haya un rival ni
 * en un muro, y las demás de su misma skill no lo tapan (Emblem Corrin). Ninguna se
 * pone en un muro que no se rompe.
 */
export function placeVeins(match: Match, d: Draft, placed: readonly VeinPlaced[]): void {
  if (placed.length === 0) return;
  const fresh = new Map<Square, Vein | null>();
  /** Dónde ha puesto hielo cada skill de cada unidad. */
  const iced = new Set<string>();
  const board = matchBoard(match, d.state);
  const isIce = (p: VeinPlaced) => ICE_VEINS.has(p.vein);
  for (const p of [...placed.filter(isIce), ...placed.filter((v) => !isIce(v))]) {
    const { side } = matchHero(match, p.unit);
    const foes = new Set(livingHeroes(match, d.state, otherSide(side)).map((h) => squareOf(match, d.state, h.id)));
    const squares = veinSquares(match, d.state, p).filter((s) => {
      const { terrain, hits } = tileAt(board, s);
      if (terrain === 'outside' || (terrain === 'wall' && hits === undefined)) return false;
      return !isIce(p) || (!foes.has(s) && terrain !== 'wall');
    });
    for (const s of squares) {
      const own = `${p.unit} ${p.source} ${s}`;
      if (isIce(p)) iced.add(own);
      else if (iced.has(own)) continue;
      const until = d.state.turn + p.turns - 1;
      const other = fresh.get(s);
      const same = other && other.status === p.vein && other.side === side;
      fresh.set(s, other === undefined ? { status: p.vein, side, until } : same ? { ...other, until: Math.max(until, other.until) } : null);
    }
    d.events.push({ type: 'veins', unit: p.unit, vein: p.vein, squares });
  }
  const veins: Partial<Record<Square, Vein>> = { ...d.state.veins };
  for (const [s, vein] of fresh) {
    if (vein) veins[s] = vein;
    else delete veins[s];
  }
  d.state = { ...d.state, veins };
}

// ── Un momento ───────────────────────────────────────────────────────────

interface MomentActor extends MapActor {
  readonly accepts?: (block: MapBlock, source: string) => boolean;
  /** Efectos de un botón, en lugar de los de sus skills y estados. */
  readonly sources?: readonly MapSource[];
}

/** Lo que cambió en cada unidad, para el registro. */
function commit(d: Draft, moment: MapMoment, outcome: MapOutcome): void {
  const changes: { unit: string; before: MatchUnit; after: MatchUnit }[] = [];
  for (const [id, change] of Object.entries(outcome.units)) {
    const before = matchUnit(d.state, id);
    setUnit(d, id, change);
    const after = matchUnit(d.state, id);
    if (Object.keys(change).some((k) => JSON.stringify(before[k as keyof MatchUnit]) !== JSON.stringify(after[k as keyof MatchUnit]))) {
      changes.push({ unit: id, before, after });
    }
  }
  if (changes.length > 0) d.events.push({ type: 'effects', moment, changes });
}

/** Momentos en que el daño y la curación van después de los estados (applyMapEffects). */
const HP_LAST_MOMENTS: ReadonlySet<MapMoment> = new Set(['start-of-turn', 'start-of-phase', 'after-start-of-turn', 'after-start-veins', 'button']);

/** Momentos en que 'guards-bonuses' protege los Bonus: el inicio de turno y los botones de los rivales. */
const GUARDED_MOMENTS: ReadonlySet<MapMoment> = new Set(['start-of-turn', 'start-of-phase', 'after-start-of-turn', 'after-start-veins', 'button']);

/** Ella, o un aliado a su lado, protege los Bonus de esa unidad. */
const guardsBonuses = (match: Match, state: MatchState, id: string): boolean =>
  livingHeroes(match, state, matchHero(match, id).side).some((h) =>
    propertiesOf(propertiesAt(match, state, h.id), 'guards-bonuses').some((p) => distance(squareOf(match, state, id), squareOf(match, state, h.id)) <= p.within),
  );

/**
 * Los efectos sin lo que no puede quitar un rival a quien tiene los Bonus protegidos.
 * TODO(verificar): convertirlos en penalizaciones (Sun Sword) no es "anularlos", así que aquí sigue valiendo.
 */
const guarded = (match: Match, state: MatchState, effects: readonly ReadyEffect[]): ReadyEffect[] =>
  effects.map((e) => {
    if (e.effect.type !== 'neutralize-effects' || e.effect.kind !== 'bonus') return e;
    const { side } = matchHero(match, e.actor.unit);
    return { ...e, targets: e.targets.filter((id) => !isAlive(state, id) || matchHero(match, id).side === side || !guardsBonuses(match, state, id)) };
  });

/**
 * Reúne y aplica a la vez lo de ese momento para esas unidades; las "otra acción"
 * las reparte quien llama. `between` cambia el estado con las cantidades ya calculadas.
 */
export function runMoment(match: Match, d: Draft, actors: readonly MomentActor[], moments: readonly MapMoment[], extra: readonly ReadyEffect[] = [], between?: () => void): MapOutcome & { readonly bids: readonly Bid[] } {
  const gathered = actors.flatMap(({ accepts, sources, ...actor }) =>
    moments.map((moment) => gatherEffects(match, d.state, actor, moment, { ...(accepts ? { accepts } : {}), ...(sources ? { sources } : {}) })),
  );
  const effects = gathered.flatMap((g) => g.effects);
  const ready = moments.some((m) => GUARDED_MOMENTS.has(m)) ? guarded(match, d.state, effects) : effects;
  const measured = d.state;
  between?.();
  const outcome = applyMapEffects(match, d.state, [...extra, ...ready], moments.some((m) => HP_LAST_MOMENTS.has(m)), measured);
  spend(match, d, gathered.flatMap((g) => g.spent));
  commit(d, moments[0]!, outcome);
  for (const id of outcome.renewed) setUnit(d, id, { cantoUsed: false });
  endActions(match, d, outcome.ends);
  for (const { unit, of } of outcome.uses) renewUses(match, d, unit, of);
  for (const { unit, movers } of outcome.across) goAcross(match, d, unit, movers);
  for (const { unit, rowsColumns } of outcome.iceBroken) breakIce(match, d, unit, rowsColumns);
  for (const { unit, count } of outcome.fewer) {
    const side = otherSide(matchHero(match, unit).side);
    setSide(d, side, { actionsLeft: Math.max(0, d.state.sides[side].actionsLeft - count) });
  }
  // Si los dos capitanes la mueven a la vez, se queda en su sitio (wiki, "Earth Rendering").
  const shift = outcome.zone.reduce((sum, unit) => sum + (matchHero(match, unit).side === 'blue' ? 1 : -1), 0);
  if (shift !== 0) {
    d.state = { ...d.state, zone: d.state.zone + shift };
    d.events.push({ type: 'zone-moved', lines: shift });
  }
  return { ...outcome, bids: gathered.flatMap((g) => g.bids) };
}

export function endActions(match: Match, d: Draft, ends: readonly ActionEnd[]): void {
  for (const { unit, orStatus, by } of ends) {
    if (!isAlive(d.state, unit) || keepsAction(match, d.state, unit)) continue;
    // El estado que se la acaba se gasta con ella: dura "hasta su próxima acción" (wiki).
    // TODO(verificar): si, como al actuar, se le van a la vez las demás penalizaciones; aquí siguen.
    if (by === ENDS_ACTION_LATER) setUnit(d, unit, { statuses: matchUnit(d.state, unit).statuses.filter((s) => s !== by) });
    const u = matchUnit(d.state, unit);
    if (!u.acted) setUnit(d, unit, { acted: true });
    else if (orStatus !== undefined && !refusesStatus(match, d.state, unit, orStatus)) setUnit(d, unit, { statuses: [...new Set([...u.statuses, orStatus])], ...received(u, {}, [orStatus]) });
  }
}

/** Quita la Divine Vein que su equipo tenga en la casilla de esa unidad. */
export function clearVein(match: Match, d: Draft, unit: string): void {
  if (!isAlive(d.state, unit)) return;
  const { [squareOf(match, d.state, unit)]: own, ...veins } = d.state.veins;
  if (own?.side === matchHero(match, unit).side) d.state = { ...d.state, veins };
}

/** Quita el hielo que puso el otro equipo en las N filas o N columnas centradas en `unit`. */
function breakIce(match: Match, d: Draft, unit: string, rowsColumns: number): void {
  const from = toGrid(squareOf(match, d.state, unit));
  const { side } = matchHero(match, unit);
  const melts = ([square, vein]: [string, Vein]) => {
    const at = toGrid(square as Square);
    return vein.side !== side && ICE_VEINS.has(vein.status) && Math.min(Math.abs(at.line - from.line), Math.abs(at.column - from.column)) <= (rowsColumns - 1) / 2;
  };
  d.state = { ...d.state, veins: Object.fromEntries((Object.entries(d.state.veins) as [string, Vein][]).filter((e) => !melts(e))) };
}

/** Los usos gastados de su arma exclusiva, del Style de esa arma o de su Special vuelven a estar disponibles. */
function renewUses(match: Match, d: Draft, id: string, of: 'weapon' | 'special' | 'style'): void {
  const { side, skills } = matchHero(match, id);
  const { id: skill, exclusive } = skills.find((s) => s.slot === (of === 'special' ? 'special' : 'weapon')) ?? {};
  if (skill === undefined || (of !== 'special' && !exclusive)) return;
  if (of === 'style') setUnit(d, id, { styleFrom: d.state.turn });
  // Del Style, solo las veces que comparte con la "otra acción" de su skill.
  const fresh = (used: Readonly<Record<string, number>>) =>
    Object.fromEntries(Object.entries(used).filter(([key]) => (of === 'style' ? key !== againKey(skill) : !key.startsWith(`${skill}#`))));
  setUnit(d, id, { used: fresh(matchUnit(d.state, id).used) });
  if (of !== 'style') setSide(d, side, { used: fresh(d.state.sides[side].used) });
}

/** La casilla del otro lado de `unit` para quien está a su lado; null si no cabe o está ocupada. */
function squareAcross(match: Match, state: MatchState, unit: string, id: string): Square | null {
  const center = toGrid(squareOf(match, state, unit));
  const from = squareOf(match, state, id);
  const at = toGrid(from);
  const to = fromGrid(2 * center.column - at.column, 2 * center.line - at.line);
  return to === undefined || distance(from, squareOf(match, state, unit)) !== 1 || !standsOn(match, state, id, to) ? null : to;
}

/**
 * Los que están al lado de `unit` pasan a la vez a la casilla opuesta. Quien no
 * cabe se queda; con un aliado a cada lado, los dos (confirmado jugando).
 */
function goAcross(match: Match, d: Draft, unit: string, movers: readonly string[]): void {
  const { state } = d;
  for (const id of movers) {
    const to = squareAcross(match, state, unit, id);
    if (to === null) continue;
    setUnit(d, id, { square: to });
    d.events.push({ type: 'moved', unit: id, from: squareOf(match, state, id), to, cause: 'button' });
  }
}

export const offersFor = (outcome: MapOutcome & { readonly bids?: readonly Bid[] }, id: string, moment?: MapMoment): AgainOffer[] => [
  ...outcome.again.filter((a) => a.target === id).map(({ unit, source, effect }) => ({ by: unit, source, ...againTerms(effect) })),
  ...(moment === undefined ? [] : (outcome.bids ?? [])).flatMap(({ effects, spent }) => {
    const again = effects.find((e) => e.effect.type === 'another-action' && e.targets.includes(id));
    if (again?.effect.type !== 'another-action') return [];
    return [{ by: again.actor.unit, source: again.source, ...againTerms(again.effect), rider: { moment, effects: effects.filter((e) => e !== again), spent } }];
  }),
];

// ── Inicio de turno ──────────────────────────────────────────────────────

/** Bestias: se transforman si no tienen aliados al lado o solo bestias y dragones (wiki, "Beast"). */
function transformBeasts(match: Match, d: Draft, phase?: TeamSide): void {
  const next = new Map<string, boolean>();
  for (const hero of match.heroes.values()) {
    if (phase !== undefined && hero.side !== phase) continue;
    if (!isAlive(d.state, hero.id) || !hero.hasWeapon || !hero.unit.weaponType.endsWith('beast')) continue;
    const beside = neighborsOf(match, d.state, hero.id).allies.filter((u) => u.distance === 1);
    const properties = propertiesAt(match, d.state, hero.id);
    const alone = propertiesOf(properties, 'own-transform').length === 0 && beside.every((u) => /(beast|breath)$/.test(u.weaponType ?? ''));
    next.set(hero.id, alone || propertiesOf(properties, 'transforms').length > 0);
  }
  for (const [id, transformed] of next) {
    const { flags } = matchUnit(d.state, id);
    if (flags.includes('transformed') !== transformed) {
      setUnit(d, id, { flags: transformed ? [...flags, 'transformed'] : flags.filter((f) => f !== 'transformed') });
    }
  }
}

/** Daño de las Divine Veins a los rivales que empiezan el turno en ellas. */
const veinDamage = (match: Match, state: MatchState): ReadyEffect[] =>
  TEAM_SIDES.flatMap((side) =>
    livingHeroes(match, state, side).flatMap((hero): ReadyEffect[] => {
      const vein = state.veins[squareOf(match, state, hero.id)];
      const amount = vein && vein.side !== side ? VEIN_DAMAGE[vein.status] : undefined;
      if (!vein || amount === undefined) return [];
      return [{ actor: { unit: hero.id }, source: vein.status, effect: { type: 'damage', target: 'unit', amount }, targets: [hero.id], amount, stats: {} }];
    }),
  );

/** Los efectos de inicio de turno de una unidad, solo con los que pasan el filtro; los de inicio de fase siguen todos. */
const startSources = (match: Match, state: MatchState, unit: string, keeps: (e: MapEffect) => boolean, phase = true): MapSource[] =>
  mapSources(match, state, unit).map((source) => ({
    ...source,
    // Los bloques se quedan en su sitio: su número forma parte de la clave de sus límites (gatherEffects).
    effects: source.effects.map((b) => {
      if (b.when !== 'on-map' || (phase && b.at.includes('start-of-phase'))) return b;
      const { limit, ...rest } = b;
      const then = b.at.includes('start-of-phase') ? [] : b.then.filter(keeps);
      return { ...rest, ...(limit && then.length > 0 ? { limit } : {}), then };
    }),
  }));

const isHpEffect = (e: MapEffect): boolean => e.type === 'damage' || e.type === 'heal' || e.type === 'heal-share';

/**
 * Lo que pasa al empezar el turno. En Summoner Duels las dos fases son una: los
 * efectos de los dos equipos actúan a la vez, y después las Divine Veins de los dos. Lo que
 * va "después de los efectos de inicio de turno" y mira esas Divine Veins (The Human Heart), al final.
 *
 * `phase`, para los modos con fases separadas: solo empieza el turno de ese equipo, y del otro
 * actúa nada más lo de "al inicio de la fase del jugador o enemiga" (mapa.md §8).
 */
export function startOfTurn(match: Match, d: Draft, phase?: TeamSide): void {
  transformBeasts(match, d, phase);
  const alive = TEAM_SIDES.flatMap((side) => livingHeroes(match, d.state, side).map((h) => h.id));
  // False Start no frena lo de "al inicio de la fase del jugador o enemiga".
  const stopped = (state: MatchState, unit: string) => propertiesOf(propertiesAt(match, state, unit), 'no-start-of-turn').length > 0;
  const waits = (unit: string) => phase !== undefined && matchHero(match, unit).side !== phase;
  const actors = (state: MatchState): MomentActor[] =>
    alive.map((unit) => ({ unit, ...(waits(unit) || stopped(state, unit) ? { accepts: (b: MapBlock) => b.at.includes('start-of-phase') } : {}) }));
  const damage = veinDamage(match, d.state).filter((e) => !waits(e.actor.unit));
  const veins: Partial<Record<Square, Vein>> = {};
  for (const [square, vein] of Object.entries(d.state.veins) as [Square, Vein][]) if (vein.until >= d.state.turn) veins[square] = vein;
  d.state = { ...d.state, veins };
  // Si False Start le llega en este mismo momento, solo frena su daño, su curación y sus Divine Veins; si se le
  // va, su daño y su curación actúan después (wiki, "False Start"). Se mira primero cómo quedaría cada una.
  const then = d.state;
  const trial: Draft = { state: then, events: [] };
  runMoment(match, trial, actors(then), ['start-of-turn', 'start-of-phase'], damage);
  const changed = alive.filter((unit) => !waits(unit) && stopped(then, unit) !== stopped(trial.state, unit));
  const late = actors(then).map((a) => (changed.includes(a.unit) && !stopped(then, a.unit) ? { ...a, sources: startSources(match, then, a.unit, (e) => !isHpEffect(e) && e.type !== 'divine-vein') } : a));
  const first = runMoment(match, d, late, ['start-of-turn', 'start-of-phase'], damage);
  const freed = changed.filter((unit) => stopped(then, unit) && !stopped(d.state, unit));
  if (freed.length > 0) runMoment(match, d, freed.map((unit) => ({ unit, sources: startSources(match, d.state, unit, isHpEffect, false) })), ['start-of-turn']);
  // False Start tampoco frena lo que acaba una acción después de los efectos de inicio de turno (wiki, nota "EndAction").
  // TODO(verificar): si frena lo demás de ese momento (Divine Strength, Sun Sword…); aquí sí.
  const ending = actors(d.state).map((a) => (a.accepts && !waits(a.unit) ? { ...a, accepts: (b: MapBlock) => a.accepts!(b, '') || b.then.some((e) => e.type === 'end-action') } : a));
  const second = runMoment(match, d, ending, ['after-start-of-turn']);
  placeVeins(match, d, [...first.veins, ...second.veins]);
  placeVeins(match, d, runMoment(match, d, actors(d.state), ['after-start-veins']).veins);
}

/** La "otra acción" que un momento da a los demás; quien actúa la recibe en su propio paso. */
export function grantOthers(match: Match, d: Draft, outcome: MapOutcome, except: readonly string[]): void {
  for (const id of new Set(outcome.again.map((a) => a.target))) {
    if (except.includes(id) || !matchUnit(d.state, id).acted) continue;
    // Emblem Edelgard anula las suyas de después de su combate, no la que le da otra unidad (Requiem Dance).
    grantAgain(match, d, id, offersFor(outcome, id).filter((o) => o.by !== id || !refusesAgain(match, d.state, id, o.source)));
  }
}

/**
 * Lo que hacen las skills de los demás de su equipo cuando un aliado acaba de
 * combatir, de asistir o su acción. `then`: el estado en que lo hizo, para medir las distancias.
 */
export function alliesReact(match: Match, d: Draft, id: string, moment: 'ally-combat' | 'ally-assist' | 'ally-acted', then: MatchState, accepts: (block: MapBlock) => boolean = () => true): MapOutcome | null {
  if (!isAlive(d.state, id)) return null;
  const others = livingHeroes(match, d.state, matchHero(match, id).side).filter((h) => h.id !== id);
  const near = (unit: string, block: MapBlock) => !block.by || block.by.some((group) => groupMembers(match, then, { unit }, group).includes(id));
  const outcome = runMoment(match, d, others.map(({ id: unit }) => ({ unit, ally: id, accepts: (b: MapBlock) => accepts(b) && near(unit, b) })), [moment]);
  placeVeins(match, d, outcome.veins);
  grantOthers(match, d, outcome, [id]);
  return outcome;
}

/** Botones que se recargan al empezar este turno. */
export function rechargesButton(match: Match, turn: number, id: string): boolean {
  const recharge = matchHero(match, id).button?.recharge;
  return (recharge === 'odd-turns' && turn % 2 === 1) || (recharge === 'every-third-turn' && turn % 3 === 1);
}

// ── Quién puede hacer algo ───────────────────────────────────────────────

/** Por qué no puede usar ahora su botón Duo o Harmonized; null si puede. */
export function duoProblem(match: Match, state: MatchState, id: string): string | null {
  const hero = matchHero(match, id);
  const u = matchUnit(state, id);
  const { name } = hero.unit;
  if (hero.unit.duo === undefined || !isAlive(state, id)) return `${name} no tiene botón Duo ni Harmonized`;
  if (u.duoUsed) return `${name} ya usó su botón`;
  if (state.sides[hero.side].duoUsed) return 'Su equipo ya usó un botón en este turno';
  // Mientras pueda usar un Style, el botón queda desactivado hasta que actúe (wiki, "Style").
  if (!u.acted && styleOf(match, state, id) !== null) return `Mientras ${name} pueda usar su Style, el botón espera a que actúe`;
  if (hero.button?.if && !evaluateCondition(hero.button.if, unitContext(match, state, { unit: id }))) return 'No se cumple lo que pide';
  // El de Sigurd solo mueve aliados: sin nadie a quien mover, no se puede usar (confirmado jugando).
  const onlyMoves = hero.button?.effects.every((b) => b.when === 'on-map' && b.then.every((e) => e.type === 'across'));
  if (onlyMoves && !livingHeroes(match, state, hero.side).some((h) => h.id !== id && squareAcross(match, state, id, h.id) !== null)) {
    return 'Ningún aliado de al lado cabe en la casilla contraria';
  }
  return null;
}

/** Puede usar ahora un botón Duo o Harmonized. */
export const canUseDuo = (match: Match, state: MatchState, id: string): boolean => duoProblem(match, state, id) === null;

/** Al equipo le queda algo que hacer en este turno. */
export function canAct(match: Match, state: MatchState, side: TeamSide): boolean {
  const { actionsLeft, ended } = state.sides[side];
  if (ended || actionsLeft === 0) return false;
  return livingHeroes(match, state, side).some((h) => !matchUnit(state, h.id).acted || canUseDuo(match, state, h.id));
}
