/**
 * «Start turn»: lo que hacen al empezar el turno las skills y los estados de las dos
 * unidades y de quienes las acompañan, sin DOM (se prueba en tests/ui/turn-start.test.ts). Las
 * cuentas son del motor: se colocan en un tablero vacío como dice la situación y el turno
 * empieza igual que en un duelo (src/engine/map/moments.ts) o fase por fase (phases.ts).
 */
import {
  ALL_SQUARES,
  COMBAT_STAT_KEYS,
  HELPFUL_VEINS,
  distance,
  heroId,
  placeTeams,
  rowsColumnsBetween,
  startOfTurn,
  toGrid,
  type AllySupportPair,
  type CombatStatKey,
  type MatchHero,
  type MatchState,
  type MatchUnit,
  type MoveType,
  type SituationFlag,
  type SkillData,
  type Square,
  type TeamSide,
  type UnitBuild,
  type UnitData,
} from '../../engine';
import { errorText } from '../engineText';
import { inPhase, type TurnStart } from './phases';
import { CALC_ROLES, computeBattle, resolveSide, withRules, type CalcContext, type CalcOutcome, type CalcRole, type NearbyState, type ReadyCalc, type ResolvedSide, type SideState } from './model';

type StatValues = Readonly<Partial<Record<CombatStatKey, number>>>;

const TEAM: Readonly<Record<CalcRole, TeamSide>> = { attacker: 'blue', defender: 'red' };
const OTHER: Readonly<Record<CalcRole, CalcRole>> = { attacker: 'defender', defender: 'attacker' };
const EMPTY_MAP = { rows: Array<string>(10).fill('........') };
/**
 * Dónde empiezan el turno: en línea recta y a 2 casillas. No se sabe dónde estaban, así que se
 * supone que cada una está al alcance de lo que las skills de la otra miran (distancia, fila…).
 */
const START: Readonly<Record<CalcRole, Square>> = { attacker: 'd5', defender: 'd7' };

/** Un aliado o rival cercano, y desde quién está escrita su distancia. */
interface Extra {
  readonly unit: NearbyState;
  readonly from: CalcRole;
}

/**
 * Quién acompaña a cada una: sus aliados. Si no tiene ninguno escrito, los «otros rivales» que
 * escribió la de enfrente; con las dos listas serían los mismos dos veces.
 */
function companions(state: ReadyCalc, role: CalcRole): Extra[] {
  const own = state[role].allies;
  return own.length > 0 ? own.map((unit) => ({ unit, from: role })) : state[OTHER[role]].foes.map((unit) => ({ unit, from: OTHER[role] }));
}

/** La casilla libre que mejor cumple lo escrito; lo que no se sabe, en línea recta y lejos de la otra unidad. */
function squareFor({ unit, from }: Extra, taken: ReadonlySet<Square>): Square {
  const center = START[from];
  const other = START[OTHER[from]];
  const cost = (square: Square): number => {
    const [a, b] = [toGrid(square), toGrid(center)];
    const lines = Math.abs(a.line - b.line);
    return (
      1000 * Math.abs(distance(square, center) - unit.distance) +
      100 * (unit.position ? Math.abs(lines - unit.position[0]) : 0) +
      100 * (unit.rowsColumns ? Math.abs(rowsColumnsBetween(square, center) - unit.rowsColumns) : 0) +
      50 * (unit.foeDistance ? Math.abs(distance(square, other) - unit.foeDistance) : 0) +
      3 * Math.min(lines, Math.abs(a.column - b.column)) -
      distance(square, other)
    );
  };
  return ALL_SQUARES.filter((s) => !taken.has(s)).reduce((best, s) => (cost(s) < cost(best) ? s : best));
}

type Fighter = { readonly unit: UnitData; readonly build: UnitBuild; readonly skills: readonly SkillData[] };

/**
 * De quien acompaña solo se sabe lo escrito. Sus stats, si no están, son los de la unidad: así no
 * decide sola quién es «el que más tiene». Sin movimiento escrito no cuenta para lo que lo pide.
 */
