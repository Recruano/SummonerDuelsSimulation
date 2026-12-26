/**
 * Los efectos de mapa (docs/mecanicas/mapa.md §8–§11) con skills inventadas:
 * momentos, movimiento, Canto, Cadenza, Styles, asistencias, botones y Divine
 * Veins. Las skills de verdad se prueban en los demás archivos de esta carpeta.
 */
import { describe, expect, it } from 'vitest';
import {
  applyStep,
  createMatch,
  assistProblem,
  cantoLeft,
  cantoMoves,
  matchMoves,
  matchUnit,
  styleOf,
  type AssistKind,
  type AssistSkillData,
  type ButtonData,
  type MapBlock,
  type MapEffect,
  type MapProperty,
  type Match,
  type MatchState,
  type MatchStep,
  type PassiveSkillData,
  type SkillCondition,
  type SkillData,
  type SkillEffectBlock,
  type Square,
  type UnitBuild,
  type UnitChange,
} from '../../src/engine';
import { loadGameData } from '../../src/data';
import { neutralBuild, skill, unit } from './fixtures';

const data = loadGameData();

const INFANTRY = 'alfonse-prince-of-askr'; // espada, alcance 1, 2 de movimiento
const ARCHER = 'norne-the-volunteer'; // arco, alcance 2
const CAVALRY = 'sigurd-legacy-of-justice';
const DUO = 'alm-lovebird-duo';
const WOLF = 'nailah-unflinching-eye';
const SWORD = 'silver-sword-plus';
const FANG = { ...skill(SWORD), id: 'test-fang', canUseWeapon: ['blue-beast'] } as SkillData;
/** Todo llano; las esquinas quedan fuera. */
const ROWS = ['xx......', 'xx......', '........', '........', '........', '........', '........', '........', '......xx', '......xx'];
const LEFT: readonly Square[] = ['a1', 'b1', 'c1', 'd1', 'e1'];
const RIGHT: readonly Square[] = ['h10', 'g10', 'f10', 'e10', 'd10'];

interface Hero {
  readonly at?: Square;
  readonly id?: string;
  readonly skills?: readonly (string | SkillData)[];
}

const passive = (id: string, effects: readonly SkillEffectBlock[]): PassiveSkillData =>
  ({ id, name: id, wikiPage: '(ficticio)', slot: 'c', exclusive: false, effects }) as PassiveSkillData;
/** Una skill que hace eso en ese momento del mapa. */
const on = (id: string, at: MapBlock['at'][number], then: readonly MapEffect[], more: Partial<MapBlock> = {}) => passive(id, [{ when: 'on-map', at: [at], then, ...more }]);
/** Una skill que deja hacer eso mientras se cumpla la condición. */
const can = (id: string, then: readonly MapProperty[], cond?: SkillCondition) => passive(id, [{ when: 'always', ...(cond ? { if: cond } : {}), then }]);
const afterCombat = (id: string, then: readonly object[]) => passive(id, [{ when: 'after-combat', then } as unknown as SkillEffectBlock]);
const assist = (kind: AssistKind, effects: readonly SkillEffectBlock[]): AssistSkillData =>
  ({ id: `test-${kind}`, name: `Test ${kind}`, wikiPage: '(ficticio)', slot: 'assist', exclusive: false, assistKind: [kind], effects }) as AssistSkillData;

function setUp(blue: readonly Hero[], red: readonly Hero[] = [], button?: ButtonData): Match {
  const heroes = new Map<UnitBuild, { unit: ReturnType<typeof unit>; build: UnitBuild; skills: readonly SkillData[] }>();
  const team = (list: readonly Hero[], starts: readonly Square[]) =>
    starts.map((start, i) => {
      const { at = start, id = INFANTRY, skills = [] } = list[i] ?? {};
      const build = neutralBuild(unit(id));
      // Cada skill inventada va en una ranura distinta.
      const slots = (['c', 'b', 'a', 'x'] as const).values();
      const own = skills.map((s) => (typeof s === 'string' ? skill(s) : s.slot === 'c' ? ({ ...s, slot: slots.next().value } as SkillData) : s));
      heroes.set(build, { unit: unit(id), build, skills: own });
      return { build, square: at };
    });
  return createMatch(
    { map: { rows: ROWS }, teams: { blue: team(blue, LEFT), red: team(red, RIGHT) } },
    { hero: (b) => heroes.get(b)!, status: (id) => data.statusesById.get(id), button: (id) => (button?.unitId === id ? button : undefined) },
  );
}

