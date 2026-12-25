/**
 * Lo que enseñan tres videos públicos: bosque, muros, hielo, y la zona de captura y el final en los
 * turnos 1 a 5. Son lecturas de lo que pinta el juego, con enlace y minuto
 * (web.json).
 */
import { describe, expect, it } from 'vitest';
import {
  applyStep,
  attackSquares,
  createMatch,
  matchBoard,
  matchMoves,
  matchUnit,
  otherSide,
  type Match,
  type MatchSide,
  type MatchState,
  type MatchStep,
  type Square,
  type StatusData,
  type TeamSide,
  type UnitBuild,
} from '../../src/engine';
import { loadMaps } from '../../src/data/maps';
import { neutralBuild, unit } from '../engine/fixtures';
import { ctx } from './gameData';
import file from './web.json';

type Points = Readonly<Record<TeamSide, Pick<MatchSide, 'ko' | 'capture'>>>;

interface WebMove {
  readonly id: string;
  readonly video: string;
  readonly minute: string;
  readonly map: string;
  readonly unit: string;
  readonly side: TeamSide;
  readonly from: Square;
  /** Estados que cambian su movimiento. `read`: se ven en su panel; si no, se deducen de las casillas. */
  readonly statuses?: readonly string[];
  readonly read?: boolean;
  readonly allies: readonly Square[];
  readonly foes: readonly Square[];
  /** Rivales con Bulwark. */
  readonly bulwark?: readonly Square[];
  /** Muros ya rotos. */
  readonly broken?: readonly Square[];
  /** Hielo del equipo rival. */
  readonly ice?: readonly Square[];
  /** Casillas en azul, sin la suya ni las de sus aliados. */
  readonly move: readonly Square[];
  /** Casillas en rojo: todas las que hay. */
  readonly attack?: readonly Square[];
  /** Si no se distinguen todas: algunas que están en rojo y otras que no. */
  readonly reaches?: readonly Square[];
  readonly misses?: readonly Square[];
  readonly shows: string;
}

interface WebTurn {
  readonly id: string;
  readonly video: string;
  readonly minute: string;
  readonly map: string;
  readonly turn: number;
  /** Quién empezó ese turno; null si no se ve. */
  readonly first: TeamSide | null;
  readonly blue: readonly Square[];
  readonly red: readonly Square[];
  /** Marcador antes y después de contar la zona. */
  readonly before: Points;
  readonly after: Points;
  /** Acciones sin usar y quién empieza el turno siguiente, donde se ven. */
  readonly unused?: Readonly<Record<TeamSide, number>>;
  readonly next?: TeamSide;
  /** Quién ganó, si fue el último turno. */
  readonly winner?: TeamSide;
}

const moves = file.moves as unknown as readonly WebMove[];
const turns = file.turns as unknown as readonly WebTurn[];
const maps = new Map(loadMaps().map((m) => [m.id, m]));

/** De los demás solo importa la casilla: un volador sin skills, que puede estar en cualquiera. */
const OTHER = 'caeda-talyss-heart';

/** Un equipo por color: la unidad que se mira (si la hay) y las demás casillas ocupadas. */
function place(map: string, teams: Readonly<Record<TeamSide, readonly { readonly at: Square; readonly build?: UnitBuild }[]>>): Match {
  const side = (list: (typeof teams)[TeamSide]) => list.map(({ at, build = neutralBuild(unit(OTHER)) }) => ({ build, square: at }));
  return createMatch({ map: maps.get(map)!, teams: { blue: side(teams.blue), red: side(teams.red) } }, ctx.lookup);
}
const at = (squares: readonly Square[]) => squares.map((s) => ({ at: s }));
const run = (match: Match, steps: readonly MatchStep[], from: MatchState) => steps.reduce((s, step) => applyStep(match, s, step).state, from);
const sorted = (squares: Iterable<string>) => [...squares].sort();

