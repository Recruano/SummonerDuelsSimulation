/**
 * Los dos equipos de 5, el mapa elegido y dónde está cada héroe en el tablero
 * libre, sin DOM (se prueba en tests/ui/map.test.ts). Los pasos hasta el duelo
 * están en duel.ts, y la partida, en matchModel.ts.
 */
import {
  ALLY_SUPPORT_RANKS,
  ALL_SQUARES,
  COMBAT_STAT_KEYS,
  SEASON_ELEMENTS,
  TEAM_SIDES,
  TEAM_SIZE,
  buildProblems,
  canStandOn,
  createBoard,
  distance,
  duelBuilds,
  isSquare,
  moveSquares,
  weaponRange,
  type AllySupportPair,
  type Board,
  type BoardUnit,
  type MapData,
  type SeasonElement,
  type Square,
  type TeamSide,
  type UnitBuild,
  type UnitData,
} from '../../engine';
import { t } from '../i18n';

/** Lo que cambia el movimiento, puesto a mano: en el tablero libre no actúan las skills. */
export interface ManualMovement {
  readonly bonus: 0 | 1 | 2;
  readonly gravity: boolean;
  readonly pass: boolean;
}

export const NORMAL_MOVEMENT: ManualMovement = { bonus: 0, gravity: false, pass: false };

/** La build de un puesto del menú; null si aún no se ha elegido a nadie. */
export type Slot = UnitBuild | null;

export interface MapUnit<B extends Slot = Slot> {
  readonly build: B;
  readonly square: Square;
  readonly movement: ManualMovement;
}

export interface MapState<B extends Slot = Slot> {
  readonly mapId: string;
  /** Los 5 puestos de cada equipo, en orden (el primero es el capitán). */
  readonly teams: Readonly<Record<TeamSide, readonly MapUnit<B>[]>>;
  /** Elementos de la temporada: sus legendarios dan stats a su equipo. */
  readonly season: readonly SeasonElement[];
  /** Opción "Lv.40, No Support" del modo. */
  readonly noSupport: boolean;
  /** Parejas de apoyo (Ally Support) de cada equipo, por su puesto en el menú. */
  readonly supports: Readonly<Record<TeamSide, readonly AllySupportPair[]>>;
}

/** Con los 10 héroes elegidos: ya se puede jugar. */
export type ReadyState = MapState<UnitBuild>;

/** Cuántos héroes le faltan a ese lado. */
export const missingIn = (state: MapState, side: TeamSide): number => state.teams[side].filter((u) => !u.build).length;
export const isReady = (state: MapState): state is ReadyState => TEAM_SIDES.every((side) => missingIn(state, side) === 0);

/** La que sale puesta; en el juego cambia cada pocas semanas. */
export const DEFAULT_SEASON: readonly SeasonElement[] = ['fire', 'wind'];

export interface UnitRef {
  readonly side: TeamSide;
  readonly index: number;
}

export interface MapContext {
  readonly maps: readonly MapData[];
  readonly unitsById: ReadonlyMap<string, UnitData>;
}

const boards = new WeakMap<MapData, Board>();
export function boardOf(map: MapData): Board {
  let board = boards.get(map);
  if (!board) boards.set(map, (board = createBoard(map)));
  return board;
}

export function mapOf(state: MapState, ctx: MapContext): MapData {
  const map = ctx.maps.find((m) => m.id === state.mapId);
  if (!map) throw new Error(t(`Unknown map: ${state.mapId}`, `Mapa desconocido: ${state.mapId}`));
  return map;
}

export const refId = ({ side, index }: UnitRef): string => `${side}-${index}`;
export const sameRef = (a: UnitRef | null, b: UnitRef | null): boolean => a !== null && b !== null && refId(a) === refId(b);
export const unitAt = <B extends Slot>(state: MapState<B>, ref: UnitRef): MapUnit<B> => state.teams[ref.side][ref.index]!;

/** Quién está en esa casilla. */
export function occupant(state: MapState, square: Square): UnitRef | null {
  for (const side of TEAM_SIDES) {
    const index = state.teams[side].findIndex((u) => u.build && u.square === square);
    if (index >= 0) return { side, index };
  }
  return null;
}

function dataOf(build: UnitBuild, ctx: MapContext): UnitData {
  const unit = ctx.unitsById.get(build.unitId);
  if (!unit) throw new Error(t(`Unknown unit: ${build.unitId}`, `Unidad desconocida: ${build.unitId}`));
  return unit;
}

