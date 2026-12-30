/**
 * El estado de una partida de Summoner Duels y las preguntas que se le pueden
 * hacer (qué hay en el tablero, quién puede actuar, puntos…). Los pasos que lo
 * cambian están en match.ts. Reglas y fuentes en docs/mecanicas/summoner-duels.md.
 */
import { maxCooldown } from '../combat/specials';
import { visibleStats } from '../stats';
import type {
  AllySupportRank,
  CombatStatKey,
  SeasonElement,
  SituationFlag,
  SkillData,
  SpecialSkillData,
  StatKey,
  Stats,
  StatusData,
  UnitBuild,
  UnitData,
  WeaponRange,
} from '../types';
import { STAT_KEYS } from '../types';
import { weaponRange } from '../weapons';
import { CAPTURE_ZONE, TEAM_SIDES, createBoard, fromGrid, toGrid, type Board, type MapData, type Square, type TeamSide, type Tile } from './board';
import type { ReadyEffect, SpentLimit } from './effects';
import type { ButtonData, MapMoment } from './format';
import type { MatchEvent } from './match';
import { canStandOn, type BoardUnit, type MovementEffects } from './movement';

export const MATCH_TURNS = 5;
export const ACTIONS_PER_TURN = 6;
/** Puntos por derrotar a un héroe, y lo que añade cada capitán que participe. */
export const KO_POINTS = 2;
export const KO_CAPTAIN_POINTS = 1;
/** Puntos de captura al acabar el turno, y cuántos héroes de más hacen falta. */
export const CAPTURE_POINTS = 2;
export const CAPTURE_LEAD = 2;

export type StatValues = Readonly<Partial<Record<CombatStatKey, number>>>;

// ── Preparación ──────────────────────────────────────────────────────────

export interface MatchHeroSetup {
  readonly build: UnitBuild;
  readonly square: Square;
  readonly movement?: MovementEffects;
}

/** Dos héroes del equipo que son pareja de apoyo (Ally Support, combate.md §10). */
export interface AllySupportPair {
  /** Sus puestos en el equipo (0 = el capitán). */
  readonly heroes: readonly [number, number];
  readonly rank: AllySupportRank;
  /** Ramo (Bouquet) o héroe Entwined: los dos stats que suben otros +2. */
  readonly bouquet?: readonly CombatStatKey[];
}

export interface MatchSetup {
  readonly map: Pick<MapData, 'rows'>;
  /** Los héroes de cada equipo, en orden: el primero es el capitán. */
  readonly teams: Readonly<Record<TeamSide, readonly MatchHeroSetup[]>>;
  /** Elementos de la temporada: sus legendarios dan stats a su equipo (stats.md §6c). Por defecto, ninguno. */
  readonly season?: readonly SeasonElement[];
  /** Opción "Lv.40, No Support" del modo (stats.md §6d). Por defecto, no. */
  readonly noSupport?: boolean;
  readonly supports?: Readonly<Partial<Record<TeamSide, readonly AllySupportPair[]>>>;
}

/** De dónde salen los datos: el motor no lee los JSON. */
export interface MatchLookup {
  /** Unidad, build y skills equipadas (con el refinado del arma ya aplicado). */
  readonly hero: (build: UnitBuild) => { readonly unit: UnitData; readonly build: UnitBuild; readonly skills: readonly SkillData[] };
  readonly status: (id: string) => StatusData | undefined;
  /** Botón Duo o Harmonized de esa unidad, si están escritos sus efectos. */
  readonly button?: (unitId: string) => ButtonData | undefined;
}

/** Lo que no cambia de un héroe durante la partida. */
export interface MatchHero {
  /** Equipo y puesto: "blue-0" es el capitán azul. */
  readonly id: string;
  readonly side: TeamSide;
  readonly isCaptain: boolean;
  readonly unit: UnitData;
  readonly build: UnitBuild;
  readonly skills: readonly SkillData[];
  readonly maxHp: number;
  /** Contador máximo de su Special; null si no lleva. */
  readonly maxSpecialCount: number | null;
  readonly range: WeaponRange;
  readonly hasWeapon: boolean;
  readonly button: ButtonData | null;
  /** Su pareja de apoyo, si está en el equipo. */
  readonly partner: { readonly id: string; readonly rank: AllySupportRank; readonly bouquet?: readonly CombatStatKey[] } | null;
  /**
   * El "aliado objetivo" que eligen sus skills cuando no tiene pareja en el
   * equipo: el que más tiene de cierto stat al empezar la batalla.
   */
  readonly targets: readonly string[];
}

