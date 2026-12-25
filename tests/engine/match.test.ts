/** Reglas de la partida (docs/mecanicas/summoner-duels.md), con equipos y un mapa de prueba. */
import { describe, expect, it } from 'vitest';
import {
  MatchError,
  applyStep,
  captureCount,
  createMatch,
  equipSkills,
  forecastAttack,
  matchBoard,
  matchMoves,
  matchUnit,
  nextFirst,
  playSteps,
  sideScore,
  tileAt,
  type Match,
  type MatchSetup,
  type MatchState,
  type MatchStep,
  type Square,
  type TeamSide,
  type UnitBuild,
} from '../../src/engine';
import { loadGameData } from '../../src/data';
import { neutralBuild, skill, unit } from './fixtures';

const data = loadGameData();
const lookup = {
  hero: (build: UnitBuild) => ({ unit: unit(build.unitId), build, skills: equipSkills(build, (id) => skill(id)) }),
  status: (id: string) => data.statusesById.get(id),
};

/** Todo llano, con un muro de 1 golpe en a5 y otro de 2 en h6. */
const ROWS = ['xx......', 'xx......', '........', '........', '.......2', '1.......', '........', '........', '......xx', '......xx'];

const LANCE = 'abel-the-panther';
const SWORD = 'alfonse-prince-of-askr';
const DUO = 'alm-lovebird-duo';
const build = (id: string, skills: UnitBuild['skills'] = {}): UnitBuild => ({ ...neutralBuild(unit(id)), skills });
const swordsman = (skills: UnitBuild['skills'] = {}) => build(SWORD, { weapon: 'killing-edge-plus', ...skills });

const BLUE: readonly Square[] = ['a1', 'b1', 'c1', 'd1', 'e1'];
const RED: readonly Square[] = ['h10', 'g10', 'f10', 'e10', 'd10'];
type Team = readonly (readonly [UnitBuild, Square])[];
const five = (squares: readonly Square[], b = swordsman()): Team => squares.map((s) => [b, s]);

function match(blue: Team = five(BLUE), red: Team = five(RED)): Match {
  const team = (t: Team) => t.map(([b, square]) => ({ build: b, square }));
  return createMatch({ map: { rows: ROWS }, teams: { blue: team(blue), red: team(red) } } satisfies MatchSetup, lookup);
}

const wait = (m: Match, id: string, state = m.start): MatchStep => ({ type: 'move', unit: id, to: matchUnit(state, id).square! });
/** Aplica pasos a partir de un estado. */
const run = (m: Match, steps: readonly MatchStep[], from: MatchState = m.start) => steps.reduce((s, step) => applyStep(m, s, step).state, from);
/** Los dos equipos terminan el turno, y se pasa al siguiente. */
const passTurn = (m: Match, state: MatchState) => {
  let s = state;
  while (s.status === 'playing') s = applyStep(m, s, { type: 'end-turn' }).state;
  return applyStep(m, s, { type: 'next-turn' }).state;
};
const hurt = (unitId: string, hp: number): MatchStep => ({ type: 'adjust', changes: [{ unit: unitId, hp }] });
const points = (s: MatchState) => [s.sides.blue.ko, s.sides.blue.capture, s.sides.red.ko, s.sides.red.capture];