const run = (m: Match, steps: readonly MatchStep[], from: MatchState = m.start) => steps.reduce((s, step) => applyStep(m, s, step).state, from);
const adjust = (...changes: UnitChange[]): MatchStep => ({ type: 'adjust', changes });
const attack = (id: string, to: Square, target: string, more: object = {}): MatchStep => ({ type: 'attack', unit: id, to, target, ...more });
const move = (id: string, to: Square): MatchStep => ({ type: 'move', unit: id, to });
const nextTurn = (m: Match, state: MatchState) => {
  let s = state;
  while (s.status === 'playing') s = applyStep(m, s, s.open ? { type: 'done' } : { type: 'end-turn' }).state;
  return applyStep(m, s, { type: 'next-turn' }).state;
};
const at = (m: Match, id: string, state = m.start) => matchUnit(state, id);
const reaches = (m: Match, id: string, to: Square, state = m.start) => matchMoves(m, state, id).has(to);
const status = (target: MapEffect extends { target: infer T } ? T : never, id: string) => ({ type: 'inflict-status', target, status: id }) as MapEffect;
const bonus = (target: object | 'unit' | 'ally', stats: object, type = 'stat-bonus') => ({ type, target, stats }) as MapEffect;
const ALLIES = { who: 'allies' } as const;
const FOES = { who: 'foes' } as const;

describe('al empezar el turno', () => {
  it('los dos equipos a la vez, desde el turno 1, y los mayores bonus no se suman', () => {
    const m = setUp(
      [{ at: 'c4', skills: [on('hone', 'start-of-turn', [bonus({ ...ALLIES, within: 1 }, { atk: 6 })])] }, { at: 'c5', skills: [on('rouse', 'start-of-turn', [bonus('unit', { atk: 4, def: 4 })])] }],
      [{ at: 'c7', skills: [on('ploy', 'start-of-turn', [bonus({ ...FOES, nearest: true }, { res: 7 }, 'stat-penalty'), status({ ...FOES, nearest: true } as never, 'panic')])] }],
    );
    expect(at(m, 'blue-1')).toMatchObject({ bonuses: { atk: 6, def: 4 }, penalties: { res: 7 }, statuses: ['panic'] });
    expect(at(m, 'blue-0')).toMatchObject({ bonuses: {}, penalties: {}, statuses: [] });
  });

  it('lo de "después del inicio de turno" ya ve lo anterior; False Start frena el turno pero no la fase', () => {
    const later = passive('later', [
      { when: 'on-map', at: ['after-start-of-turn'], if: { type: 'has-bonus', who: 'unit' } as unknown as SkillCondition, then: [status('unit' as never, 'gallop')] },
    ]);
    const both = passive('both', [
      { when: 'on-map', at: ['start-of-turn'], then: [bonus('unit', { atk: 6 })] },
      { when: 'on-map', at: ['start-of-phase'], then: [bonus('unit', { spd: 6 })] },
    ]);
    const m = setUp([{ skills: [both] }, { skills: [later] }], [{ skills: [] }]);
    expect(at(m, 'blue-0').bonuses).toEqual({ atk: 6, spd: 6 });
    const next = nextTurn(m, run(m, [move('blue-0', 'a1'), adjust({ unit: 'blue-0', statuses: ['false-start'] })]));
    expect(at(m, 'blue-0', next).bonuses).toEqual({ spd: 6 });
  });

  it('"una vez por mapa" no vuelve en el turno siguiente; "por turno", sí', () => {
    const once = (per: 'turn' | 'map') => on(per, 'start-of-turn', [{ type: 'special-count', target: 'unit', change: -1 }], { limit: { times: 1, per } });
    const m = setUp([{ skills: [once('turn'), 'moonbow'] }, { skills: [once('map'), 'moonbow'] }]);
    const later = nextTurn(m, run(m, [adjust({ unit: 'blue-0', specialCount: 2 }, { unit: 'blue-1', specialCount: 2 })]));
    expect([at(m, 'blue-0', later).specialCount, at(m, 'blue-1', later).specialCount]).toEqual([1, 2]);
  });

  it('las bestias se transforman sin aliados al lado, o solo con bestias', () => {
    const m = setUp([{ at: 'c4', id: WOLF, skills: [FANG] }, { at: 'c5' }, { at: 'g3', id: WOLF, skills: [FANG] }]);
    expect([at(m, 'blue-0').flags, at(m, 'blue-2').flags]).toEqual([[], ['transformed']]);
  });

  it('quitar N efectos sigue el orden de la lista del juego, no el de llegada', () => {
    const cure = on('cure', 'after-acting', [{ type: 'neutralize-effects', target: { ...ALLIES }, kind: 'penalty', count: 2 }]);
    const m = setUp([{ skills: [cure] }, {}]);
    const s = run(m, [adjust({ unit: 'blue-1', statuses: ['guard', 'gravity', 'panic'], penalties: { atk: 5 } }), move('blue-0', 'a1')]);
    expect(at(m, 'blue-1', s)).toMatchObject({ statuses: ['guard'], penalties: { atk: 5 } });
  });
});

describe('Great Talent', () => {
  it('se acumula hasta el máximo de la skill y no baja lo que ya hubiera', () => {
    const m = setUp([{ skills: [on('talent', 'start-of-turn', [{ type: 'great-talent', target: 'unit', stats: { atk: 4 }, max: 6 }])] }]);
    const second = nextTurn(m, m.start);
    expect([at(m, 'blue-0'), at(m, 'blue-0', second)].map((u) => u.greatTalent.atk)).toEqual([4, 6]);
    const high = nextTurn(m, run(m, [adjust({ unit: 'blue-0', greatTalent: { atk: 9 } })]));
    expect(at(m, 'blue-0', high).greatTalent.atk).toBe(9);
  });
});