const inDuel = new WeakMap<MapState, Readonly<Record<TeamSide, readonly Slot[]>>>();
/** Las builds de los dos equipos como juegan (temporada y "Lv.40, No Support"): las de la ficha en el juego. */
export function duelTeams(state: MapState, ctx: MapContext): Readonly<Record<TeamSide, readonly Slot[]>> {
  let teams = inDuel.get(state);
  if (!teams) {
    const of = (side: TeamSide): Slot[] => {
      const chosen = state.teams[side].flatMap(({ build }) => (build ? [{ unit: dataOf(build, ctx), build }] : []));
      const builds = duelBuilds(chosen, state)[Symbol.iterator]();
      return state.teams[side].map(({ build }) => (build ? builds.next().value! : null));
    };
    inDuel.set(state, (teams = { blue: of('blue'), red: of('red') }));
  }
  return teams;
}

/** Las unidades del tablero como las entiende el motor. */
export function boardUnits(state: MapState, ctx: MapContext): BoardUnit[] {
  return TEAM_SIDES.flatMap((side) =>
    state.teams[side].flatMap((u, index) => {
      if (!u.build) return [];
      const unit = dataOf(u.build, ctx);
      return [{ id: refId({ side, index }), side, square: u.square, moveType: unit.moveType, range: weaponRange(unit.weaponType), movement: u.movement }];
    }),
  );
}

// ── Cambios ──────────────────────────────────────────────────────────────

export const EMPTY_TEAM: TeamChoice<null> = { units: Array.from({ length: TEAM_SIZE }, () => null) };

/** Los dos equipos en sus salidas. */
export function newMapState<B extends Slot>(map: MapData, blue: TeamChoice<B>, red: TeamChoice<B>): MapState<B> {
  const deploy = (team: TeamChoice<B>, side: TeamSide): MapUnit<B>[] => team.units.map((build, i) => ({ build, square: map[side][i]!, movement: NORMAL_MOVEMENT }));
  return {
    mapId: map.id,
    teams: { blue: deploy(blue, 'blue'), red: deploy(red, 'red') },
    season: DEFAULT_SEASON,
    noSupport: false,
    supports: { blue: blue.supports ?? [], red: red.supports ?? [] },
  };
}

/** Lo que encuentra quien entra por primera vez: los dos equipos sin héroes, para llenarlos. */
export const emptyMapState = (ctx: MapContext): MapState => newMapState<Slot>(ctx.maps.find((m) => m.id === 'underwater') ?? ctx.maps[0]!, EMPTY_TEAM, EMPTY_TEAM);

/** Todos a sus casillas de salida, en ese mapa o en el actual. */
export function toStarts<B extends Slot>(state: MapState<B>, map: MapData): MapState<B> {
  const back = (side: TeamSide) => state.teams[side].map((u, i) => ({ ...u, square: map[side][i]! }));
  return { ...state, mapId: map.id, teams: { blue: back('blue'), red: back('red') } };
}

function withUnit<B extends Slot>(state: MapState<B>, ref: UnitRef, change: Partial<MapUnit<B>>): MapState<B> {
  const team = state.teams[ref.side].map((u, i) => (i === ref.index ? { ...u, ...change } : u));
  return { ...state, teams: { ...state.teams, [ref.side]: team } };
}

export const setMovement = <B extends Slot>(state: MapState<B>, ref: UnitRef, movement: ManualMovement): MapState<B> => withUnit(state, ref, { movement });

/** Lo que se cambia al elegir un equipo entero. */
export interface TeamChoice<B extends Slot = Slot> {
  readonly units: readonly B[];
  readonly supports?: readonly AllySupportPair[];
}

/** Cambia el equipo entero: sus héroes ocupan las casillas que tenía el anterior. */
export function chooseTeam<B extends Slot>(state: MapState<B>, side: TeamSide, team: TeamChoice<B>, ctx: MapContext): MapState<B> {
  const next = team.units.reduce((s, build, index) => replaceUnit(s, { side, index }, build, ctx), state);
  return withSupports(next, side, team.supports ?? []);
}

const withSupports = <B extends Slot>(state: MapState<B>, side: TeamSide, pairs: readonly AllySupportPair[]): MapState<B> => ({ ...state, supports: { ...state.supports, [side]: pairs } });

/** La pareja de apoyo de un héroe. */
export const pairOf = (state: MapState, { side, index }: UnitRef): AllySupportPair | undefined => state.supports[side].find((p) => p.heroes.includes(index));

