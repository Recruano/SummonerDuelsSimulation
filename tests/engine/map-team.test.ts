/**
 * Las piezas de equipo y de botones (docs/mecanicas/mapa.md §9–§12) con skills
 * inventadas: hielo, Foresight Snare, robo de Bonus, "una vez por turno" en
 * combate, zona de captura, y lo que mueven o renuevan los botones.
 */
import { describe, expect, it } from 'vitest';
import {
  applyStep,
  captureCount,
  captureZone,
  isSnared,
  nextFirst,
  type AssistSkillData,
  type MapEffect,
  type MapGroup,
  type Match,
  type MatchState,
  type MatchStep,
  type SkillCondition,
  type SkillData,
  type Square,
} from '../../src/engine';
import {
  ARCHER,
  DUO,
  SWORD,
  adjust,
  afterCombat,
  at,
  attack,
  bonus,
  button,
  can,
  combat,
  data,
  move,
  nextTurn,
  on,
  over,
  passive,
  press,
  reaches,
  run,
  setUp,
  veinOn,
} from './map-setup';
import { skill } from './fixtures';

describe('hielo (Divine Vein Ice e Icicle)', () => {
  const ice = (id: string, area: object = { from: 1, within: 1 }) => veinOn(id, 'start-of-turn', area);

  it('cierra el paso a los rivales y se rompe con un golpe; los aliados pasan y se quedan', () => {
    const m = setUp([{ at: 'c4', skills: [ice('ice')] }, { at: 'c3' }], [{ at: 'c6', skills: [SWORD] }]);
    expect(Object.keys(m.start.veins).sort()).toEqual(['b4', 'c3', 'c5', 'd4']);
    expect([reaches(m, 'red-0', 'c5'), reaches(m, 'red-0', 'b5')]).toEqual([false, true]);
    expect([reaches(m, 'blue-1', 'd4'), reaches(m, 'blue-1', 'd3')]).toEqual([true, true]);
    const broken = run(m, [over, { type: 'break-wall', unit: 'red-0', to: 'c6', wall: 'c5' }]);
    expect([broken.veins.c5, at(m, 'red-0', broken).acted]).toEqual([undefined, true]);
    expect(broken.walls).toEqual({});
  });

  it('el de Icicle deja Vert al romperse, y no se rompe con un aliado encima', () => {
    const m = setUp([{ at: 'c4', skills: [ice('icicle')] }, { at: 'd4' }], [{ at: 'c6', skills: [SWORD] }, { at: 'e4', skills: [SWORD] }]);
    const s = run(m, [over, { type: 'break-wall', unit: 'red-0', to: 'c6', wall: 'c5' }]);
    expect(s.veins.c5).toMatchObject({ status: 'divine-vein-vert', side: 'blue' });
    expect(() => run(m, [over, { type: 'break-wall', unit: 'red-1', to: 'e4', wall: 'd4' }])).toThrow();
    expect(at(m, 'blue-1', run(m, [over, attack('red-1', 'e4', 'blue-1')])).hp).toBeLessThan(at(m, 'blue-1').hp);
  });

  it('no se pone sobre un rival, y otra Divine Vein del mismo efecto no lo tapa', () => {
    const both = passive('both', [...ice('icicle', { from: 2, within: 2 }).effects, ...veinOn('vert', 'start-of-turn', { within: 3 }).effects]);
    const m = setUp([{ at: 'c4', skills: [both] }], [{ at: 'c6' }]);
    expect([m.start.veins.c6?.status, m.start.veins.c2?.status, m.start.veins.c4?.status]).toEqual(['divine-vein-vert', 'divine-vein-icicle', 'divine-vein-vert']);
  });

  it('dos distintas puestas a la vez en la misma casilla se anulan, aunque sean del mismo equipo; dos iguales, no', () => {
    const near = (id: string, vein: string, within: number) => ({ ...veinOn(vein, 'start-of-turn', { within }), id });
    // Visto en una partida: Haze de Camilla, e Icicle y Vert de Emblem Corrin, en las mismas casillas.
    const m = setUp([{ at: 'c4', skills: [near('una', 'haze', 1)] }, { at: 'c5', skills: [near('otra', 'vert', 1)] }]);
    expect([m.start.veins.c4, m.start.veins.c5].map((v) => v?.status)).toEqual([undefined, undefined]);
    expect([m.start.veins.c3, m.start.veins.c6].map((v) => v?.status)).toEqual(['divine-vein-haze', 'divine-vein-vert']);
    const same = setUp([{ at: 'c4', skills: [near('una', 'haze', 1)] }, { at: 'c5', skills: [near('otra', 'haze', 1)] }]).start.veins;
    expect([same.c3, same.c4, same.c5, same.c6].map((v) => v?.status)).toEqual(Array(4).fill('divine-vein-haze'));
    // La misma, pero una de cada equipo: cuentan como distintas.
    const teams = setUp([{ at: 'c4', skills: [near('una', 'haze', 1)] }], [{ at: 'c5', skills: [near('otra', 'haze', 1)] }]).start.veins;
    expect([teams.c4, teams.c5]).toEqual([undefined, undefined]);
    expect([teams.c3, teams.c6].map((v) => v?.side)).toEqual(['blue', 'red']);
    // Con una tercera distinta no queda ninguna, da igual el orden.
    for (const order of [['haze', 'haze', 'vert'], ['haze', 'vert', 'haze'], ['vert', 'haze', 'haze']]) {
      const three = setUp(order.map((vein, i) => ({ at: (['c4', 'c5', 'd4'] as const)[i]!, skills: [near(`s${i}`, vein, 2)] }))).start.veins;
      expect([three.c4, three.c5]).toEqual([undefined, undefined]);
    }
  });

  it('las marcas del mapa: hay una Icicle de su equipo, y está en la zona de captura', () => {
    const if_ = (flag: string) => ({ if: { type: 'flag', flag } as SkillCondition });
    const m = setUp([
      { at: 'c4', skills: [ice('icicle')] },
      { at: 'd5', skills: [on('zone', 'after-acting', [bonus('unit', { atk: 6 })], if_('in-zone')), on('cold', 'after-acting', [bonus('unit', { def: 6 })], if_('team-icicle'))] },
    ]);
    expect(at(m, 'blue-1', run(m, [move('blue-1', 'd5')])).bonuses).toEqual({ atk: 6, def: 6 });
    expect(at(m, 'blue-1', run(m, [move('blue-1', 'd3')])).bonuses).toEqual({ def: 6 });
  });
});