function extraFighter({ unit: u }: Extra, id: string, owner: ResolvedSide, ctx: CalcContext): Fighter {
  const hp = u.hp === undefined ? owner.visible.hp : Math.max(u.hp, Math.round((u.hp * 100) / (u.hpPercent ?? 100)));
  return {
    unit: {
      id,
      name: id,
      title: '',
      wikiPage: '',
      weaponType: u.weaponType ?? 'red-sword',
      moveType: u.moveType as MoveType,
      baseStats: { ...owner.visible, ...u.stats, hp },
      growthRates: { hp: 0, atk: 0, spd: 0, def: 0, res: 0 },
      releaseDate: owner.unit.releaseDate,
      hasResplendent: false,
      origins: u.titles ?? owner.unit.origins,
      ...(u.mythic ? { mythic: 'light' } : {}),
    },
    build: { unitId: id, asset: null, flaw: null, merges: 0, dragonflowers: 0, resplendent: false, summonerSupport: 'none', skills: {} },
    // Los stats escritos ya llevan lo que suben sus skills.
    skills: (u.skills ?? []).flatMap((s) => ctx.game.skillsById.get(s) ?? []).map(({ statModifiers: _stats, ...s }) => s as SkillData),
  };
}

const highest = (a: StatValues = {}, b: StatValues = {}): StatValues =>
  Object.fromEntries(COMBAT_STAT_KEYS.flatMap((k) => (a[k] || b[k] ? [[k, Math.max(a[k] ?? 0, b[k] ?? 0)]] : [])));

/** Una fase que empieza: la de quién (sin dueño, las dos a la vez) y en qué turno. */
interface PhaseStart {
  readonly of?: CalcRole;
  readonly turn: number;
}

/**
 * Las fases que cuentan en este combate. Fuera de Summoner Duels cada equipo solo ataca en la suya, así
 * que la última es siempre la de quien ataca. La anterior es la de quien defiende, y sigue contando: los
 * bonus duran hasta que vuelve a empezar la fase de quien los tiene, y las penalizaciones, hasta que actúa.
 */
function phaseStarts(start: TurnStart, turn: number): PhaseStart[] {
  if (start === 'duel') return [{ turn }];
  // Antes de la fase del jugador del turno 1, el enemigo no ha tenido ninguna.
  const before = start === 'enemy' ? turn : turn - 1;
  return [...(before > 0 ? [{ of: 'defender', turn: before } as const] : []), { of: 'attacker', turn }];
}

const joined = <T>(a: readonly T[] = [], b: readonly T[] = []): readonly T[] => [...new Set([...a, ...b])];

/** Lo escrito a mano se queda; de cada bonus y penalización cuenta el más alto, como en el juego. */
const withEffects = (own: Pick<NearbyState, 'bonuses' | 'penalties' | 'statuses' | 'greatTalent'>, u: MatchUnit) => ({
  bonuses: highest(own.bonuses, u.bonuses),
  penalties: highest(own.penalties, u.penalties),
  statuses: joined(own.statuses, u.statuses),
  greatTalent: highest(own.greatTalent, u.greatTalent),
});