describe('fases y acciones', () => {
  it('empieza el azul, con 6 acciones por equipo, y se alternan', () => {
    const m = match();
    expect(m.start).toMatchObject({ turn: 1, phase: 'blue', status: 'playing' });
    const s = run(m, [wait(m, 'blue-0')]);
    expect(s.phase).toBe('red');
    expect([s.sides.blue.actionsLeft, s.sides.red.actionsLeft]).toEqual([5, 6]);
    expect(matchUnit(s, 'blue-0').acted).toBe(true);
  });

  it('no deja actuar fuera de turno, dos veces ni más lejos de lo que mueve', () => {
    const m = match();
    expect(() => run(m, [wait(m, 'red-0')])).toThrow(MatchError);
    expect(() => run(m, [wait(m, 'blue-0'), wait(m, 'red-0'), wait(m, 'blue-0')])).toThrow('ya actuó');
    expect(() => run(m, [{ type: 'move', unit: 'blue-0', to: 'a4' }])).toThrow('no puede llegar');
    expect(run(m, [{ type: 'move', unit: 'blue-0', to: 'a4', free: true }]).units['blue-0']!.square).toBe('a4');
  });

  it('no cambia el estado que recibe', () => {
    const m = match();
    const before = JSON.stringify(m.start);
    applyStep(m, m.start, { type: 'move', unit: 'blue-0', to: 'a2' });
    expect(JSON.stringify(m.start)).toBe(before);
  });

  it('si un equipo termina el turno, el otro sigue con fases seguidas', () => {
    const m = match();
    const s = run(m, [{ type: 'end-turn' }, wait(m, 'red-0'), wait(m, 'red-1')]);
    expect(s).toMatchObject({ phase: 'red', status: 'playing' });
    expect(s.sides.red.actionsLeft).toBe(4);
  });

  it('el turno acaba solo cuando los 10 han actuado, aunque queden acciones', () => {
    const m = match();
    const steps = [0, 1, 2, 3, 4].flatMap((i) => [wait(m, `blue-${i}`), wait(m, `red-${i}`)]);
    const { state, events } = playSteps(m, steps);
    expect(state).toMatchObject({ status: 'turn-over', phase: null });
    expect(state.sides.blue.actionsLeft).toBe(1);
    expect(events.at(-1)).toEqual({ type: 'turn-over' });
    expect(() => applyStep(m, state, wait(m, 'blue-0'))).toThrow('El turno ya acabó');
  });

  it('con un Duo sin usar, el equipo conserva su fase; usarlo gasta una acción y no la del héroe', () => {
    const team: Team = [[swordsman(), 'a1'], [build(DUO), 'b1'], [swordsman(), 'c1'], [swordsman(), 'd1'], [swordsman(), 'e1']];
    const m = match(team);
    const all = [0, 1, 2, 3, 4].flatMap((i) => [wait(m, `blue-${i}`), wait(m, `red-${i}`)]);
    const s = run(m, all);
    expect(s).toMatchObject({ status: 'playing', phase: 'blue' });
    const used = applyStep(m, s, { type: 'duo', unit: 'blue-1' }).state;
    expect(used.status).toBe('turn-over');
    expect(used.sides.blue.actionsLeft).toBe(0);

    const early = run(m, [{ type: 'duo', unit: 'blue-1' }]);
    expect(early.phase).toBe('red');
    expect(matchUnit(early, 'blue-1').acted).toBe(false);
    expect(() => run(m, [wait(m, 'red-0'), { type: 'duo', unit: 'blue-1' }], early)).toThrow('no puede usar');
    // Una vez por partida, también en el turno siguiente (que empieza el rojo).
    const second = [0, 1, 2, 3, 4].flatMap((i) => [wait(m, `red-${i}`), wait(m, `blue-${i}`)]);
    expect(run(m, second, passTurn(m, early))).toMatchObject({ turn: 2, status: 'turn-over' });
  });

  it('quien no es Duo ni Harmonized no tiene botón', () => {
    const m = match();
    expect(() => run(m, [{ type: 'duo', unit: 'blue-0' }])).toThrow('Duo o Harmonized');
  });

  it('una danza deja que el aliado vuelva a actuar, en una fase posterior', () => {
    const m = match();
    const s = run(m, [wait(m, 'blue-0'), { type: 'end-turn' }, { type: 'assist', unit: 'blue-1', to: 'b1', target: 'blue-0', refresh: true }]);
    expect(matchUnit(s, 'blue-0').acted).toBe(false);
    expect(run(m, [wait(m, 'blue-0')], s).sides.blue.actionsLeft).toBe(3);
  });

  it('6 acciones es el tope, aunque queden héroes que puedan actuar', () => {
    const m = match();
    const dance = (state: MatchState) =>
      run(m, [{ type: 'assist', unit: 'blue-1', to: 'b1', target: 'blue-0', refresh: true, changes: [{ unit: 'blue-1', acted: false }] }], state);
    let s = run(m, [wait(m, 'blue-0'), { type: 'end-turn' }]);
    for (let i = 0; i < 5; i++) s = dance(s);
    expect(s.sides.blue.actionsLeft).toBe(0);
    expect(s.status).toBe('turn-over');
  });
});