describe('Divine Veins en filas o alrededor de los rivales más cercanos', () => {
  it('3 filas o 3 columnas, y a 1 casilla de los más cercanos', () => {
    const rows = setUp([{ at: 'c4', skills: [veinOn('green', 'start-of-turn', { rowsColumns: 3 })] }]).start.veins;
    // b10 es una de las esquinas recortadas del mapa.
    expect([rows.h3, rows.h5, rows.c10, rows.h6, rows.b10].map(Boolean)).toEqual([true, true, true, false, false]);
    const near = setUp([{ at: 'c4', skills: [veinOn('haze', 'start-of-turn', { closestFoes: 1 })] }], [{ at: 'c7' }, { at: 'h8' }]).start.veins;
    expect(Object.keys(near).sort()).toEqual(['b7', 'c6', 'c7', 'c8', 'd7']);
  });
});

describe('anillos de Celica y Lyn', () => {
  const ring = (id: string) => data.skillsById.get(id)!;

  it('Celica: junto a cada rival a 5 casillas o menos, en lo más cercano desde donde lo alcanza', () => {
    const m = setUp([{ at: 'c3', skills: [SWORD, ring('emblem-celica')] }], [{ at: 'c8' }, { at: 'h8' }]);
    expect([reaches(m, 'blue-0', 'c7'), reaches(m, 'blue-0', 'b8'), reaches(m, 'blue-0', 'h7')]).toEqual([true, false, false]);
  });

  it('Lyn: desde el turno 2, sin moverse, a 5 casillas y en 3 filas o columnas', () => {
    const m = setUp([{ at: 'c3', id: ARCHER, skills: ['brave-bow-plus', ring('emblem-lyn')] }], [{ at: 'd7' }, { at: 'e5' }]);
    const shoot = (to: Square, target: string) => attack('blue-0', to, target, { style: true });
    expect(() => run(m, [shoot('c3', 'red-0')])).toThrow('no puede usar ahora un Style');
    let second = nextTurn(m, m.start);
    if (second.phase !== 'blue') second = run(m, [over], second);
    expect(at(m, 'red-0', run(m, [shoot('c3', 'red-0')], second)).acted).toBe(false);
    expect(() => run(m, [shoot('c4', 'red-0')], second)).toThrow('no puede moverse');
    expect(() => run(m, [shoot('c3', 'red-1')], second)).toThrow('3 filas o columnas');
  });

  it('con un Style se puede caer en el contraataque, como en cualquier combate', () => {
    const m = setUp([{ at: 'c3', id: ARCHER, skills: ['brave-bow-plus', ring('emblem-lyn')] }, { at: 'a1' }], [{ at: 'c5', id: ARCHER, skills: ['brave-bow-plus'] }]);
    let second = nextTurn(m, m.start);
    if (second.phase !== 'blue') second = run(m, [over], second);
    const s = run(m, [adjust({ unit: 'blue-0', hp: 1 }), attack('blue-0', 'c3', 'red-0', { style: true })], second);
    expect([at(m, 'blue-0', s).square, s.sides.red.ko > 0, s.phase]).toEqual([null, true, 'red']);
  });
});