describe('movimiento', () => {
  it('Bulwark frena en las casillas a tanta distancia como el alcance de quien se mueve; Pass, no', () => {
    const wall = can('wall', [{ type: 'obstruct', range1: 1, range2: 2 }]);
    const m = setUp([{ at: 'c4' }, { at: 'e4', id: ARCHER }, { at: 'g4', skills: [can('pass', [{ type: 'pass' }])] }], [{ at: 'c6', skills: [wall] }, { at: 'e7', skills: [wall] }, { at: 'g6', skills: [wall] }]);
    expect([reaches(m, 'blue-0', 'c5'), reaches(m, 'blue-0', 'b5')]).toEqual([true, true]);
    const far = run(m, [adjust(...['blue-0', 'blue-1', 'blue-2'].map((id) => ({ unit: id, movement: { bonus: 2 } })))]);
    expect([reaches(m, 'blue-0', 'b6', far), reaches(m, 'blue-0', 'b7', far)]).toEqual([true, false]);
    expect([reaches(m, 'blue-1', 'e5', far), reaches(m, 'blue-1', 'e6', far)]).toEqual([true, false]);
    expect(reaches(m, 'blue-2', 'g7', far)).toBe(true);
  });

  it('teletransportes: junto a un aliado, guiado por otro, y Warp Bubble los impide', () => {
    const near = can('orders', [{ type: 'warp', near: { ...ALLIES, within: 5 }, within: 1 }]);
    const guide = can('guide', [{ type: 'guide', who: { ...ALLIES, within: 9 }, within: 1 }]);
    const m = setUp([{ at: 'c3', skills: [near] }, { at: 'c7' }, { at: 'f4', skills: [guide] }, { at: 'a1' }]);
    expect([reaches(m, 'blue-0', 'c8'), reaches(m, 'blue-0', 'c6')]).toEqual([true, true]);
    expect(reaches(m, 'blue-3', 'f5')).toBe(true);
    const bubble = setUp([{ at: 'c3', skills: [near] }, { at: 'c7' }], [{ at: 'c9', skills: [can('bubble', [{ type: 'block-warps', within: 2 }])] }]);
    expect([reaches(bubble, 'blue-0', 'c8'), reaches(bubble, 'blue-0', 'c6')]).toEqual([false, true]);
  });

  it('Gravity manda sobre el movimiento de más; Stall solo actúa si lo hay', () => {
    const m = setUp([{ at: 'd4' }]);
    const with_ = (...statuses: string[]) => run(m, [adjust({ unit: 'blue-0', statuses })]);
    expect(reaches(m, 'blue-0', 'd7', with_('mobility-increased'))).toBe(true);
    expect(reaches(m, 'blue-0', 'd6', with_('stall'))).toBe(true);
    expect(reaches(m, 'blue-0', 'd6', with_('stall', 'mobility-increased'))).toBe(false);
    expect(reaches(m, 'blue-0', 'd6', with_('gravity'))).toBe(false);
  });

  it('Pathfinder deja pasar por la casilla del aliado sin gastar, y Charge va en línea recta', () => {
    const m = setUp([{ at: 'd4' }, { at: 'd5', skills: [can('path', [{ type: 'pathfinder' }])] }, { at: 'f3', skills: [can('charge', [{ type: 'charge', spaces: 3 }])] }], [{ at: 'f5' }]);
    expect(reaches(m, 'blue-0', 'd7')).toBe(true);
    expect([reaches(m, 'blue-2', 'c3'), reaches(m, 'blue-2', 'f6')]).toEqual([true, false]);
  });
});