export interface Match {
  /** El tablero al empezar, con los muros enteros. */
  readonly board: Board;
  readonly heroes: ReadonlyMap<string, MatchHero>;
  readonly status: (id: string) => StatusData | undefined;
  readonly start: MatchState;
  /** Lo que pasó al empezar el turno 1, para el registro. */
  readonly opening: readonly MatchEvent[];
}

// ── Estado ───────────────────────────────────────────────────────────────

export interface MatchUnit {
  /** null: derrotado, ya no está en el tablero. */
  readonly square: Square | null;
  readonly hp: number;
  readonly specialCount: number | null;
  /** Ya no puede actuar en este turno. */
  readonly acted: boolean;
  /** Para las skills, "ya actuó en este turno": sigue siendo así aunque pueda volver a actuar. */
  readonly hasActed: boolean;
  /** Combates que inició en este turno. */
  readonly attacks: number;
  /** Combates que recibió en este turno, y cuántos de ellos desde 4 casillas o más. */
  readonly defenses: number;
  readonly farDefenses: number;
  /** Combatió en algún turno anterior. */
  readonly foughtBefore: boolean;
  /** Le alcanzó un Special de área en este turno. */
  readonly areaHit: boolean;
  readonly bonuses: StatValues;
  readonly penalties: StatValues;
  /** Ids de data/statuses.json, positivos y negativos. */
  readonly statuses: readonly string[];
  /**
   * Con Grand Strategy no pierde sus penalizaciones al actuar, sino cuando se le va ese estado (mapa.md §8):
   * lo que recibió después de actuar, que es lo que le seguirá entonces. null: no guarda ninguna ya gastada.
   */
  readonly sinceActing: { readonly penalties: StatValues; readonly statuses: readonly string[] } | null;
  /** Great Talent acumulado: dura toda la partida. */
  readonly greatTalent: StatValues;
  /** Marcas que siguen de un combate a otro: 'map-effect-used' y las que se ponen a mano (transformada…). */
  readonly flags: readonly SituationFlag[];
  readonly movement: MovementEffects;
  /** Ya usó su botón Duo o Harmonized (y no se ha recargado). */
  readonly duoUsed: boolean;
  /** Ya usó una asistencia en este turno. */
  readonly assisted: boolean;
  /** Otra unidad la eligió para una asistencia en este turno. */
  readonly helped: boolean;
  /** Activó su Special en un combate de este turno. */
  readonly usedSpecial: boolean;
  /** Canto ya se activó en este turno. */
  readonly cantoUsed: boolean;
  /** Primer turno en que puede volver a usar su Style. */
  readonly styleFrom: number;
  /** Veces que gastó cada efecto con límite: por turno y (los que acaban en "#map") por mapa. */
  readonly used: Readonly<Record<string, number>>;
}

export interface MatchSide {
  readonly actionsLeft: number;
  /** Eligió "Terminar turno". */
  readonly ended: boolean;
  /** Usó un botón Duo o Harmonized en este turno (solo uno por turno y equipo). */
  readonly duoUsed: boolean;
  /** Ya usó Cadenza en este turno (una por turno y equipo). */
  /** Combates de Cadenza que ya activó en este turno. */
  readonly cadenzas: number;
  /** Combates que inició en este turno. */
  readonly attacks: number;
  /** Lo mismo que MatchUnit.used, para los límites de todo el equipo. */
  readonly used: Readonly<Record<string, number>>;
  /** Puntos por derrotar héroes. */
  readonly ko: number;
  /** Puntos de la zona de captura. */
  readonly capture: number;
  /** Héroes que perdió en este turno y en los anteriores. */
  readonly lost: number;
  readonly lostBefore: number;
}

/** Divine Vein puesta en una casilla. */
export interface Vein {
  /** Último turno en que sigue puesta. */
  readonly until: number;
  /** Id de data/statuses.json (clase 'vein'). */
  readonly status: string;
  /** El equipo que la puso. */
  readonly side: TeamSide;
}

/** "Puede volver a actuar" que se activó y aún no se ha dado. */
export interface AgainOffer {
  /** Skill, anillo o estado del que viene. */
  readonly source: string;
  readonly times: number;
  /** No vuelve en los 2 turnos siguientes. */
  readonly rest: boolean;
  readonly team: boolean;
  readonly priority: boolean;
  readonly alsoSpent: boolean;
  /** Cede ante las skills de la propia unidad, y solo se gasta si la acción la dio otra de fuera. */
  readonly outside: boolean;
  /** Sus veces no se cuentan con las de la otra "otra acción" de esa skill. */
  readonly apart: boolean;
  /** Quien la recibe solo mueve 1 casilla en esa acción. */
  readonly slows: boolean;
  /** Quien la da, si es otra unidad (Requiem Dance). */
  readonly by?: string;
  /** Lo que hace a la vez y el límite que gasta: solo si la acción la da ella. */
  readonly rider?: {
    readonly moment: MapMoment;
    readonly effects: readonly ReadyEffect[];
    readonly spent: readonly SpentLimit[];
  };
}