describe('Foresight Snare', () => {
  const m = setUp([{ at: 'c4', skills: [SWORD] }, { at: 'd4', skills: [SWORD] }], [{ at: 'c6' }, { at: 'd6' }]);
  const ready = run(m, [adjust({ unit: 'red-0', statuses: ['foresight-snare'] }, { unit: 'red-1', statuses: ['foresight-snare'] }, { unit: 'blue-0', penalties: { def: 5 } })]);

  it('cancela el primer ataque del turno, termina la acción y se quita a todo el equipo', () => {
    expect(isSnared(m, ready, 'blue-0', 'red-0')).toBe(true);
    const { state, events } = applyStep(m, ready, attack('blue-0', 'c5', 'red-0'));
    expect(events).toContainEqual({ type: 'snared', unit: 'blue-0', by: 'red-0' });
    expect(at(m, 'blue-0', state)).toMatchObject({ square: 'c5', acted: true, attacks: 0, statuses: ['isolation', 'counterattacks-disrupted'] });
    expect([at(m, 'red-0', state).statuses, at(m, 'red-1', state).statuses, at(m, 'red-0', state).hp]).toEqual([[], [], at(m, 'red-0').hp]);
    expect(state.sides.blue.actionsLeft).toBe(5);
  });

  it('no actúa contra Null Foresight Snare ni si su equipo ya atacó este turno', () => {
    const immune = run(m, [adjust({ unit: 'blue-0', statuses: ['null-foresight-snare'] }), attack('blue-0', 'c5', 'red-0')], ready);
    expect(at(m, 'red-0', immune).hp).toBeLessThan(at(m, 'red-0').hp);
    expect(at(m, 'red-1', immune).statuses).toEqual(['foresight-snare']);
    expect(isSnared(m, run(m, [over], immune), 'blue-1', 'red-1')).toBe(false);
  });
});