describe('Canto', () => {
  const canto = (more: object) => can('canto', [{ type: 'canto', spaces: 1, ...more } as MapProperty]);
  const rally = assist('rally', [{ when: 'on-map', at: ['assist'], assist: { as: 'used' }, then: [bonus('ally', { atk: 6 })] }]);
  const open = (more: object, to: Square = 'c4', statuses: string[] = []) => {
    const m = setUp([{ at: 'c3', skills: [rally, canto(more)] }, { at: 'c5' }]);
    return { m, s: run(m, [adjust({ unit: 'blue-0', statuses }), { type: 'assist', unit: 'blue-0', to, target: 'blue-1' }]) };
  };

  it('fijo, lo que le quedaba por mover o lo que se movió, y vale el mayor', () => {
    const spaces = (more: object) => { const { m, s } = open(more); return cantoLeft(m, s); };
    expect(spaces({ spaces: 2 })).toBe(2);
    expect(spaces({ spaces: 'remaining', plus: 1 })).toBe(2); // movió 1 de 2
    expect(spaces({ spaces: 'distance', plus: 3, max: 3 })).toBe(3);
  });

  it('sin moverse: el fijo y el restante sirven; el de "lo que se movió" acaba la acción si no trae +1', () => {
    const still = (more: object) => {
      const m = setUp([{ at: 'c4', skills: [rally, canto(more)] }, { at: 'c5' }]);
      const s = run(m, [{ type: 'assist', unit: 'blue-0', to: 'c4', target: 'blue-1' }]);
      return [cantoLeft(m, s), at(m, 'blue-0', s).acted, s.phase];
    };
    expect(still({ spaces: 1 })).toEqual([1, true, 'blue']);
    expect(still({ spaces: 'remaining', max: 1 })).toEqual([1, true, 'blue']);
    expect(still({ spaces: 'distance', plus: 1 })).toEqual([1, true, 'blue']);
    expect(still({ spaces: 'distance' })).toEqual([null, true, 'red']);
  });

  it('Canto Control lo deja en 1 casilla a alcance 1', () => {
    const { m, s } = open({ spaces: 3 }, 'c4', ['canto-control']);
    expect(cantoLeft(m, s)).toBe(1);
    expect(() => run(m, [{ type: 'canto', to: 'c2' }], s)).toThrow('no llega');
    expect(at(m, 'blue-0', run(m, [{ type: 'canto', to: 'c3' }], s)).square).toBe('c3');
  });

  it('una vez por turno, y no después de solo moverse', () => {
    const { m, s } = open({ spaces: 2 });
    const done = run(m, [{ type: 'canto', to: 'c2' }, { type: 'end-turn' }, adjust({ unit: 'blue-0', acted: false })], s);
    const again = run(m, [{ type: 'assist', unit: 'blue-0', to: 'c4', target: 'blue-1' }], done);
    expect(again.open).toBeNull();
    expect(run(m, [move('blue-0', 'c2')]).open).toBeNull();
  });

  it('lo de "después de actuar" llega tras Canto, desde la casilla nueva', () => {
    const m = setUp([{ at: 'c3', skills: [rally, canto({}), on('smoke', 'after-acting', [bonus({ ...FOES, within: 2 }, { atk: 5 }, 'stat-penalty')])] }, { at: 'c5' }], [{ at: 'e5' }]);
    const s = run(m, [{ type: 'assist', unit: 'blue-0', to: 'c4', target: 'blue-1' }]);
    expect(at(m, 'red-0', s).penalties).toEqual({});
    expect(at(m, 'red-0', run(m, [{ type: 'canto', to: 'd4' }], s)).penalties).toEqual({ atk: 5 });
    expect(at(m, 'red-0', run(m, [{ type: 'canto', to: 'c3' }], s)).penalties).toEqual({});
  });
});