/** A quién se le acaba la acción si aún no había actuado; si ya actuó, le queda `orStatus`. */
export interface ActionEnd {
  readonly unit: string;
  readonly orStatus?: string | undefined;
  /** Skill, estado o botón que se la acaba. */
  readonly by?: string;
}

/** Acción a medias: la unidad ya hizo lo principal y aún puede usar Cadenza o Canto. */
export interface OpenAction {
  readonly unit: string;
  /** Casillas entre donde empezó y donde acabó: valen también para Cadenza. */
  readonly spacesMoved: number;
  /** Casillas que podía moverse y las que gastó (Canto Rem.). */
  readonly movement: number;
  readonly spent: number;
  /** Traía Canto Control al actuar. */
  readonly controlled: boolean;
  /** Casilla donde empezó la acción (Canto Recall). */
  readonly from: Square;
  /** Combatió en esta acción. */
  readonly fought: boolean;
  /** Usó su Style en esta acción. */
  readonly style: boolean;
  /** Rivales a los que puede atacar con Cadenza y casillas a las que llega. */
  readonly cadenza: readonly string[];
  readonly cadenzaSquares: readonly Square[];
  /** Casillas de Canto, si ya se activó. */
  readonly canto: number | null;
  /** Otra acción que le darán al terminar. */
  readonly again: readonly AgainOffer[];
  /** Se dejó abierta a mano: Cadenza y Canto valen sin comprobar nada. */
  readonly byHand: boolean;
}

export interface MatchResult {
  /** null: empate. */
  readonly winner: TeamSide | null;
  readonly reason: 'defeat' | 'points';
}

export interface MatchState {
  readonly turn: number;
  /** Quién movió primero en este turno. */
  readonly first: TeamSide;
  /** A quién le toca; null si el turno ya acabó o la partida terminó. */
  readonly phase: TeamSide | null;
  /** 'turn-over': nadie puede hacer más este turno; falta contar la zona y seguir. */
  readonly status: 'playing' | 'turn-over' | 'finished';
  readonly sides: Readonly<Record<TeamSide, MatchSide>>;
  readonly units: Readonly<Record<string, MatchUnit>>;
  /** Golpes que le quedan a cada muro tocado (0 = roto). Los demás están enteros. */
  readonly walls: Readonly<Partial<Record<Square, 0 | 1>>>;
  readonly veins: Readonly<Partial<Record<Square, Vein>>>;
  /** Líneas que se ha movido la zona de captura (Earth Rendering): + hacia el equipo azul. */
  readonly zone: number;
  /** Combates que ya hubo en este turno. */
  readonly combats: number;
  readonly open: OpenAction | null;
  readonly result: MatchResult | null;
}

/** El paso no se puede hacer en ese momento de la partida. */
export class MatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MatchError';
  }
}

export const fail = (message: string): never => {
  throw new MatchError(message);
};

// ── Preparar ─────────────────────────────────────────────────────────────

export const otherSide = (side: TeamSide): TeamSide => (side === 'blue' ? 'red' : 'blue');

export const heroId = (side: TeamSide, index: number): string => `${side}-${index}`;

/** Stats que dan a su equipo los legendarios de la temporada; si hay varios, se suman (confirmado jugando). */
export function seasonBonus(units: readonly Pick<UnitData, 'legendary'>[], season: readonly SeasonElement[]): Partial<Stats> {
  const total: Partial<Record<StatKey, number>> = {};
  for (const { legendary } of units) {
    if (!legendary || !season.includes(legendary.element)) continue;
    for (const k of STAT_KEYS) if (legendary.boosts[k]) total[k] = (total[k] ?? 0) + legendary.boosts[k];
  }
  return total;
}

/**
 * La build con lo que cambia la temporada: en Summoner Duels los legendarios de
 * la temporada dan sus stats a todo el equipo menos a los legendarios, lleven o no
 * la bendición, y ellos tienen los de Pair Up. A los míticos, solo los del elemento
 * de su bendición (stats.md §6c).
 */