describe('robar los Bonus (Essence Drain)', () => {
  const m = setUp([{ at: 'c4', skills: [SWORD] }, { at: 'g3' }, { at: 'f3' }], [{ at: 'c6' }, { at: 'd6' }, { at: 'h9' }]);
  const setBonuses = (more: readonly string[] = []) =>
    adjust(
      { unit: 'blue-0', statuses: ['essence-drain'], bonuses: { def: 4 } },
      { unit: 'blue-1', statuses: ['essence-drain'] },
      { unit: 'red-0', statuses: ['dodge', 'panic', ...more], bonuses: { atk: 6 } },
      { unit: 'red-1', statuses: ['empathy'], bonuses: { spd: 6 } },
      { unit: 'red-2', statuses: ['vantage'] },
    );
  const fought = (more?: readonly string[]) => run(m, [setBonuses(more), attack('blue-0', 'c5', 'red-0')]);

  it('el rival y los que tenga a 2 los pierden; los ganan la unidad y sus aliados con el estado', () => {
    const s = fought();
    expect(at(m, 'red-0', s).statuses).toEqual(['panic']);
    expect([at(m, 'red-1', s).statuses, at(m, 'red-1', s).bonuses, at(m, 'red-2', s).statuses]).toEqual([[], {}, ['vantage']]);
    // Los bonus que Panic invierte no se copian.
    expect(at(m, 'blue-0', s)).toMatchObject({ statuses: ['essence-drain', 'dodge', 'empathy'], bonuses: { def: 4, spd: 6 } });
    expect(at(m, 'blue-1', s)).toMatchObject({ statuses: ['essence-drain', 'dodge', 'empathy'], bonuses: { spd: 6 } });
    expect(at(m, 'blue-2', s).statuses).toEqual([]);
  });

  it('con Drain Cancel o Dosage no roba nada y pierde los suyos', () => {
    for (const status of ['drain-cancel', 'dosage']) {
      const s = fought([status]);
      expect(at(m, 'red-0', s).statuses).toContain('dodge');
      expect(at(m, 'red-1', s)).toMatchObject({ statuses: ['empathy'], bonuses: { spd: 6 } });
      expect(at(m, 'blue-0', s)).toMatchObject({ statuses: [], bonuses: {} });
    }
  });
});

describe('"una vez por turno" dentro del combate', () => {
  const heroes = (effects: object, who: object = {}) =>
    setUp([{ at: 'c4', skills: [combat('shield', { ...who, limit: 'turn', then: [effects] })] }, { at: 'c3' }], [{ at: 'c6', skills: [SWORD] }, { at: 'd6', skills: [SWORD] }]);

  it('sobrevivir con 1 HP solo se gasta si hizo falta, y vuelve en el turno siguiente', () => {
    const m = heroes({ type: 'survive-lethal' });
    const one = run(m, [over, attack('red-0', 'c5', 'blue-0', { free: true })]);
    expect(at(m, 'blue-0', one).used).toEqual({});
    const saved = run(m, [adjust({ unit: 'blue-0', hp: 2 }), attack('red-1', 'd4', 'blue-0', { free: true })], one);
    expect(at(m, 'blue-0', saved).hp).toBe(1);
    expect(Object.keys(at(m, 'blue-0', saved).used)).toEqual(['shield#combat']);
    expect(at(m, 'blue-0', nextTurn(m, saved)).used).toEqual({});
  });

  it('en un aura, la cuenta es de quien lleva la skill', () => {
    const m = heroes({ type: 'flat-damage-reduction', amount: 50 }, { aura: { to: 'allies', within: 2 }, if: { type: 'foe-initiates' } });
    const first = run(m, [over, attack('red-0', 'b3', 'blue-1', { free: true })]);
    expect(at(m, 'blue-1', first).hp).toBe(at(m, 'blue-1').hp);
    expect(Object.keys(at(m, 'blue-0', first).used)).toEqual(['shield#combat']);
    expect(at(m, 'blue-1', run(m, [attack('red-1', 'd3', 'blue-1', { free: true })], first)).hp).toBeLessThan(at(m, 'blue-1').hp);
  });
});