describe('otra acción, Cadenza y Styles', () => {
  const weak: UnitChange = { unit: 'red-0', hp: 1 };
  const again = (id: string, more: object = {}) => afterCombat(id, [{ type: 'another-action', target: 'unit', ...more }]);

  it('una vez por turno; con dos a la vez se gasta solo la que la da', () => {
    const m = setUp([{ at: 'c4', skills: [SWORD, again('first'), again('second', { priority: true })] }], [{ at: 'c6' }, { at: 'c7' }, { at: 'c8' }]);
    const s1 = run(m, [adjust(weak), attack('blue-0', 'c5', 'red-0'), { type: 'end-turn' }]);
    expect(at(m, 'blue-0', s1)).toMatchObject({ acted: false, hasActed: true, used: { 'second#again': 1 } });
    const s2 = run(m, [adjust({ unit: 'red-1', hp: 1 }), attack('blue-0', 'c6', 'red-1')], s1);
    expect(at(m, 'blue-0', s2)).toMatchObject({ acted: false, used: { 'second#again': 1, 'first#again': 1 } });
    const s3 = run(m, [adjust({ unit: 'red-2', hp: 1 }), attack('blue-0', 'c7', 'red-2')], s2);
    expect(at(m, 'blue-0', s3).acted).toBe(true);
    expect(s3.sides.blue.actionsLeft).toBe(3);
  });

  it('con otra acción no hay Canto hasta la siguiente', () => {
    const m = setUp([{ at: 'c4', skills: [SWORD, again('x'), can('y', [{ type: 'canto', spaces: 2 }])] }], [{ at: 'c6' }, { at: 'c7' }]);
    const s = run(m, [adjust(weak), attack('blue-0', 'c5', 'red-0')]);
    expect(s.open).toBeNull();
    const second = run(m, [{ type: 'end-turn' }, adjust({ unit: 'red-1', hp: 1 }), attack('blue-0', 'c6', 'red-1')], s);
    expect(cantoLeft(m, second)).toBe(2);
  });

  it('Cadenza: solo contra rivales a su distancia, una por turno y equipo, y no gasta otra acción', () => {
    const cadenza = afterCombat('cadenza', [{ type: 'cadenza', within: 2 }]);
    const m = setUp([{ at: 'c4', skills: [SWORD, cadenza] }, { at: 'f4', skills: [SWORD, cadenza] }], [{ at: 'c6' }, { at: 'd6' }, { at: 'f6' }, { at: 'g5' }]);
    const s = run(m, [adjust(weak), attack('blue-0', 'c5', 'red-0')]);
    expect(s.open?.cadenza).toEqual(['red-1']);
    expect(() => run(m, [{ type: 'cadenza', target: 'red-2' }], s)).toThrow('no llega');
    const closed = run(m, [{ type: 'cadenza', target: 'red-1' }, { type: 'end-turn' }, adjust({ unit: 'red-2', hp: 1 }), attack('blue-1', 'f5', 'red-2')], s);
    expect(closed.open).toBeNull();
    expect(closed.sides.blue).toMatchObject({ actionsLeft: 4, cadenzas: 1 });
  });

  describe('Cadenza y Canto', () => {
    const cadenza = afterCombat('cadenza', [{ type: 'cadenza', within: 2 }]);
    const canto = can('canto', [{ type: 'canto', spaces: 2 }]);
    const start = (skills: SkillData[], second: Square) => {
      const m = setUp([{ at: 'c4', skills: [SWORD, cadenza, ...skills] }], [{ at: 'c6' }, { at: second }]);
      return { m, s: run(m, [adjust(weak), attack('blue-0', 'c5', 'red-0')]) };
    };
    const end = { type: 'end-cadenza' } as const;

    it('con Cadenza pendiente no hay Canto; llega al usarla o al terminarla', () => {
      const { m, s } = start([canto], 'd6');
      expect([cantoLeft(m, s), cantoMoves(m, s).size]).toEqual([null, 0]);
      expect(at(m, 'blue-0', s).cantoUsed).toBe(false);
      for (const step of [end, { type: 'cadenza', target: 'red-1' } as const]) {
        const after = run(m, [step], s);
        expect(after.open).toMatchObject({ cadenza: [], cadenzaSquares: [], canto: 2 });
        expect(cantoMoves(m, after).has('c4')).toBe(true);
        expect(after.sides.blue.actionsLeft).toBe(5);
      }
    });

    it('sin nadie al alcance de Cadenza va directamente a Canto, y el equipo la conserva', () => {
      const { m, s } = start([canto], 'g8');
      expect(s.open).toMatchObject({ cadenza: [], canto: 2 });
      expect(s.sides.blue.cadenzas).toBe(0);
      expect(() => run(m, [end], s)).toThrow('No hay ninguna Cadenza');
    });

    it('terminarla sin Canto acaba la acción, y con otra acción la recibe', () => {
      const plain = start([], 'd6');
      const closed = run(plain.m, [end], plain.s);
      expect([closed.open, closed.phase, at(plain.m, 'blue-0', closed).acted]).toEqual([null, 'red', true]);
      const more = start([again('x'), canto], 'd6');
      const refreshed = run(more.m, [end], more.s);
      expect([refreshed.open, at(more.m, 'blue-0', refreshed).acted]).toEqual([null, false]);
    });

    it('da las casillas a las que llega, sin la suya', () => {
      const { s } = start([], 'd6');
      expect([...s.open!.cadenzaSquares].sort()).toEqual(['a5', 'b4', 'b5', 'b6', 'c3', 'c4', 'c6', 'c7', 'd4', 'd5', 'd6', 'e5']);
    });
  });

  it('Style: ataca a su distancia; con 2 turnos de descanso, usado en el 1 no sirve en el 2 y vuelve en el 3', () => {
    const style = can('style', [{ type: 'style', name: 'Prueba', from: 2, to: 4, rest: 2 }]);
    const m = setUp([{ at: 'c4', skills: [SWORD, style] }], [{ at: 'c7' }]);
    expect(() => run(m, [attack('blue-0', 'c4', 'red-0')])).toThrow('llega a 1');
    const s = run(m, [attack('blue-0', 'c4', 'red-0', { style: true })]);
    expect(at(m, 'red-0', s).hp).toBeLessThan(at(m, 'red-0').hp);
    const second = nextTurn(m, s);
    expect(styleOf(m, second, 'blue-0')).toBeNull();
    expect(styleOf(m, nextTurn(m, second), 'blue-0')).not.toBeNull();
  });

  it('el Style de un estado se pierde al usarlo, y no sirve si la unidad tiene otro', () => {
    const m = setUp([{ at: 'c4', skills: [SWORD] }, { at: 'f4', skills: [SWORD, can('own', [{ type: 'style', name: 'Propio' }])] }], [{ at: 'c6' }]);
    const s = run(m, [adjust({ unit: 'blue-0', statuses: ['range-2-style'] }, { unit: 'blue-1', statuses: ['range-2-style'] })]);
    expect(styleOf(m, s, 'blue-1')?.style.name).toBe('Propio');
    expect(at(m, 'blue-0', run(m, [attack('blue-0', 'c4', 'red-0', { style: true })], s)).statuses).toEqual([]);
  });
});