/** Le pone esa pareja (o ninguna); cada héroe tiene una sola, así que deshace las que hubiera. */
export function setPair<B extends Slot>(state: MapState<B>, { side, index }: UnitRef, pair: AllySupportPair | null): MapState<B> {
  const taken = new Set([index, ...(pair?.heroes ?? [])]);
  const others = state.supports[side].filter((p) => !p.heroes.some((h) => taken.has(h)));
  return withSupports(state, side, pair ? [...others, pair] : others);
}

export const plainBuild = (unitId: string): UnitBuild => ({
  unitId, asset: null, flaw: null, merges: 0, dragonflowers: 0, resplendent: false, summonerSupport: 'none', skills: {},
});

/** Pone otro héroe en su sitio (o a nadie); si no puede pisar esa casilla, en la más cercana que pueda. */
export function replaceUnit<B extends Slot>(state: MapState<B>, ref: UnitRef, build: B, ctx: MapContext): MapState<B> {
  const board = boardOf(mapOf(state, ctx));
  const others = boardUnits(state, ctx);
  const unit = build && { id: refId(ref), moveType: dataOf(build, ctx).moveType };
  const from = unitAt(state, ref).square;
  const square = unit && [...ALL_SQUARES].sort((a, b) => distance(from, a) - distance(from, b)).find((s) => canStandOn(board, unit, s, others));
  // Su pareja de apoyo era del héroe anterior.
  return setPair(withUnit(state, ref, { build, square: square ?? from, movement: NORMAL_MOVEMENT }), ref, null);
}

/** Cambia la build de un héroe. Si es otra unidad, ocupa su sitio como en replaceUnit. */
export const setBuild = <B extends Slot>(state: MapState<B>, ref: UnitRef, build: B, ctx: MapContext): MapState<B> =>
  build && build.unitId === unitAt(state, ref).build?.unitId ? withUnit(state, ref, { build }) : replaceUnit(state, ref, build, ctx);

/** Un puesto como estaba: su build y su pareja de apoyo. */
export interface SlotContent {
  readonly build: Slot;
  readonly pair: AllySupportPair | undefined;
}

export const slotContent = (state: MapState, ref: UnitRef): SlotContent => ({ build: unitAt(state, ref).build, pair: pairOf(state, ref) });

/** Deja un puesto como estaba. Su pareja vuelve solo si el otro sigue ahí y no tiene ya otra. */
export function restoreSlot(state: MapState, ref: UnitRef, { build, pair }: SlotContent, ctx: MapContext): MapState {
  const next = setBuild(state, ref, build, ctx);
  const partner = pair && { side: ref.side, index: pair.heroes.find((h) => h !== ref.index)! };
  return build && pair && partner && unitAt(next, partner).build && !pairOf(next, partner) ? setPair(next, ref, pair) : next;
}

/** Cambia el orden del menú: los dos héroes intercambian su puesto (el primero es el capitán). */
export function swapInMenu<B extends Slot>(state: MapState<B>, side: TeamSide, a: number, b: number): MapState<B> {
  const team = [...state.teams[side]];
  [team[a], team[b]] = [team[b]!, team[a]!];
  const moved = (i: number) => (i === a ? b : i === b ? a : i);
  const pairs = state.supports[side].map((p) => ({ ...p, heroes: [moved(p.heroes[0]), moved(p.heroes[1])] as const }));
  return withSupports({ ...state, teams: { ...state.teams, [side]: team } }, side, pairs);
}

/** Mueve según las reglas; si no llega, no cambia nada. */
export function moveUnit<B extends Slot>(state: MapState<B>, ref: UnitRef, to: Square, ctx: MapContext): MapState<B> {
  const units = boardUnits(state, ctx);
  const unit = units.find((u) => u.id === refId(ref))!;
  return moveSquares(boardOf(mapOf(state, ctx)), unit, units).has(to) ? withUnit(state, ref, { square: to }) : state;
}

/**
 * Coloca a mano en cualquier casilla que pueda pisar. Si hay alguien, los dos
 * se cambian el sitio (como antes de empezar en el juego), si ambos pueden.
 */