describe('otra acción', () => {
  const again: MapEffect = { type: 'another-action', target: 'unit' };
  const only = passive('ring', [{ when: 'always', then: [{ type: 'only-this-again' }] }], 'a');

  it('Emblem Edelgard anula las demás skills que la dan, no los estados', () => {
    const others = [on('after', 'after-acting', [again, bonus('unit', { atk: 6 })]), afterCombat('fight', [again])];
    const hero = (skills: readonly (string | SkillData)[]) => setUp([{ at: 'c4', skills: [SWORD, ...skills] }], [{ at: 'c6' }]);
    const free = hero(others);
    const bound = hero([...others, only]);
    const step = [attack('blue-0', 'c5', 'red-0')];
    expect([at(free, 'blue-0', run(free, step)).acted, at(bound, 'blue-0', run(bound, step)).acted]).toEqual([false, true]);
    // Lo que va en el mismo efecto tampoco actúa.
    expect(at(bound, 'blue-0', run(bound, [move('blue-0', 'c5')])).bonuses).toEqual({});
    expect(at(bound, 'blue-0', run(bound, [adjust({ unit: 'blue-0', statuses: ['perform'] }), ...step])).acted).toBe(false);
  });

  it('Raging Storm cuenta a los aliados desde la casilla de después de moverse', () => {
    const alone: SkillCondition = { type: 'not', condition: { type: 'allies-within', distance: 1, op: '>=', count: 1 } };
    const storm = on('storm', 'after-combat', [again], { if: alone });
    const retreat = afterCombat('hit-and-run', [{ type: 'move', move: 'retreat' }], { if: { type: 'unit-initiates' } });
    const near = (skills: readonly SkillData[]) => {
      const m = setUp([{ at: 'c4', skills: [SWORD, ...skills] }, { at: 'd5' }], [{ at: 'c6' }]);
      return at(m, 'blue-0', run(m, [attack('blue-0', 'c5', 'red-0')])).acted;
    };
    expect([near([storm]), near([storm, retreat])]).toEqual([true, false]);
  });

  it('el aliado que ya actuó con más HP; con empate, nadie; si no hay, la unidad', () => {
    const target: MapGroup = { who: 'allies', within: 2, spent: true, mostHp: true, orUnit: true };
    const m = setUp([{ at: 'c4', id: DUO }, { at: 'c5' }, { at: 'd4' }], [], button([{ type: 'another-action', target }]));
    const acted = (s: MatchState) => [0, 1, 2].map((i) => at(m, `blue-${i}`, s).acted);
    const all = adjust(...['blue-0', 'blue-1', 'blue-2'].map((id) => ({ unit: id, acted: true })));
    expect(acted(run(m, [all, adjust({ unit: 'blue-2', hp: 10 }), press]))).toEqual([true, false, true]);
    expect(acted(run(m, [all, press]))).toEqual([true, true, true]);
    expect(acted(run(m, [adjust({ unit: 'blue-0', acted: true }), press]))).toEqual([false, false, false]);
  });
});

describe('"descansa 2 turnos": el del uso ya cuenta', () => {
  /** Turnos (1 a 5) en que pasa, si `side` da ese paso en cada uno. */
  const turns = (m: Match, side: 'blue' | 'red', steps: readonly MatchStep[], happens: (s: MatchState) => boolean): number[] => {
    let s = m.start;
    return [1, 2, 3, 4, 5].filter((turn) => {
      if (turn > 1) s = nextTurn(m, s);
      if (s.phase !== side) s = run(m, [over], s);
      s = run(m, steps, s);
      return happens(s);
    });
  };

  it('en el mapa', () => {
    const m = setUp([{ at: 'c4', skills: [on('rally', 'after-acting', [bonus('unit', { atk: 6 })], { limit: { times: 1, per: 'rest' } })] }]);
    expect(turns(m, 'blue', [adjust({ unit: 'blue-0', bonuses: {} }), move('blue-0', 'c4')], (s) => at(m, 'blue-0', s).bonuses.atk === 6)).toEqual([1, 3, 5]);
  });

  it('otra acción', () => {
    const m = setUp([{ at: 'c4', skills: [on('galeforce', 'after-acting', [{ type: 'another-action', target: 'unit', rest: true }])] }]);
    expect(turns(m, 'blue', [move('blue-0', 'c4')], (s) => !at(m, 'blue-0', s).acted)).toEqual([1, 3, 5]);
  });

  it('dentro del combate', () => {
    const m = setUp([{ at: 'c4', skills: [combat('shield', { limit: 'rest', then: [{ type: 'flat-damage-reduction', amount: 99 }] })] }], [{ at: 'c6', skills: [SWORD] }]);
    const { hp } = at(m, 'blue-0');
    const again = adjust({ unit: 'blue-0', hp }, { unit: 'red-0', hp: at(m, 'red-0').hp, square: 'c6' });
    expect(turns(m, 'red', [again, attack('red-0', 'c5', 'blue-0', { free: true })], (s) => at(m, 'blue-0', s).hp === hp)).toEqual([1, 3, 5]);
  });
});