describe('asistencias', () => {
  const moving = (how: Extract<MapProperty, { type: 'assist-move' }>['move']) => assist('movement', can('x', [{ type: 'assist-move', move: how }]).effects);
  const places = (how: Parameters<typeof moving>[0], blocker?: Square) => {
    const m = setUp([{ at: 'c4', skills: [moving(how)] }, { at: 'd4' }, ...(blocker ? [{ at: blocker }] : [])]);
    const s = run(m, [{ type: 'assist', unit: 'blue-0', to: 'c4', target: 'blue-1' }]);
    return [at(m, 'blue-0', s).square, at(m, 'blue-1', s).square];
  };

  it.each([
    ['swap', ['d4', 'c4']],
    ['reposition', ['c4', 'b4']],
    ['draw-back', ['b4', 'c4']],
    ['pivot', ['e4', 'd4']],
    ['shove', ['c4', 'e4']],
    ['smite', ['c4', 'f4']],
  ] as const)('%s mueve a los dos', (how, expected) => {
    expect(places(how)).toEqual(expected);
  });

  it('Smite se queda en 1 casilla si la segunda está ocupada, y no se puede si no hay sitio', () => {
    expect(places('smite', 'f4')).toEqual(['c4', 'e4']);
    expect(() => places('shove', 'e4')).toThrow('no puede mover así');
  });

  it('quien asiste pierde sus penalizaciones después de calcular lo que cura', () => {
    const heal = assist('staff', [{ when: 'on-map', at: ['assist'], assist: { as: 'used' }, then: [{ type: 'heal', target: 'ally', amount: { terms: [{ stat: 'atk', who: 'unit', percent: 50 }] } as never }] }]);
    const m = setUp([{ at: 'c4', skills: [heal] }, { at: 'c5' }]);
    const healed = (penalty: number) => {
      const s = run(m, [adjust({ unit: 'blue-1', hp: 1 }, { unit: 'blue-0', penalties: { atk: penalty } }), { type: 'assist', unit: 'blue-0', to: 'c4', target: 'blue-1' }]);
      expect(at(m, 'blue-0', s).penalties).toEqual({});
      return at(m, 'blue-1', s).hp;
    };
    expect(healed(0) - healed(6)).toBe(3);
  });

  it('Isolation impide darlas y recibirlas; Sing pide que ya haya actuado y no lleve otra igual', () => {
    const sing = assist('refresh', [{ when: 'on-map', at: ['assist'], assist: { as: 'used' }, then: [{ type: 'another-action', target: 'ally', times: 9 }] }]);
    const m = setUp([{ at: 'c4', skills: [sing] }, { at: 'c5' }, { at: 'b4', skills: [sing] }]);
    const why = (ally: string, state = m.start) => assistProblem(m, state, 'blue-0', 'c4', ally);
    expect(why('blue-1')).toContain('todavía puede actuar');
    const acted = run(m, [move('blue-1', 'c5'), { type: 'end-turn' }]);
    expect(why('blue-1', acted)).toBeNull();
    expect(at(m, 'blue-1', run(m, [{ type: 'assist', unit: 'blue-0', to: 'c4', target: 'blue-1' }], acted)).acted).toBe(false);
    expect(why('blue-2', run(m, [adjust({ unit: 'blue-2', acted: true })]))).toContain('no puede recibir');
    expect(why('blue-1', run(m, [adjust({ unit: 'blue-1', statuses: ['isolation'], acted: true })]))).toContain('Isolation');
  });
});

describe('botones Duo y Harmonized', () => {
  const button: ButtonData = { unitId: DUO, description: 'Prueba', recharge: 'odd-turns', effects: [{ when: 'on-map', at: ['button'], then: [bonus({ ...ALLIES, within: 2, withUnit: true }, { spd: 6 })] }] };

  it('hace lo suyo, gasta una acción del equipo, uno por turno, y se recarga cuando dice', () => {
    const m = setUp([{ at: 'c4', id: DUO }, { at: 'c5', id: DUO }, { at: 'h3' }], [], button);
    const s = run(m, [{ type: 'duo', unit: 'blue-0' }]);
    expect([0, 1, 2].map((i) => at(m, `blue-${i}`, s).bonuses.spd)).toEqual([6, 6, undefined]);
    expect(s.sides.blue.actionsLeft).toBe(5);
    expect(at(m, 'blue-0', s).acted).toBe(false);
    expect(() => run(m, [{ type: 'end-turn' }, { type: 'duo', unit: 'blue-1' }], s)).toThrow('no puede usar');
    const second = nextTurn(m, s);
    expect([at(m, 'blue-0', second).duoUsed, at(m, 'blue-0', nextTurn(m, second)).duoUsed]).toEqual([true, false]);
  });
});

describe('botones escritos (data/buttons.json)', () => {
  it('Alm: Lovebird Duo quita penalizaciones, cura 30 y da Atk/Spd +6 en las 5 filas y columnas', () => {
    const m = setUp([{ at: 'c4', id: DUO }, { at: 'e6' }, { at: 'f4' }], [], data.buttonsByUnit.get(DUO));
    const hurt = ['blue-1', 'blue-2'].map((id) => ({ unit: id, hp: 5, penalties: { atk: 7 }, statuses: ['panic'] }));
    const s = run(m, [adjust(...hurt), { type: 'duo', unit: 'blue-0' }]);
    expect(at(m, 'blue-1', s)).toMatchObject({ hp: 35, bonuses: { atk: 6, spd: 6 }, penalties: {}, statuses: [] });
    expect(at(m, 'blue-2', s)).toMatchObject({ hp: 5, bonuses: {}, penalties: { atk: 7 }, statuses: ['panic'] });
  });
});