describe('quién empieza el turno siguiente', () => {
  const played = (blue: number, red: number) => {
    const m = match();
    const steps: MatchStep[] = [];
    for (let i = 0; i < Math.max(blue, red); i++) {
      if (i < blue) steps.push(wait(m, `blue-${i}`));
      if (i === blue) steps.push({ type: 'end-turn' });
      if (i < red) steps.push(wait(m, `red-${i}`));
      if (i === red) steps.push({ type: 'end-turn' });
    }
    return { m, state: run(m, steps) };
  };

  it('el que acaba con más acciones sin usar', () => {
    const other = played(2, 4);
    expect(nextFirst(other.m, other.state)).toBe('blue');
    const { m, state } = played(4, 2);
    expect(nextFirst(m, state)).toBe('red');
    expect(passTurn(m, state)).toMatchObject({ turn: 2, first: 'red', phase: 'red' });
  });

  it('con empate, el mismo del turno anterior', () => {
    const { m, state } = played(4, 2);
    const second = passTurn(m, state);
    expect(passTurn(m, second)).toMatchObject({ turn: 3, first: 'red' });
  });

  it('las acciones vuelven a 6 en cada turno, aunque hayan caído héroes', () => {
    const { m, state } = played(3, 3);
    const s = passTurn(m, run(m, [{ type: 'adjust', changes: [{ unit: 'red-1', hp: 0 }] }], state));
    expect([s.sides.blue.actionsLeft, s.sides.red.actionsLeft]).toEqual([6, 6]);
  });
});

describe('puntos', () => {
  const duel = (attacker: string, target: string) => {
    const m = match(
      [[swordsman(), 'a4'], [swordsman(), 'c4'], [swordsman(), 'a1'], [swordsman(), 'b1'], [swordsman(), 'c1']],
      [[swordsman(), 'b4'], [swordsman(), 'd4'], [swordsman(), 'h10'], [swordsman(), 'g10'], [swordsman(), 'f10']],
    );
    return { m, state: run(m, [hurt(target, 1), { type: 'attack', unit: attacker, to: matchUnit(m.start, attacker).square!, target }]) };
  };

  it.each([
    ['blue-1', 'red-1', 2],
    ['blue-0', 'red-0', 4],
    ['blue-1', 'red-0', 3],
  ])('%s derrota a %s: %i puntos', (attacker, target, expected) => {
    const { state } = duel(attacker, target);
    expect(matchUnit(state, target)).toMatchObject({ square: null, hp: 0 });
    expect(points(state)).toEqual([expected, 0, 0, 0]);
  });

  it('quien muere en el contraataque da los puntos al que se defendía', () => {
    const m = match([[swordsman(), 'a4'], ...five(BLUE.slice(1))], [[swordsman(), 'b4'], ...five(RED.slice(1))]);
    const s = run(m, [hurt('blue-0', 1), { type: 'attack', unit: 'blue-0', to: 'a4', target: 'red-0' }]);
    expect(points(s)).toEqual([0, 0, 4, 0]);
    expect(s.phase).toBe('red');
  });

  it('captura: +2 al acabar el turno con 2 héroes más en la zona', () => {
    const zone = (blue: readonly Square[], red: readonly Square[]) =>
      match(five([...blue, ...BLUE.slice(blue.length)]), five([...red, ...RED.slice(red.length)]));
    const two = zone(['c4', 'd4'], []);
    expect(captureCount(two, two.start)).toEqual({ count: { blue: 2, red: 0 }, side: 'blue' });
    expect(points(passTurn(two, two.start))).toEqual([0, 2, 0, 0]);
    const lead1 = zone(['c4', 'd4'], ['e6']);
    expect(captureCount(lead1, lead1.start).side).toBeNull();
    const red = zone(['c4'], ['e6', 'f6', 'g7']);
    expect(points(passTurn(red, red.start))).toEqual([0, 0, 0, 2]);
  });
});