/** El combate después de empezar el turno: cada unidad, y quien la acompaña, con lo que recibe. Lanza un error si algo no es válido. */
export function startTurn(state: ReadyCalc, ctx: CalcContext): ReadyCalc {
  if (state.turnStart === null) return state;
  const resolved = Object.fromEntries(CALC_ROLES.map((role) => [role, resolveSide(withRules(state[role], state), ctx)])) as Record<CalcRole, ResolvedSide>;
  const extras = { attacker: companions(state, 'attacker'), defender: companions(state, 'defender') };
  const fighters = new Map<UnitBuild, Fighter>();
  const taken = new Set<Square>(Object.values(START));
  const team = (role: CalcRole) => {
    const main = resolved[role];
    const all = [
      { fighter: { unit: main.unit, build: main.build, skills: main.skills }, square: START[role] },
      ...extras[role].map((extra, i) => {
        const square = squareFor(extra, taken);
        taken.add(square);
        return { fighter: extraFighter(extra, `extra-${i}`, main, ctx), square };
      }),
    ];
    return all.map(({ fighter, square }) => {
      fighters.set(fighter.build, fighter);
      return { build: fighter.build, square };
    });
  };
  const pairs = (role: CalcRole): AllySupportPair[] => {
    const index = extras[role].findIndex((e) => e.unit.partner);
    const partner = extras[role][index]?.unit;
    return partner ? [{ heroes: [0, index + 1], rank: partner.allySupport ?? 'C', ...(partner.bouquet ? { bouquet: partner.bouquet } : {}) }] : [];
  };
  const placed = placeTeams(
    { map: EMPTY_MAP, teams: { blue: team('attacker'), red: team('defender') }, noSupport: state.noSupport, supports: { blue: pairs('attacker'), red: pairs('defender') } },
    { hero: (build) => fighters.get(build)!, status: (id) => ctx.game.statusesById.get(id) },
  );

  const heroes = new Map<string, MatchHero>(placed.heroes);
  const units: Record<string, MatchUnit> = { ...placed.start.units };
  for (const role of CALC_ROLES) {
    const side = state[role];
    const { build, visible } = resolved[role];
    const id = heroId(TEAM[role], 0);
    const hero = heroes.get(id)!;
    const targets = extras[role].flatMap((e, i) => (e.unit.target ? [heroId(TEAM[role], i + 1)] : []));
    // La build tal como está escrita: aquí la bendición se pone a mano.
    heroes.set(id, { ...hero, build, maxHp: visible.hp, isCaptain: side.isCaptain, ...(targets.length > 0 ? { targets } : {}) });
    units[id] = {
      ...units[id]!,
      hp: Math.min(side.hp ?? visible.hp, visible.hp),
      specialCount: hero.maxSpecialCount === null ? null : Math.min(side.specialCount ?? hero.maxSpecialCount, hero.maxSpecialCount),
      bonuses: side.bonuses,
      penalties: side.penalties,
      statuses: side.statuses,
      greatTalent: side.greatTalent,
      flags: side.flags,
    };
    extras[role].forEach(({ unit: u }, i) => {
      const extra = heroId(TEAM[role], i + 1);
      const { maxHp } = heroes.get(extra)!;
      heroes.set(extra, { ...heroes.get(extra)!, isCaptain: false });
      units[extra] = {
        ...units[extra]!,
        hp: u.hp ?? Math.max(1, Math.floor((maxHp * (u.hpPercent ?? 100)) / 100)),
        bonuses: u.bonuses ?? {},
        penalties: u.penalties ?? {},
        statuses: u.statuses ?? [],
        greatTalent: u.greatTalent ?? {},
      };
    });
  }
  const start: MatchState = { ...placed.start, units };
  const run: { state: MatchState; events: [] } = { state: start, events: [] };
  for (const { of, turn } of phaseStarts(state.turnStart, state.turn)) {
    if (of === undefined) {
      run.state = { ...run.state, turn };
      startOfTurn({ ...placed, heroes, start, opening: [] }, run);
      continue;
    }
    // Al empezar su fase, a cada equipo se le van los bonus y las Divine Veins que tenía; lo escrito a mano se queda.
    const own = (id: string) => heroes.get(id)!.side === TEAM[of];
    const kept = Object.entries(run.state.units).map(([id, u]) => {
      const { bonuses, statuses } = units[id]!;
      return [id, own(id) ? { ...u, bonuses, statuses: u.statuses.filter((s) => statuses.includes(s) || ctx.game.statusesById.get(s)?.kind === 'penalty') } : u] as const;
    });
    const veins = Object.entries(run.state.veins).flatMap(([square, v]) => (v.side === TEAM[of] ? [] : [[square, { ...v, until: turn }] as const]));
    run.state = { ...run.state, turn, units: Object.fromEntries(kept), veins: Object.fromEntries(veins) };
    const phased = new Map([...heroes].map(([id, h]) => [id, { ...h, skills: inPhase(h.skills, own(id)) }]));
    startOfTurn({ ...placed, heroes: phased, start, opening: [] }, run, TEAM[of]);
  }

  /** Solo de quien defiende se sabe en qué casilla combate: donde empezó el turno. */
  const vein = run.state.veins[START.defender];
  const veinNear = Object.keys(run.state.veins).some((square) => distance(square as Square, START.defender) <= 2);
  const started = (role: CalcRole): SideState => {
    const side = state[role];
    const u = run.state.units[heroId(TEAM[role], 0)]!;
    const { maxHp, maxSpecialCount } = heroes.get(heroId(TEAM[role], 0))!;
    const effects = withEffects(side, u);
    const own = role === 'defender' ? vein : undefined;
    const flags: SituationFlag[] = [...(u.flags.includes('transformed') ? (['transformed'] as const) : []), ...(own?.side === TEAM[role] ? (['own-divine-vein'] as const) : []), ...(veinNear ? (['terrain-nearby'] as const) : [])];
    /** A quienes la acompañan les llega lo suyo; `team` es el equipo de esa lista. */
    const near = (list: readonly NearbyState[], team: CalcRole): readonly NearbyState[] =>
      extras[team][0]?.from !== role ? list : list.map((n, i) => ({ ...n, ...withEffects(n, run.state.units[heroId(TEAM[team], i + 1)]!) }));
    return {
      ...side,
      ...effects,
      statuses: joined(effects.statuses, own && HELPFUL_VEINS.has(own.status) === (own.side === TEAM[role]) ? [own.status] : []),
      flags: joined(side.flags, flags),
      // Los HP y el contador escritos a mano son los del combate.
      hp: side.hp ?? (u.hp === maxHp ? null : u.hp),
      specialCount: side.specialCount ?? (u.specialCount === maxSpecialCount ? null : u.specialCount),
      allies: near(side.allies, role),
      foes: near(side.foes, OTHER[role]),
    };
  };
  return { ...state, turnStart: null, attacker: started('attacker'), defender: started('defender') };
}