describe('Divine Veins', () => {
  const vein = (id: string, turns: 1 | 2, within = 1) => on(id, 'after-acting', [{ type: 'divine-vein', vein: `divine-vein-${id}`, area: { within }, turns }]);

  it('duran los turnos que dicen, y la nueva sustituye a la que hubiera', () => {
    const m = setUp([{ at: 'c4', skills: [vein('stone', 1)] }, { at: 'f4', skills: [vein('flame', 2)] }]);
    const s = run(m, [move('blue-0', 'c4'), { type: 'end-turn' }, move('blue-1', 'e4')]);
    expect(s.veins).toMatchObject({ c5: { status: 'divine-vein-stone', side: 'blue' }, d4: { status: 'divine-vein-flame' }, e5: { status: 'divine-vein-flame' } });
    const second = nextTurn(m, s);
    expect([second.veins.c5, second.veins.e5?.status]).toEqual([undefined, 'divine-vein-flame']);
    expect(nextTurn(m, second).veins).toEqual({});
  });

  it('una detrás de otra, la última se queda siempre: sobre otra de su equipo, del rival, igual o de hielo, y con su duración', () => {
    const ice = on('ice', 'start-of-turn', [{ type: 'divine-vein', vein: 'divine-vein-ice', area: { from: 1, within: 1 }, turns: 2 }]);
    const m = setUp([{ at: 'c4', skills: [ice, vein('flame', 2)] }, { at: 'd4', skills: [vein('stone', 1)] }], [{ at: 'd5', skills: [vein('flame', 1)] }]);
    expect(m.start.veins.c5).toMatchObject({ status: 'divine-vein-ice', side: 'blue' });
    const first = run(m, [move('blue-0', 'c4')]);
    expect([first.veins.c5, first.veins.d4]).toEqual(Array(2).fill({ status: 'divine-vein-flame', side: 'blue', until: 2 }));
    const foe = run(m, [move('blue-0', 'c4'), move('red-0', 'd5')]);
    expect([foe.veins.c5, foe.veins.d4]).toEqual(Array(2).fill({ status: 'divine-vein-flame', side: 'red', until: 1 }));
    expect(foe.veins.b4).toEqual(first.veins.b4);
    const last = run(m, [move('blue-0', 'c4'), move('red-0', 'd5'), move('blue-1', 'd4')]);
    expect([last.veins.d4, last.veins.d5]).toEqual(Array(2).fill({ status: 'divine-vein-stone', side: 'blue', until: 1 }));
  });

  it('dos equipos a la vez en la misma casilla: no queda ninguna', () => {
    const start = (id: string) => on(id, 'start-of-turn', [{ type: 'divine-vein', vein: `divine-vein-${id}`, area: { within: 1 }, turns: 1 }]);
    const m = setUp([{ at: 'c4', skills: [start('stone')] }], [{ at: 'c6', skills: [start('flame')] }]);
    expect(m.start.veins.c5).toBeUndefined();
    expect([m.start.veins.c4?.side, m.start.veins.c6?.side]).toEqual(['blue', 'red']);
  });

  it('las de un mismo ataque cumplen la misma regla: solo se queda la misma vena del mismo equipo', () => {
    const hit = (id: string, vein: string, area: object = { within: 1, around: 'target' }) => afterCombat(id, [{ type: 'divine-vein', vein: `divine-vein-${vein}`, area, turns: 1 }]);
    const left = (blue: SkillData[], red: SkillData[] = []) => {
      const m = setUp([{ at: 'c4', skills: [SWORD, ...blue] }, { at: 'a1', skills: [vein('stone', 2, 10)] }], [{ at: 'c6', skills: [SWORD, ...red] }]);
      const s = run(m, [move('blue-1', 'a1'), { type: 'end-turn' }, attack('blue-0', 'c5', 'red-0')]);
      return (['c6', 'b6', 'c4'] as const).map((q) => s.veins[q] && `${s.veins[q]!.side} ${s.veins[q]!.status.slice(12)}`);
    };
    // La de antes (Stone) solo sigue donde no cae ninguna nueva; donde chocan dos, se va también.
    expect(left([hit('una', 'haze')])).toEqual(['blue haze', 'blue haze', 'blue stone']);
    expect(left([hit('una', 'haze'), hit('otra', 'haze')])).toEqual(['blue haze', 'blue haze', 'blue stone']);
    expect(left([hit('una', 'haze'), hit('otra', 'flame', { within: 0, around: 'target' })])).toEqual([undefined, 'blue haze', 'blue stone']);
    // En la del rival, 'target' es quien ataca: su cruz alcanza c6 y c4, no b6.
    expect(left([hit('una', 'haze')], [hit('suya', 'haze')])).toEqual([undefined, 'blue haze', 'red haze']);
  });

  it('"después del combate" es justo al acabar el combate; "después de actuar", tras Canto y desde donde acaba, y tapa lo anterior', () => {
    const haze = afterCombat('haze', [{ type: 'divine-vein', vein: 'divine-vein-haze', area: { within: 1, around: 'target' }, turns: 1 }]);
    const m = setUp([{ at: 'c4', skills: [SWORD, haze, vein('stone', 1), can('canto', [{ type: 'canto', spaces: 1 }])] }], [{ at: 'c6' }]);
    const seen = (s: MatchState) => (['c6', 'b6', 'c5', 'a5', 'd5'] as const).map((q) => s.veins[q]?.status.slice(12));
    const fought = run(m, [attack('blue-0', 'c5', 'red-0')]);
    expect(seen(fought)).toEqual(['haze', 'haze', 'haze', undefined, undefined]);
    expect(seen(run(m, [{ type: 'canto', to: 'b5' }], fought))).toEqual(['haze', 'stone', 'stone', 'stone', undefined]);
  });

  it('The Human Heart: el hielo por el aliado que cae va a la vez que las demás venas de ese combate', () => {
    const haze = afterCombat('haze', [{ type: 'divine-vein', vein: 'divine-vein-haze', area: { within: 0, around: 'target' }, turns: 1 }]);
    const after = (skills: SkillData[]) => {
      const m = setUp([{ at: 'a1' }, { at: 'c6' }, { at: 'g8', skills: [skill('the-human-heart')] }], [{ at: 'c4', skills: [SWORD, ...skills] }]);
      const s = run(m, [adjust({ unit: 'blue-1', hp: 1 }), { type: 'end-turn' }, attack('red-0', 'c5', 'blue-1')]);
      expect(at(m, 'blue-1', s).square).toBeNull();
      return [s.veins.c6?.status, s.veins.g8?.status];
    };
    expect(after([])).toEqual(['divine-vein-ice', 'divine-vein-ice']);
    expect(after([haze])).toEqual([undefined, 'divine-vein-ice']);
  });

  it('The Human Heart: al empezar el turno pone hielo después de las demás venas, y solo si no está sobre una de su equipo', () => {
    const start = on('start', 'start-of-turn', [{ type: 'divine-vein', vein: 'divine-vein-vert', area: { within: 1 }, turns: 1 }]);
    const own = setUp([{ at: 'c4', skills: [skill('the-human-heart')] }, { at: 'd4', skills: [start] }], [{ at: 'g8' }]);
    expect(own.start.veins.c4).toMatchObject({ status: 'divine-vein-vert', side: 'blue' });
    const foe = setUp([{ at: 'c4', skills: [skill('the-human-heart')] }], [{ at: 'c5', skills: [start] }]);
    expect([foe.start.veins.c4, foe.start.veins.c5]).toMatchObject([{ status: 'divine-vein-ice', side: 'blue' }, { status: 'divine-vein-vert', side: 'red' }]);
  });

  it('la de fuego hace 7 de daño al empezar el turno y frena a los de alcance 2', () => {
    const m = setUp([{ at: 'c4', skills: [vein('flame', 2, 2)] }], [{ at: 'c6' }, { at: 'e4', id: ARCHER }]);
    const s = run(m, [move('blue-0', 'c4')]);
    const next = nextTurn(m, s);
    expect(at(m, 'red-0', next).hp).toBe(at(m, 'red-0').hp - 7);
    expect([reaches(m, 'red-1', 'd3', s), reaches(m, 'red-1', 'd4', s)]).toEqual([false, true]);
    expect(at(m, 'blue-0', next).hp).toBe(at(m, 'blue-0').hp);
  });
});