describe('final', () => {
  it('derrotar a los 5 termina la partida al momento, sin contar la captura', () => {
    const m = match(five(['c4', 'd4', 'c1', 'd1', 'e1']));
    const s = run(m, [{ type: 'adjust', changes: [0, 1, 2, 3, 4].map((i) => ({ unit: `red-${i}`, hp: 0, by: 'blue-1' })) }]);
    expect(s).toMatchObject({ status: 'finished', phase: null, result: { winner: 'blue', reason: 'defeat' } });
    expect(points(s)).toEqual([11, 0, 0, 0]);
    expect(() => applyStep(m, s, { type: 'next-turn' })).toThrow('ya terminó');
  });

  const afterFive = (m: Match, state = m.start) => {
    let s = state;
    for (let i = 0; i < 5; i++) s = passTurn(m, s);
    return s;
  };

  it('tras el turno 5 gana quien tiene más puntos; si empatan, es empate', () => {
    const m = match();
    expect(afterFive(m)).toMatchObject({ status: 'finished', turn: 5, result: { winner: null, reason: 'points' } });
    const ahead = run(m, [{ type: 'adjust', changes: [{ unit: 'blue-3', hp: 0 }] }]);
    expect(afterFive(m, ahead).result).toEqual({ winner: 'red', reason: 'points' });
  });

  it('la captura del turno 5 también cuenta', () => {
    const m = match(five(['c4', 'd4', 'c1', 'd1', 'e1']));
    const s = afterFive(m);
    expect(sideScore(s.sides.blue)).toBe(10);
    expect(s.result?.winner).toBe('blue');
  });
});

describe('lo que pasa de una acción a otra', () => {
  const near = () => match([[swordsman({ special: 'moonbow' }), 'c4'], ...five(BLUE.slice(1))], [[swordsman({ special: 'moonbow' }), 'c6'], ...five(RED.slice(1))]);

  it('los HP y el contador del Special', () => {
    const m = near();
    const order = { unit: 'blue-0', to: 'c5' as Square, target: 'red-0' };
    const { attacker, defender } = forecastAttack(m, m.start, order);
    const s = run(m, [{ type: 'attack', ...order }]);
    expect(matchUnit(s, 'blue-0')).toMatchObject({ square: 'c5', hp: attacker.hpFinal, specialCount: attacker.specialCountEnd, acted: true });
    expect(matchUnit(s, 'red-0')).toMatchObject({ hp: defender.hpFinal, specialCount: defender.specialCountEnd, acted: false });
    expect(attacker.hpFinal).toBeLessThan(attacker.maxHp);
    const next = forecastAttack(m, s, { unit: 'red-0', to: 'c6', target: 'blue-0' });
    expect([next.attacker.hpStart, next.defender.hpStart]).toEqual([defender.hpFinal, attacker.hpFinal]);
    expect(next.attacker.specialCountStart).toBe(defender.specialCountEnd);
  });

  it('los bonus se quitan al empezar el turno; las penalizaciones, al actuar', () => {
    const m = match();
    const set: MatchStep = {
      type: 'adjust',
      changes: ['blue-0', 'blue-1'].map((u) => ({
        unit: u,
        bonuses: { atk: 6 },
        penalties: { def: 7 },
        statuses: ['empathy', 'panic'],
        greatTalent: { atk: 4 },
      })),
    };
    const acted = run(m, [set, wait(m, 'blue-0')]);
    expect(matchUnit(acted, 'blue-0')).toMatchObject({ bonuses: { atk: 6 }, penalties: {}, statuses: ['empathy'] });
    expect(matchUnit(acted, 'blue-1')).toMatchObject({ penalties: { def: 7 }, statuses: ['empathy', 'panic'] });
    const next = passTurn(m, acted);
    expect(matchUnit(next, 'blue-0')).toMatchObject({ bonuses: {}, penalties: {}, statuses: [], greatTalent: { atk: 4 } });
    // Acabar el turno sin haber actuado cuenta como esperar.
    expect(matchUnit(next, 'blue-1')).toMatchObject({ bonuses: {}, penalties: {}, statuses: [] });
  });

  it('en el combate cuentan los bonus, las penalizaciones y los estados de la unidad', () => {
    const m = near();
    const order = { unit: 'blue-0', to: 'c5' as Square, target: 'red-0' };
    const s = run(m, [{ type: 'adjust', changes: [{ unit: 'blue-0', bonuses: { atk: 6 }, statuses: ['panic'] }, { unit: 'red-0', penalties: { def: 5 } }] }]);
    const [before, after] = [forecastAttack(m, m.start, order), forecastAttack(m, s, order)];
    expect(after.attacker.statsBeforeCombat.atk).toBe(before.attacker.statsBeforeCombat.atk - 6);
    expect(after.defender.statsBeforeCombat.def).toBe(before.defender.statsBeforeCombat.def - 5);
  });

  it('sabe si es el primer combate del turno: el primero que inicia y el primero en que la atacan', () => {
    const m = match([[swordsman(), 'c4'], [swordsman(), 'd5'], ...five(BLUE.slice(2))], [[swordsman(), 'c5'], ...five(RED.slice(1))]);
    const s = run(m, [{ type: 'attack', unit: 'blue-0', to: 'c4', target: 'red-0' }]);
    expect(matchUnit(s, 'blue-0')).toMatchObject({ attacks: 1, defenses: 0, foughtBefore: false });
    expect(matchUnit(s, 'red-0')).toMatchObject({ attacks: 0, defenses: 1, farDefenses: 0 });
    expect(matchUnit(passTurn(m, s), 'red-0')).toMatchObject({ defenses: 0, foughtBefore: true });
  });
});