/** El combate tal como está puesto y, si se eligió empezar el turno, con lo que recibe cada una. Nunca lanza: devuelve el error. */
export function playCalc(state: ReadyCalc, ctx: CalcContext): { readonly state: ReadyCalc; readonly outcome: CalcOutcome } {
  try {
    const played = startTurn(state, ctx);
    return { state: played, outcome: computeBattle(played, ctx) };
  } catch (e) {
    return { state, outcome: { ok: false, error: errorText(e) } };
  }
}

/** Lo que cambió para una unidad al empezar el turno. */
export interface TurnGains {
  readonly bonuses: StatValues;
  readonly penalties: StatValues;
  readonly greatTalent: StatValues;
  readonly statuses: readonly string[];
  readonly transformed: boolean;
  /** Con cuántos HP y con qué contador empieza el combate, si cambiaron. */
  readonly hp: number | null;
  readonly specialCount: number | null;
}

export function turnGains(before: SideState, after: SideState): TurnGains {
  const more = (a: StatValues, b: StatValues): StatValues => Object.fromEntries(COMBAT_STAT_KEYS.flatMap((k) => ((b[k] ?? 0) > (a[k] ?? 0) ? [[k, b[k]]] : [])));
  return {
    bonuses: more(before.bonuses, after.bonuses),
    penalties: more(before.penalties, after.penalties),
    greatTalent: more(before.greatTalent, after.greatTalent),
    statuses: after.statuses.filter((s) => !before.statuses.includes(s)),
    transformed: after.flags.includes('transformed') && !before.flags.includes('transformed'),
    hp: after.hp === before.hp ? null : after.hp,
    specialCount: after.specialCount === before.specialCount ? null : after.specialCount,
  };
}

/** Lo que recibiría de más con un aliado a 2 casillas; null si ya tiene alguno escrito o no cambia nada. */
export function gainsWithAlly(state: ReadyCalc, started: ReadyCalc, role: CalcRole, ctx: CalcContext): TurnGains | null {
  if (state[role].allies.length > 0) return null;
  const helped = startTurn({ ...state, [role]: { ...state[role], allies: [{ distance: 2 }] } }, ctx)[role];
  const more = turnGains(started[role], helped);
  return Object.values(more).some((v) => (typeof v === 'object' && v !== null ? Object.keys(v).length > 0 : v === true || typeof v === 'number')) ? more : null;
}