describe('movimientos en mapas con bosque y muros', () => {
  it.each(moves.map((m) => [`${m.id} (${m.video}, ${m.minute}): ${m.shows}`, m] as const))('%s', (_, m) => {
    const foe = otherSide(m.side);
    const own = [{ at: m.from, build: neutralBuild(unit(m.unit)) }, ...at(m.allies)];
    const match = place(m.map, m.side === 'blue' ? { blue: own, red: at(m.foes) } : { blue: at(m.foes), red: own });
    const id = `${m.side}-0`;
    const changes = [
      ...(m.statuses ? [{ unit: id, statuses: m.statuses }] : []),
      ...(m.bulwark ?? []).map((s) => ({ unit: `${foe}-${m.foes.indexOf(s)}`, statuses: ['bulwark'] })),
    ];
    const veins = Object.fromEntries((m.ice ?? []).map((s) => [s, { status: 'divine-vein-ice', side: foe }]));
    const adjusted = run(match, [{ type: 'adjust', changes, veins }], match.start);
    const state: MatchState = { ...adjusted, walls: Object.fromEntries((m.broken ?? []).map((s) => [s, 0])) };

    const reached = matchMoves(match, state, id);
    expect(sorted(reached)).toEqual(sorted([...m.move, m.from]));
    // El juego no pinta de rojo lo que ya está en azul ni a los aliados.
    const known = new Set<Square>([...reached, ...m.allies]);
    const attack = [...attackSquares(matchBoard(match, state, m.side), reached, match.heroes.get(id)!.range)].filter((s) => !known.has(s));
    if (m.attack) expect(sorted(attack)).toEqual(sorted(m.attack));
    if (m.reaches) expect(attack).toEqual(expect.arrayContaining([...m.reaches]));
    for (const s of m.misses ?? []) expect(attack).not.toContain(s);
  });
});

describe('golpear un muro (torneo, 2:28:01 a 2:28:13)', () => {
  // La skill con la que mueve a su aliado al acabar Canto no se ve: vale cualquiera con Reposition.
  const weapon = ctx.lookup.hero({ ...neutralBuild(unit('gullveig-seer-reborn')), skills: { weapon: 'reforged-seer', c: 'shadow-shift-4' } });
  const match = place('tight-passage', {
    blue: [{ at: 'd1', build: weapon.build }, ...at(['b4', 'a3', 'c3', 'b2'])],
    red: at(['h8', 'e10', 'g9', 'g7', 'h6']),
  });
  const hit = applyStep(match, match.start, { type: 'break-wall', unit: 'blue-0', to: 'd3', wall: 'd5' }).state;

  it('de 1 golpe, a 2 casillas: se rompe, gasta la acción y activa Canto', () => {
    expect(hit.walls).toEqual({ d5: 0 });
    expect(hit.sides.blue.actionsLeft).toBe(match.start.sides.blue.actionsLeft - 1);
    expect(hit.open?.unit).toBe('blue-0');
    expect(matchMoves(match, hit, 'blue-0', { canto: hit.open!.canto! }).has('c4')).toBe(true);
  });

  it('en la misma acción usa Canto y mueve a un aliado; después le toca al rival', () => {
    const after = applyStep(match, hit, { type: 'canto', to: 'c4', assist: 'blue-1' }).state;
    expect(matchUnit(after, 'blue-0').square).toBe('c4');
    expect(matchUnit(after, 'blue-1').square).toBe('d4');
    expect(after.sides.blue.actionsLeft).toBe(hit.sides.blue.actionsLeft);
    expect(after.phase).toBe('red');
  });
});

describe('fin de turno: zona de captura, quién empieza y final', () => {
  const points = (state: MatchState): Points => {
    const { blue, red } = state.sides;
    return { blue: { ko: blue.ko, capture: blue.capture }, red: { ko: red.ko, capture: red.capture } };
  };
  it.each(turns.map((t) => [`${t.id} (${t.video}, ${t.minute})`, t] as const))('%s', (_, t) => {
    const match = place(t.map, { blue: at(t.blue), red: at(t.red) });
    const side = (s: TeamSide): MatchSide => ({ ...match.start.sides[s], ...t.before[s], actionsLeft: t.unused?.[s] ?? 0 });
    const state: MatchState = {
      ...match.start,
      turn: t.turn,
      first: t.first ?? 'blue',
      phase: null,
      status: 'turn-over',
      sides: { blue: side('blue'), red: side('red') },
    };
    const after = applyStep(match, state, { type: 'next-turn' }).state;
    expect(points(after)).toEqual(t.after);
    if (t.next) expect(after.first).toBe(t.next);
    expect(after.result).toEqual(t.winner ? { winner: t.winner, reason: 'points' } : null);
    expect(after.turn).toBe(t.winner ? t.turn : t.turn + 1);
  });
});

it('los estados y los videos que se citan existen', () => {
  const status = (id: string): StatusData | undefined => ctx.lookup.status(id);
  for (const m of moves) for (const s of m.statuses ?? []) expect(status(s)?.id).toBe(s);
  for (const { video, minute } of [...moves, ...turns]) {
    expect(Object.keys(file.videos)).toContain(video);
    expect(minute).toMatch(/^\d:\d\d:\d\d$/);
  }
});