describe('muros con número', () => {
  it('atacarlos gasta la acción y les quita un golpe; rotos, son llano', () => {
    const m = match([[swordsman(), 'a4'], ...five(BLUE.slice(1))], [[swordsman(), 'h7'], [swordsman(), 'g6'], ...five(RED.slice(2))]);
    const s = run(m, [
      { type: 'break-wall', unit: 'blue-0', to: 'a4', wall: 'a5' },
      { type: 'break-wall', unit: 'red-0', to: 'h7', wall: 'h6' },
    ]);
    expect(tileAt(matchBoard(m, s), 'a5')).toEqual({ terrain: 'plain' });
    expect(tileAt(matchBoard(m, s), 'h6')).toEqual({ terrain: 'wall', hits: 1 });
    expect(s.sides.blue.actionsLeft).toBe(5);
    const broken = run(m, [{ type: 'end-turn' }, { type: 'break-wall', unit: 'red-1', to: 'g6', wall: 'h6' }], s);
    expect(tileAt(matchBoard(m, broken), 'h6')).toEqual({ terrain: 'plain' });
    // Sigue roto en el turno siguiente, y ya se puede pasar.
    expect(matchMoves(m, passTurn(m, broken), 'red-0').has('h5')).toBe(true);
    expect(tileAt(m.board, 'h6')).toEqual({ terrain: 'wall', hits: 2 });
    expect(() => run(m, [{ type: 'break-wall', unit: 'blue-0', to: 'a4', wall: 'b4' }])).toThrow('no hay un muro');
  });
});