describe('penalizaciones al acabar el turno', () => {
  it('se van las de quien aún podía actuar, y siguen las de quien ya actuó', () => {
    const m = setUp([{}, {}]);
    const smoke = adjust(...['blue-0', 'blue-1'].map((unit) => ({ unit, statuses: ['isolation'], penalties: { def: 7 } })));
    const next = nextTurn(m, run(m, [move('blue-0', 'a1'), smoke]));
    expect(at(m, 'blue-0', next)).toMatchObject({ statuses: ['isolation'], penalties: { def: 7 } });
    expect(at(m, 'blue-1', next)).toMatchObject({ statuses: [], penalties: {} });
  });
});

describe('estados que solo actúan en el mapa', () => {
  it('Perform: otra acción después de actuar y recupera Canto; se quita a todo el equipo', () => {
    const m = setUp([{ at: 'c4' }, {}]);
    const s = run(m, [adjust({ unit: 'blue-0', statuses: ['perform'] }, { unit: 'blue-1', statuses: ['perform'] }), move('blue-0', 'c5')]);
    expect(at(m, 'blue-0', s)).toMatchObject({ acted: false, statuses: [] });
    expect(at(m, 'blue-1', s).statuses).toEqual([]);
  });

  it('Share Spoils: quien derrota a un rival que lo tiene vuelve a actuar', () => {
    const m = setUp([{ at: 'c4', skills: [SWORD] }], [{ at: 'c6' }]);
    const s = run(m, [adjust({ unit: 'red-0', hp: 1, statuses: ['share-spoils'] }), attack('blue-0', 'c5', 'red-0')]);
    expect(at(m, 'blue-0', s).acted).toBe(false);
  });

  it('un jinete con Gallop mueve 5', () => {
    const m = setUp([{ at: 'c3', id: CAVALRY }]);
    expect(reaches(m, 'blue-0', 'c8', run(m, [adjust({ unit: 'blue-0', statuses: ['gallop'] })]))).toBe(true);
  });
});