function seasonBuild(unit: UnitData, build: UnitBuild, team: readonly UnitData[], season: readonly SeasonElement[]): UnitBuild {
  const { blessingBonus: _blessing, pairUp, ...rest } = build;
  if (unit.legendary) return pairUp && season.includes(unit.legendary.element) ? { ...rest, pairUp } : rest;
  const bonus = seasonBonus(team, unit.mythic ? season.filter((e) => e === build.blessing) : season);
  return Object.keys(bonus).length === 0 ? rest : { ...rest, blessingBonus: bonus };
}

/** Un stat "al empezar la batalla": no cuenta lo que dan los legendarios (wiki, Mighty Roar). */
export const startStat = (h: MatchHero, stat: StatKey): number => visibleStats(h.unit, h.build, h.skills)[stat] - (h.build.blessingBonus?.[stat] ?? 0);

/** Con más de `stat` de su equipo al empezar la batalla, sin contar a `id`; si empatan, todos ellos. */
function highestAllies(team: readonly MatchHero[], id: string, stat: StatKey): string[] {
  const value = (h: MatchHero) => startStat(h, stat);
  const allies = team.filter((h) => h.id !== id);
  const best = Math.max(...allies.map(value));
  // TODO(verificar): qué pasa si empatan.
  return allies.filter((h) => value(h) === best).map((h) => h.id);
}

/** Las builds de un equipo con lo que cambian la temporada y la opción "Lv.40, No Support". */
export function duelBuilds(
  team: readonly { readonly unit: UnitData; readonly build: UnitBuild }[],
  { season = [], noSupport = false }: Pick<MatchSetup, 'season' | 'noSupport'>,
): UnitBuild[] {
  const units = team.map((h) => h.unit);
  return team.map(({ unit, build }) => ({ ...seasonBuild(unit, build, units, season), ...(noSupport && { noSupport }) }));
}

/** Los dos equipos en su sitio, antes de lo que hacen las skills al empezar el turno 1. */
export function placeTeams(setup: MatchSetup, lookup: MatchLookup): Omit<Match, 'opening'> {
  const board = createBoard(setup.map);
  const heroes = new Map<string, MatchHero>();
  const units: Record<string, MatchUnit> = {};
  for (const side of TEAM_SIDES) {
    const team = setup.teams[side].map((h) => lookup.hero(h.build));
    const builds = duelBuilds(team, setup);
    const pairs = setup.supports?.[side] ?? [];
    const paired = pairs.flatMap((p) => p.heroes);
    if (new Set(paired).size !== paired.length || paired.some((i) => !team[i])) fail('Cada héroe puede tener una sola pareja de apoyo, de su equipo');
    setup.teams[side].forEach((h, index) => {
      const { unit, skills } = team[index]!;
      const build = builds[index]!;
      const pair = pairs.find((p) => p.heroes.includes(index));
      const partner = pair && {
        id: heroId(side, pair.heroes[0] === index ? pair.heroes[1] : pair.heroes[0]),
        rank: pair.rank,
        ...(pair.bouquet ? { bouquet: pair.bouquet } : {}),
      };
      const special = skills.find((s): s is SpecialSkillData => s.slot === 'special');
      const cooldownChange = skills.reduce((sum, s) => sum + (s.specialCooldownChange ?? 0), 0);
      const hero: MatchHero = {
        id: heroId(side, index),
        side,
        isCaptain: index === 0,
        unit,
        build,
        skills,
        maxHp: visibleStats(unit, build, skills).hp,
        maxSpecialCount: special ? maxCooldown(special.cooldown, cooldownChange) : null,
        range: weaponRange(unit.weaponType),
        hasWeapon: skills.some((s) => s.slot === 'weapon'),
        button: lookup.button?.(unit.id) ?? null,
        partner: partner ?? null,
        targets: [],
      };
      heroes.set(hero.id, hero);
      units[hero.id] = {
        square: h.square,
        hp: hero.maxHp,
        specialCount: hero.maxSpecialCount,
        acted: false,
        hasActed: false,
        attacks: 0,
        defenses: 0,
        farDefenses: 0,
        foughtBefore: false,
        areaHit: false,
        bonuses: {},
        penalties: {},
        statuses: [],
        sinceActing: null,
        greatTalent: {},
        flags: [],
        movement: h.movement ?? {},
        duoUsed: false,
        assisted: false,
        helped: false,
        usedSpecial: false,
        cantoUsed: false,
        styleFrom: 1,
        used: {},
      };
    });
    const members = [...heroes.values()].filter((h) => h.side === side);
    for (const h of members) {
      const stat = h.skills.find((s) => s.targetAlly)?.targetAlly;
      if (stat && !h.partner && members.length > 1) heroes.set(h.id, { ...h, targets: highestAllies(members, h.id, stat) });
    }
  }
  const side: MatchSide = { actionsLeft: ACTIONS_PER_TURN, ended: false, duoUsed: false, cadenzas: 0, attacks: 0, used: {}, ko: 0, capture: 0, lost: 0, lostBefore: 0 };
  const start: MatchState = {
    turn: 1,
    // En el turno 1 mueve primero el equipo azul.
    first: 'blue',
    phase: 'blue',
    status: 'playing',
    sides: { blue: side, red: side },
    units,
    walls: {},
    veins: {},
    zone: 0,
    combats: 0,
    open: null,
    result: null,
  };
  const match = { board, heroes, status: lookup.status, start };
  checkSquares(match, start);
  return match;
}