describe('Cadenza y Canto (la acción sigue abierta)', () => {
  const setup = () =>
    match(
      [[swordsman(), 'c4'], ...five(BLUE.slice(1))],
      [[build(LANCE, { weapon: 'silver-lance-plus' }), 'c6'], [swordsman(), 'e5'], ...five(RED.slice(2))],
    );
  const attack = (more: object = {}): MatchStep => ({ type: 'attack', unit: 'blue-0', to: 'c5', target: 'red-0', continues: true, ...more });

  it('combate, Cadenza y Canto gastan una sola acción', () => {
    const m = setup();
    const opened = run(m, [hurt('red-0', 1), attack()]);
    expect(opened).toMatchObject({ phase: 'blue', open: { unit: 'blue-0', spacesMoved: 1 } });
    expect(() => run(m, [wait(m, 'blue-1')], opened)).toThrow('no ha terminado su acción');
    const s = run(m, [{ type: 'cadenza', target: 'red-1', continues: true }, { type: 'canto', to: 'c3' }], opened);
    expect(s).toMatchObject({ phase: 'red', open: null });
    expect(s.sides.blue.actionsLeft).toBe(5);
    expect(matchUnit(s, 'blue-0').square).toBe('c3');
  });

  it('las penalizaciones se quitan antes del combate de Cadenza, que no es el primero del turno', () => {
    const m = setup();
    const opened = run(m, [{ type: 'adjust', changes: [{ unit: 'blue-0', penalties: { atk: 7 } }] }, hurt('red-0', 1), attack()]);
    expect(matchUnit(opened, 'blue-0')).toMatchObject({ penalties: {}, attacks: 1 });
  });

  it('se puede cerrar sin usarlos, y no hay nada que abrir si la unidad cae', () => {
    const m = setup();
    expect(run(m, [hurt('red-0', 1), attack(), { type: 'done' }]).phase).toBe('red');
    expect(run(m, [hurt('blue-0', 1), attack({ to: 'c5' })]).open).toBeNull();
    expect(() => run(m, [{ type: 'canto', to: 'c3' }])).toThrow('ninguna acción abierta');
  });
});

describe('ajustes a mano', () => {
  it('no gastan acciones, y dos unidades pueden cambiarse el sitio', () => {
    const m = match();
    const s = run(m, [{ type: 'adjust', changes: [{ unit: 'blue-0', square: 'b1' }, { unit: 'blue-1', square: 'a1', hp: 5 }] }]);
    expect([matchUnit(s, 'blue-0').square, matchUnit(s, 'blue-1').square, matchUnit(s, 'blue-1').hp]).toEqual(['b1', 'a1', 5]);
    expect(s).toMatchObject({ phase: 'blue' });
    expect(s.sides.blue.actionsLeft).toBe(6);
  });

  it.each([
    ['dos en la misma casilla', { unit: 'blue-0', square: 'b1' as Square }],
    ['un muro', { unit: 'blue-0', square: 'a5' as Square }],
    ['HP de más', { unit: 'blue-0', hp: 99 }],
    ['un contador sin Special', { unit: 'blue-0', specialCount: 1 }],
    ['un estado que no existe', { unit: 'blue-0', statuses: ['nada'] }],
  ])('rechaza %s', (_what, change) => {
    const m = match();
    expect(() => run(m, [{ type: 'adjust', changes: [change] }])).toThrow(MatchError);
  });

  it('con el turno acabado, dejar que alguien vuelva a actuar lo reabre', () => {
    const m = match();
    const all = [0, 1, 2, 3, 4].flatMap((i) => [wait(m, `blue-${i}`), wait(m, `red-${i}`)]);
    const s = run(m, [...all, { type: 'adjust', changes: [{ unit: 'red-2', acted: false }] }]);
    expect(s).toMatchObject({ status: 'playing', phase: 'red' });
  });
});

describe('repetir la partida', () => {
  it('los mismos pasos, guardados como JSON, dan el mismo estado', () => {
    const m = match([[swordsman(), 'c4'], ...five(BLUE.slice(1))], [[swordsman(), 'c6'], ...five(RED.slice(1))]);
    const steps: MatchStep[] = [
      { type: 'attack', unit: 'blue-0', to: 'c5', target: 'red-0' },
      { type: 'move', unit: 'red-1', to: 'g8' },
      { type: 'end-turn' },
      { type: 'end-turn' },
      { type: 'next-turn' },
    ];
    const once = playSteps(m, steps).state;
    const twice = playSteps(m, JSON.parse(JSON.stringify(steps)) as MatchStep[]).state;
    expect(twice).toEqual(once);
    expect(JSON.parse(JSON.stringify(once))).toEqual(once);
  });

  it('dice qué paso falla', () => {
    const m = match();
    const side: TeamSide = 'blue';
    expect(() => playSteps(m, [wait(m, `${side}-0`), wait(m, `${side}-1`)])).toThrow('Paso 2 (move)');
  });
});