describe('botones que mueven, renuevan o cuentan', () => {
  it('Destined Duo: los de al lado pasan al otro lado a la vez, si caben', () => {
    const across = button([{ type: 'across', target: { who: 'allies', within: 1 } }]);
    const m = setUp([{ at: 'c4', id: DUO }, { at: 'c5' }, { at: 'd4' }, { at: 'e4' }], [{ at: 'b4' }], across);
    const s = run(m, [press]);
    expect(['blue-1', 'blue-2', 'blue-3'].map((id) => at(m, id, s).square)).toEqual(['c3', 'd4', 'e4']);
  });

  it('los HP que les faltan a los aliados, en daño', () => {
    const amount = { base: 10, terms: [{ missingHp: 'allies', among: { within: 3 }, percent: 50 }], max: 40 } as const;
    const m = setUp([{ at: 'c4', id: DUO }, { at: 'c5' }, { at: 'h3' }], [{ at: 'c6' }], button([{ type: 'damage', target: { who: 'foes', within: 3 }, amount }]));
    const hurt = adjust({ unit: 'blue-1', hp: at(m, 'blue-1').hp - 9 }, { unit: 'blue-2', hp: 1 });
    expect(at(m, 'red-0', run(m, [hurt, press])).hp).toBe(at(m, 'red-0').hp - 14);
  });

  it('reactivar lo gastado de su Special no toca lo de las demás skills', () => {
    const moon = { ...skill('moonbow'), effects: on('x', 'after-acting', [bonus('unit', { atk: 6 })], { limit: { times: 1, per: 'turn' } }).effects } as SkillData;
    const other = on('other', 'after-acting', [bonus('unit', { def: 6 })], { limit: { times: 1, per: 'turn' } });
    const m = setUp([{ at: 'c4', id: DUO, skills: [moon, other] }], [], button([{ type: 'renew-uses', target: 'unit', of: 'special' }]));
    const s = run(m, [move('blue-0', 'c4')]);
    expect(Object.keys(at(m, 'blue-0', s).used)).toEqual(['moonbow#0', 'other#0']);
    expect(Object.keys(at(m, 'blue-0', run(m, [over, press], s)).used)).toEqual(['other#0']);
  });

  it('el contador en su máximo, y la cuenta de aliados como cantidad', () => {
    const full: MapEffect = { type: 'special-count', target: { who: 'allies', specialAtMax: true }, change: -1 };
    const counted: MapEffect = { type: 'special-count', target: 'unit', change: { base: 0, terms: [{ count: 'allies', families: ['bow'], percent: -100 }] } };
    const m = setUp([{ id: DUO, skills: ['moonbow'] }, { skills: ['moonbow'] }, { skills: ['moonbow'] }, { id: ARCHER }], [], button([full, counted]));
    const s = run(m, [adjust({ unit: 'blue-1', specialCount: 1 }), press]);
    expect([0, 1, 2].map((i) => at(m, `blue-${i}`, s).specialCount)).toEqual([1, 1, 1]);
  });

  it('un límite "solo si le llega a alguien" no se gasta en vano', () => {
    const rally = { id: 'test-rally', name: 'Rally', wikiPage: '(ficticio)', slot: 'assist', exclusive: false, assistKind: ['rally'], effects: [] } as AssistSkillData;
    const burden = on('burden', 'assist', [{ type: 'inflict-status', target: { who: 'foes', within: 2 }, status: 'gravity' }], { limit: { times: 1, per: 'turn', ifReached: true } });
    const m = setUp([{ at: 'c4', skills: [rally, burden] }, { at: 'c3' }], [{ at: 'c7' }]);
    const help = (to: Square): MatchStep => ({ type: 'assist', unit: 'blue-0', to, target: 'blue-1' });
    const far = run(m, [help('c4')]);
    expect(at(m, 'blue-0', far).used).toEqual({});
    const near = run(m, [adjust({ unit: 'blue-1', square: 'c6' }), help('c5')]);
    expect(at(m, 'red-0', near).statuses).toEqual(['gravity']);
    expect(at(m, 'blue-0', near).used).toEqual({ 'burden#0': 1 });
  });
});