/** Nadie comparte casilla y cada uno puede estar en la suya. */
export function checkSquares(match: Pick<Match, 'board' | 'heroes'>, state: MatchState): void {
  const boards = { blue: matchBoard(match, state, 'blue'), red: matchBoard(match, state, 'red') };
  const units = boardUnits(match, state);
  for (const u of units) {
    if (!canStandOn(boards[u.side], u, u.square, units)) fail(`${nameOf(match, u.id)} no puede estar en ${u.square}`);
  }
}

// ── Consultas ────────────────────────────────────────────────────────────

export function matchHero(match: Pick<Match, 'heroes'>, id: string): MatchHero {
  return match.heroes.get(id) ?? fail(`No existe la unidad ${id}`);
}

export const matchUnit = (state: MatchState, id: string): MatchUnit => state.units[id] ?? fail(`No existe la unidad ${id}`);

export const isAlive = (state: MatchState, id: string): boolean => matchUnit(state, id).square !== null;

export const nameOf = (match: Pick<Match, 'heroes'>, id: string): string => matchHero(match, id).unit.name;

/** Casilla de una unidad que sigue en el tablero. */
export function squareOf(match: Match, state: MatchState, id: string): Square {
  return matchUnit(state, id).square ?? fail(`${nameOf(match, id)} ya fue derrotado`);
}

/** Los héroes de un equipo que siguen en el tablero. */
export const livingHeroes = (match: Match, state: MatchState, side: TeamSide): MatchHero[] =>
  [...match.heroes.values()].filter((h) => h.side === side && isAlive(state, h.id));

/** Divine Veins que son un muro de un golpe para los rivales de quien las puso (wiki, "Divine Vein"). */
export const ICE_VEINS: ReadonlySet<string> = new Set(['divine-vein-ice', 'divine-vein-icicle']);

/**
 * El tablero de este momento: los muros rotos son llano. Con `side`, como lo ve
 * ese equipo: el hielo del rival le cierra el paso.
 */
export function matchBoard(match: Pick<Match, 'board'>, state: MatchState, side?: TeamSide): Board {
  const touched = Object.entries(state.walls) as [Square, 0 | 1][];
  const ice = side === undefined ? [] : (Object.entries(state.veins) as [Square, Vein][]).filter(([, v]) => v.side !== side && ICE_VEINS.has(v.status));
  if (touched.length === 0 && ice.length === 0) return match.board;
  const tiles = new Map<Square, Tile>(match.board.tiles);
  for (const [square, left] of touched) tiles.set(square, left === 0 ? { terrain: 'plain' } : { terrain: 'wall', hits: left });
  for (const [square] of ice) tiles.set(square, { terrain: 'wall', hits: 1 });
  return { tiles };
}

/** La zona de captura, donde esté ahora. */
export function captureZone(state: MatchState): ReadonlySet<Square> {
  if (state.zone === 0) return CAPTURE_ZONE;
  return new Set([...CAPTURE_ZONE].flatMap((s) => fromGrid(toGrid(s).column, toGrid(s).line + state.zone) ?? []));
}

/** Las unidades que hay en el tablero, con el movimiento que se les puso a mano (el de verdad, en mobility.ts). */
export function boardUnits(match: Pick<Match, 'heroes'>, state: MatchState): BoardUnit[] {
  return [...match.heroes.values()].flatMap((h) => {
    const { square, movement } = matchUnit(state, h.id);
    return square === null ? [] : [{ id: h.id, side: h.side, square, moveType: h.unit.moveType, range: h.range, movement }];
  });
}

export const sideScore = (side: MatchSide): number => side.ko + side.capture;