export function placeUnit<B extends Slot>(state: MapState<B>, ref: UnitRef, to: Square, ctx: MapContext): MapState<B> {
  const board = boardOf(mapOf(state, ctx));
  const units = boardUnits(state, ctx);
  const from = unitAt(state, ref).square;
  const other = occupant(state, to);
  const unit = units.find((u) => u.id === refId(ref))!;
  if (!canStandOn(board, unit, to, other ? [] : units)) return state;
  if (!other || sameRef(other, ref)) return withUnit(state, ref, { square: to });
  const swapped = units.find((u) => u.id === refId(other))!;
  if (!canStandOn(board, swapped, from, [])) return state;
  return withUnit(withUnit(state, ref, { square: to }), other, { square: from });
}

// ── Guardar y cargar ─────────────────────────────────────────────────────

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

function parseUnit(v: unknown, ctx: MapContext): MapUnit | null {
  if (!isObj(v) || !isSquare(v.square)) return null;
  if (v.build === null) return { build: null, square: v.square, movement: NORMAL_MOVEMENT };
  if (!isObj(v.build) || !isObj(v.build.skills)) return null;
  const build = v.build as unknown as UnitBuild;
  const unit = ctx.unitsById.get(build.unitId);
  if (!unit || buildProblems(unit, build).length > 0) return null;
  const m = isObj(v.movement) ? v.movement : {};
  return {
    build,
    square: v.square,
    movement: { bonus: m.bonus === 1 || m.bonus === 2 ? m.bonus : 0, gravity: m.gravity === true, pass: m.pass === true },
  };
}

/** Problemas de las parejas de apoyo de un equipo de 5. */
export function supportProblems(pairs: unknown): string[] {
  if (!Array.isArray(pairs)) return ['supports: debe ser una lista'];
  const problems = pairs.flatMap((p: Partial<AllySupportPair> | null, i) => {
    const { heroes, rank, bouquet } = p ?? {};
    return [
      ...(Array.isArray(heroes) && heroes.length === 2 && heroes.every((h) => Number.isInteger(h) && h >= 0 && h < TEAM_SIZE) ? [] : [`supports[${i}].heroes: deben ser dos puestos de 0 a ${TEAM_SIZE - 1}`]),
      ...(ALLY_SUPPORT_RANKS.some((r) => r === rank) ? [] : [`supports[${i}].rank: debe ser ${ALLY_SUPPORT_RANKS.join(', ')}`]),
      ...(bouquet === undefined || (Array.isArray(bouquet) && bouquet.length === 2 && bouquet.every((s) => COMBAT_STAT_KEYS.includes(s))) ? [] : [`supports[${i}].bouquet: deben ser dos stats`]),
    ];
  });
  if (problems.length > 0) return problems;
  const heroes = (pairs as AllySupportPair[]).flatMap((p) => p.heroes);
  return new Set(heroes).size === heroes.length ? [] : ['supports: cada héroe puede tener una sola pareja'];
}

const parseSeason = (v: unknown): readonly SeasonElement[] => (Array.isArray(v) ? SEASON_ELEMENTS.filter((e) => v.includes(e)) : DEFAULT_SEASON);
const parsePairs = (v: unknown): readonly AllySupportPair[] => (supportProblems(v).length === 0 ? (v as AllySupportPair[]) : []);

/** Lee lo guardado en el navegador; si algo no es válido, empieza de nuevo, sin héroes. */
export function parseMapState(json: string | null, ctx: MapContext): MapState {
  const fallback = emptyMapState(ctx);
  let saved: unknown;
  try {
    saved = JSON.parse(json ?? 'null');
  } catch {
    return fallback;
  }
  const map = isObj(saved) ? ctx.maps.find((m) => m.id === saved.mapId) : undefined;
  if (!isObj(saved) || !map || !isObj(saved.teams)) return fallback;
  const teams: Record<TeamSide, MapUnit[]> = { blue: [], red: [] };
  for (const side of TEAM_SIDES) {
    const list = saved.teams[side];
    if (!Array.isArray(list) || list.length !== TEAM_SIZE) return fallback;
    for (const item of list) {
      const unit = parseUnit(item, ctx);
      if (!unit) return fallback;
      teams[side].push(unit);
    }
  }
  const pairs = isObj(saved.supports) ? saved.supports : {};
  const state: MapState = {
    mapId: map.id,
    teams,
    season: parseSeason(saved.season),
    noSupport: saved.noSupport === true,
    supports: { blue: parsePairs(pairs.blue ?? []), red: parsePairs(pairs.red ?? []) },
  };
  const units = boardUnits(state, ctx);
  return units.every((u) => canStandOn(boardOf(map), u, u.square, units)) ? state : toStarts(state, map);
}