describe('reglas de equipo de las Captain Skills', () => {
  it('Earth Rendering: la zona se mueve hacia su equipo, y no si los dos la mueven', () => {
    const shift = on('shift', 'start-of-turn', [{ type: 'shift-zone' }], { if: { type: 'flag', flag: 'in-zone' } });
    const m = setUp([{ at: 'd5', skills: [shift] }]);
    const before = [...captureZone({ ...m.start, zone: 0 })].sort();
    const after = [...captureZone(m.start)].sort();
    expect(m.start.zone).toBe(1);
    expect(after).toEqual(before.map((s) => `${s[0]}${Number(s.slice(1)) - 1}`));
    const both = setUp([{ at: 'd5', skills: [shift] }], [{ at: 'e6', skills: [shift] }]);
    expect(both.start.zone).toBe(0);
  });

  it('Turmoil: el capitán cuenta como dos en la zona', () => {
    const m = setUp([{ at: 'd5', skills: [can('turmoil', [{ type: 'counts-twice' }])] }]);
    expect(captureCount(m, m.start)).toMatchObject({ count: { blue: 2, red: 0 }, side: 'blue' });
  });

  it('Quick Draw: mueve primero siempre, salvo que los dos la lleven, y quita una acción', () => {
    const draw = can('draw', [{ type: 'moves-first' }]);
    const fewer = on('fewer', 'start-of-turn', [{ type: 'fewer-actions', count: 1 }]);
    const m = setUp([{}], [{ skills: [draw, fewer] }]);
    expect([m.start.first, m.start.phase]).toEqual(['red', 'red']);
    expect([m.start.sides.blue.actionsLeft, m.start.sides.red.actionsLeft]).toEqual([5, 6]);
    expect(nextFirst(m, m.start)).toBe('red');
    expect(setUp([{ skills: [draw] }], [{ skills: [draw] }]).start.first).toBe('blue');
  });
});

describe('Specials que se cargan curando', () => {
  const heal = { id: 'test-staff', name: 'Staff', wikiPage: '(ficticio)', slot: 'assist', exclusive: false, assistKind: ['staff'], effects: [] } as unknown as AssistSkillData;
  const balm = {
    ...skill('moonbow'),
    id: 'balm',
    special: { trigger: 'map' },
    effects: on('x', 'assist', [bonus({ who: 'allies' }, { atk: 6 })], { assist: { as: 'used', kinds: ['staff'] }, if: { type: 'special-ready' } }).effects,
  } as SkillData;

  it('cada curación baja 1 el contador; el que está listo se activa y vuelve al máximo', () => {
    const m = setUp([{ at: 'c4', skills: [heal, balm] }, { at: 'c3' }]);
    const max = m.heroes.get('blue-0')!.maxSpecialCount!;
    const help: MatchStep = { type: 'assist', unit: 'blue-0', to: 'c4', target: 'blue-1' };
    const once = run(m, [help]);
    expect([at(m, 'blue-0', once).specialCount, at(m, 'blue-1', once).bonuses]).toEqual([max - 1, {}]);
    const used = run(m, [adjust({ unit: 'blue-0', specialCount: 0 }), help]);
    expect(at(m, 'blue-0', used).specialCount).toBe(max);
    expect(at(m, 'blue-1', used).bonuses).toEqual({ atk: 6 });
  });
});
