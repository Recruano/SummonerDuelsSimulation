/**
 * Lo del mapa que corrigió el segundo repaso contra la wiki (sus plantillas de notas y sus páginas de
 * mecánicas) y un tráiler oficial, con las skills de verdad. Reglas en docs/mecanicas/mapa.md §8 a §11.
 */
import { describe, expect, it } from 'vitest';
import { applyStep, assistProblem, createMatch, matchMoves, styleOf, type Match, type MatchState, type MatchStep, type Square } from '../../src/engine';
import { groupMembers } from '../../src/engine/map/effects';
import type { UnitBuild } from '../../src/engine/types';
import { ctx } from '../golden/gameData';
import { neutralBuild, unit } from './fixtures';
import { INFANTRY, LEFT, RIGHT, ROWS, adjust, at, attack, move, nextTurn, over, run } from './map-setup';

interface Hero {
  readonly at?: Square;
  readonly id?: string;
  readonly skills?: UnitBuild['skills'];
}
const weapon = 'silver-sword-plus';
const CAVALRY = 'cain-the-bull';
/** Canto (Rem.). */
const canto = 'gullinbursti';
const WATER = [...ROWS.slice(0, 5), 'WWWWWWWW', ...ROWS.slice(6)];

function setUp(blue: readonly Hero[], red: readonly Hero[] = [], rows: readonly string[] = ROWS): Match {
  const team = (list: readonly Hero[], starts: readonly Square[]) =>
    starts.map((start, i) => {
      const { at: square = start, id = INFANTRY, skills = {} } = list[i] ?? {};
      return { build: { ...neutralBuild(unit(id)), skills }, square };
    });
  return createMatch({ map: { rows }, teams: { blue: team(blue, LEFT), red: team(red, RIGHT) } }, ctx.lookup);
}
const moves = (m: Match, id: string, state: MatchState = m.start, options = {}) => [...matchMoves(m, state, id, options)].sort();
const assist = (id: string, to: Square, target: string): MatchStep => ({ type: 'assist', unit: id, to, target });
const status = (id: string, ...statuses: string[]) => adjust({ unit: id, statuses });
const done: MatchStep = { type: 'done' };

describe('Inevitable Death: sus rivales a 5 casillas o menos van a la más cercana desde la que la alcanzan', () => {
  const m = setUp([{ at: 'c2', skills: { weapon } }], [{ at: 'c7' }, { at: 'h9' }]);
  const doomed = run(m, [status('red-0', 'inevitable-death')]);

  it('aunque no llegue andando, y aunque algo impida teletransportarse', () => {
    expect(moves(m, 'blue-0')).not.toContain('c6');
    expect(moves(m, 'blue-0', doomed)).toEqual([...moves(m, 'blue-0'), 'c6'].sort());
    expect(moves(m, 'blue-0', run(m, [adjust({ unit: 'red-0', statuses: ['inevitable-death', 'warp-bubble'] })]))).toContain('c6');
  });

  it('a 6 casillas no, y si la más cercana está ocupada no hay otra (visto en un tráiler)', () => {
    expect(moves(m, 'blue-0', run(m, [adjust({ unit: 'red-0', statuses: ['inevitable-death'], square: 'c8' })]))).not.toContain('c7');
    const busy = run(m, [adjust({ unit: 'red-1', square: 'c6' })], doomed);
    expect(moves(m, 'blue-0', busy)).toEqual(moves(m, 'blue-0', run(m, [adjust({ unit: 'red-1', square: 'c6' })])));
  });
});

describe('el estado que acaba la acción después del inicio de turno', () => {
  const ENDS = 'action-ends-after-start-of-turn';
  const m = setUp([{ skills: { weapon } }]);
  const next = (...statuses: string[]) => nextTurn(m, run(m, [move('blue-0', 'a2'), status('blue-0', ...statuses)]));

  it('se gasta con esa acción: solo le cuesta un turno', () => {
    const second = next(ENDS);
    expect([at(m, 'blue-0', second).acted, at(m, 'blue-0', second).statuses]).toEqual([true, []]);
    expect(at(m, 'blue-0', nextTurn(m, second)).acted).toBe(false);
  });

  it('False Start no lo frena', () => {
    expect(at(m, 'blue-0', next(ENDS, 'false-start')).acted).toBe(true);
  });
});

describe('inmunidades', () => {
  it('a Dew Dragonstone refinada no le llega ninguna penalización, ni al empezar el turno ni después del combate', () => {
    const start = (dragonstone: string) => at(setUp([{ at: 'c4', id: 'idunn-divine-demon', skills: { weapon: dragonstone } }], [{ at: 'c5', id: 'lif-deadly-miracle', skills: { weapon: 'chosen-scythe', c: 'threaten-atk-3' } }]), 'blue-0');
    expect(start('dew-dragonstone').penalties).toEqual({ atk: 5 });
    expect(start('dew-dragonstone').statuses).toEqual(['inevitable-death', 'panic']);
    expect([start('dew-dragonstone#def').penalties, start('dew-dragonstone#def').statuses]).toEqual([{}, []]);

    const m = setUp([{ at: 'c4', id: 'idunn-divine-demon', skills: { weapon: 'dew-dragonstone#def' } }], [{ at: 'c5', skills: { weapon: 'iron-sword', b: 'seal-atk-def-2', c: 'fatal-smoke-3' } }]);
    const after = at(m, 'blue-0', run(m, [attack('blue-0', 'c4', 'red-0')]));
    expect([after.penalties, after.statuses]).toEqual([{}, []]);
  });

  it("Guardian's Talon protege de Feud a quien la lleva y a sus aliados en 3 filas o columnas", () => {
    const feud = (talon: boolean) => {
      const m = setUp([{ at: 'c5', id: 'janaff-treat-or-talon', skills: talon ? { weapon: 'guardians-talon' } : {} }, { at: 'd3' }], [{ at: 'c7', id: 'embla-god-of-closure', skills: { b: 'absolute-closure' } }]);
      return ['blue-0', 'blue-1'].map((id) => at(m, id).statuses.includes('feud'));
    };
    expect(feud(false)[0]).toBe(true);
    expect(feud(true)).toEqual([false, false]);
  });
});

describe('si se activan varias "otra acción", las demás no gastan su uso ni hacen lo suyo', () => {
  it('Gullveig: Future and Past da la segunda y Scrolls of Time guarda la tercera', () => {
    const m = setUp(
      [{ at: 'd4', id: 'gullveig-hidden-in-time', skills: { weapon: 'scrolls-of-time', special: 'future-and-past' } }],
      [{ at: 'd6', id: 'idunn-divine-demon' }, { at: 'e5', id: 'idunn-divine-demon' }],
    );
    const ready = run(m, [adjust({ unit: 'blue-0', specialCount: 0 })]);
    const first = run(m, [attack('blue-0', 'd4', 'red-0')], ready);
    const scrolls = (s: MatchState) => Object.keys(at(m, 'blue-0', s).used).filter((k) => k.startsWith('scrolls-of-time'));
    expect([at(m, 'blue-0', first).acted, at(m, 'blue-0', first).statuses.includes('gravity'), scrolls(first)]).toEqual([false, true, []]);
    const turn = first.phase === 'blue' ? first : run(m, [move('red-2', first.units['red-2']!.square!)], first);
    const second = run(m, [adjust({ unit: 'blue-0', specialCount: 3 }), attack('blue-0', 'd4', 'red-1')], turn);
    expect(at(m, 'blue-0', second).acted).toBe(false);
    expect(scrolls(second).length).toBeGreaterThan(0);
  });

  it('Emblem Edelgard no anula la que llega por haber usado una asistencia', () => {
    const skills = { assist: 'rally-attack', b: 'blue-lion-reign', seal: canto };
    const acted = (own: UnitBuild['skills']) => {
      const m = setUp([{ at: 'c3', id: CAVALRY, skills: own }, { at: 'c4' }]);
      const s = run(m, [assist('blue-0', 'c3', 'blue-1')]);
      return at(m, 'blue-0', s.open ? run(m, [done], s) : s).acted;
    };
    expect([acted(skills), acted({ ...skills, emblem: 'emblem-edelgard' }), acted({ assist: 'rally-attack', seal: canto })]).toEqual([false, false, true]);
  });

  it('ni la que le da otra unidad: Song of Angels llega también a quien lleva el anillo', () => {
    const givenTo = (emblem?: string) => {
      const m = setUp([{ at: 'd4', id: 'leda-rose-of-caelus', skills: { assist: 'improviso' } }, { at: 'd5' }, { at: 'c4', skills: emblem ? { emblem } : {} }]);
      const spent = run(m, [adjust({ unit: 'blue-1', acted: true }, { unit: 'blue-2', acted: true })]);
      const { events } = applyStep(m, spent, { type: 'assist', unit: 'blue-0', to: 'd4', target: 'blue-1', style: true });
      return events.flatMap((e) => (e.type === 'again' ? [e.unit] : []));
    };
    expect([givenTo(), givenTo('emblem-edelgard')]).toEqual([['blue-1', 'blue-2'], ['blue-1', 'blue-2']]);
  });

  /** Quién le da cada acción de más a blue-0, que cada vez acaba la suya sin moverse; `first`: su primera acción. */
  const givers = (m: Match, start: MatchState, first?: MatchStep) => {
    const by: string[] = [];
    let s = start;
    for (let i = 0; i < 5 && !at(m, 'blue-0', s).acted; i++) {
      s = { ...s, phase: 'blue' };
      const steps = [i === 0 && first ? first : move('blue-0', at(m, 'blue-0', s).square!)];
      while (steps.length > 0) {
        const { state, events } = applyStep(m, s, steps.shift()!);
        by.push(...events.flatMap((e) => (e.type === 'again' && e.unit === 'blue-0' ? [e.by] : [])));
        s = state;
        if (s.open) steps.push(done);
      }
    }
    return { by, state: s };
  };

  it('Perform va la última: si la acción la da otra skill, nadie lo pierde', () => {
    const lif = setUp([{ at: 'c3', id: 'lif-deadly-miracle', skills: { weapon: 'silver-axe-plus', c: 'in-hels-name' } }], [{ at: 'c5' }]);
    const both = run(lif, [adjust({ unit: 'blue-0', statuses: ['canto-1', 'perform'], penalties: { atk: 30 } }, { unit: 'blue-1', statuses: ['perform'] })]);
    const { by, state } = givers(lif, both, attack('blue-0', 'c4', 'red-0'));
    expect(by).toEqual(['in-hels-name', 'perform']);
    expect(at(lif, 'blue-1', state).statuses).toEqual([]);
    const wolf = setUp([{ at: 'c3', id: 'felix-lone-wolf-blade', skills: { weapon, b: 'lone-wolf' } }]);
    expect(givers(wolf, run(wolf, [status('blue-0', 'perform')])).by).toEqual(['lone-wolf', 'perform']);
  });

  it('Glaðsbók no gasta su vez si la acción del aliado la da una skill suya', () => {
    const second = (own: UnitBuild['skills']) => {
      const m = setUp(
        [{ at: 'c4', id: 'felix-lone-wolf-blade', skills: { weapon, ...own } }, { at: 'd4', skills: { weapon } }, { at: 'c3', id: 'sharena-hopeful-princess', skills: { weapon: 'gladsbok' } }],
        [{ at: 'c5', id: 'caineghis-gallias-lion-king' }, { at: 'd5', id: 'caineghis-gallias-lion-king' }],
      );
      const first = run(m, [attack('blue-0', 'c4', 'red-0')]);
      const { events } = applyStep(m, { ...first, phase: 'blue' }, attack('blue-1', 'd4', 'red-1'));
      return [at(m, 'blue-0', first).acted, events.flatMap((e) => (e.type === 'again' ? [`${e.by}→${e.unit}`] : []))];
    };
    expect(second({ b: 'lone-wolf' })).toEqual([false, ['gladsbok→blue-1']]);
    expect(second({})).toEqual([false, []]);
  });

  it('Lone Wolf sin combatir va antes que Canto: al romper un muro, Canto queda para la acción siguiente', () => {
    const wall = [...ROWS.slice(0, 6), '..1.....', ...ROWS.slice(7)];
    const m = setUp([{ at: 'c3', id: 'felix-lone-wolf-blade', skills: { weapon, b: 'lone-wolf' } }], [], wall);
    const s = run(m, [{ type: 'break-wall', unit: 'blue-0', to: 'c3', wall: 'c4' }], run(m, [status('blue-0', 'canto-1')]));
    const u = at(m, 'blue-0', s);
    expect([s.open, u.acted, u.cantoUsed, u.statuses.includes('isolation')]).toEqual([null, false, false, true]);
  });
});

describe('Styles', () => {
  const second = (m: Match) => {
    const s = nextTurn(m, m.start);
    return s.phase === 'blue' ? s : run(m, [over], s);
  };

  it('el de un arma Arcane cede ante el de otra de sus skills, y el del estado, ante los dos', () => {
    const styles = (skills: UnitBuild['skills'], ...statuses: string[]) => {
      const m = setUp([{ at: 'c3', id: 'lyon-demon-king', skills }]);
      return styleOf(m, run(m, [status('blue-0', ...statuses)], second(m)), 'blue-0')?.source;
    };
    expect(styles({ weapon: 'arcane-dessert' })).toBe('arcane-dessert');
    expect(styles({ weapon: 'arcane-dessert', emblem: 'emblem-lyn' })).toBe('emblem-lyn');
    expect(styles({ weapon: 'arcane-dessert' }, 'range-2-style')).toBe('arcane-dessert');
  });

  it('si no cambia el alcance, después del combate sigue habiendo movimientos', () => {
    const ends = (style: boolean) => {
      const m = setUp([{ at: 'd3', id: 'galzus-dark-blade-of-od', skills: { weapon: 'isaachs-brand', b: 'hit-and-run' } }], [{ at: 'd4' }]);
      // Con menos Atk, para que el rival siga en pie: si cae, nadie se mueve.
      return at(m, 'blue-0', run(m, [adjust({ unit: 'blue-0', penalties: { atk: 30 } }), attack('blue-0', 'd3', 'red-0', { style })])).square;
    };
    expect([ends(false), ends(true)]).toEqual(['d2', 'd2']);
  });

  it('con uno de alcance 2, Bulwark frena a 2 casillas; Obstruct, solo al lado', () => {
    // De d2 a d5 solo se llega por d4, a 2 casillas del rival.
    const reach = (sword: string, foe: Hero, style: boolean, ...statuses: string[]) => {
      const own = sword === 'sonic-sword' ? { at: 'd2', id: 'ares-black-knight' } as const : { at: 'd3', id: 'eirika-of-the-sacred' } as const;
      const m = setUp([{ ...own, skills: { weapon: sword } }], [{ at: 'f4', ...foe }]);
      return moves(m, 'blue-0', run(m, [status('red-0', ...statuses)]), { style }).includes('d5');
    };
    expect([reach('sonic-sword', {}, true), reach('sonic-sword', {}, false, 'bulwark'), reach('sonic-sword', {}, true, 'bulwark')]).toEqual([true, true, false]);
    expect(reach('sonic-sword', { skills: { b: 'obstruct-3' } }, true)).toBe(true);
    // El texto de Wind Sword no dice nada de Bulwark.
    expect(reach('azure-twin-edge', {}, true, 'bulwark')).toBe(true);
  });

  it('Canto (Rem.) cuenta el rodeo que obliga a dar Bulwark', () => {
    // De a5 a c5 hay 2 casillas y quedan 2 para Canto; con el Style, solo por la fila 6: 4, y no queda ninguna.
    const left = (style: boolean) => {
      const m = setUp([{ at: 'a5', id: 'ares-black-knight', skills: { weapon: 'sonic-sword', seal: canto } }], [{ at: 'b3' }, { at: style ? 'e5' : 'd5', id: 'caineghis-gallias-lion-king' }]);
      const s = run(m, [adjust({ unit: 'blue-0', statuses: ['mobility-increased'] }, { unit: 'red-0', statuses: ['bulwark'] }), attack('blue-0', 'c5', 'red-1', { style })]);
      return [at(m, 'blue-0', s).square, s.open?.canto ?? 0];
    };
    expect([left(false), left(true)]).toEqual([['c5', 2], ['c5', 0]]);
  });
});

describe('Charge con Leap', () => {
  it('pasa por encima de una casilla de agua, pero no de dos seguidas', () => {
    const reach = (rows: readonly string[], b?: string) => {
      const m = setUp([{ at: 'd3', id: CAVALRY, skills: b ? { b } : {} }], [], rows);
      return moves(m, 'blue-0', run(m, [adjust({ unit: 'blue-0', statuses: ['charge', 'gravity'] })])).filter((s) => s[0] === 'd');
    };
    const two = [...WATER.slice(0, 4), 'WWWWWWWW', ...WATER.slice(5)];
    expect([reach(WATER), reach(WATER, 'brio'), reach(two, 'brio')]).toEqual([['d2', 'd3', 'd4'], ['d2', 'd3', 'd4', 'd6'], ['d2', 'd3', 'd4']]);
  });
});

describe('a quién llega cada efecto', () => {
  it('Sneering Axe y Dusk-Dawn Staff dejan su estado también a los rivales a 2 casillas del objetivo', () => {
    const left = (id: string, own: UnitBuild['skills'], from: Square, to: Square) => {
      const m = setUp([{ at: from, id, skills: own }], [{ at: 'c5', id: 'caineghis-gallias-lion-king' }, { at: 'd6' }, { at: 'f7' }]);
      const s = run(m, [attack('blue-0', to, 'red-0')]);
      return ['red-0', 'red-1', 'red-2'].map((r) => at(m, r, s).statuses);
    };
    expect(left('hector-general-of-ostia', { weapon: 'sneering-axe' }, 'c4', 'c4')).toEqual([['panic'], ['panic'], []]);
    expect(left('azama-carefree-monk', { weapon: 'dusk-dawn-staff' }, 'c3', 'c3')).toEqual([['counterattacks-disrupted'], ['counterattacks-disrupted'], []]);
  });

  it("Ostia's Pulse II solo ayuda a los tipos de movimiento con dos unidades o menos", () => {
    const m = setUp([{ at: 'a1', id: CAVALRY, skills: { weapon, special: 'moonbow', c: 'ostias-pulse-ii' } }, { at: 'b1', id: CAVALRY }, { at: 'c1' }, { at: 'd1' }, { at: 'e1' }]);
    expect(['blue-0', 'blue-1', 'blue-2'].map((id) => at(m, id).bonuses)).toEqual([{ def: 6, res: 6 }, { def: 6, res: 6 }, {}]);
    expect(at(m, 'blue-0').specialCount).toBe(1);
  });

  it('Instruct no cuenta los stats "fantasma" al empezar el turno', () => {
    const talent = (seal?: string) => {
      const m = setUp([{ at: 'c3', skills: { weapon, c: 'instruct-3', ...(seal ? { seal } : {}) } }, { at: 'c4', id: 'caeda-talyss-heart' }]);
      return at(m, 'blue-1').greatTalent;
    };
    expect(talent('phantom-spd-3')).toEqual(talent());
  });
});

describe('asistencias', () => {
  const helped = (assistId: string, own: object, theirs: object, more: UnitBuild['skills'] = {}, id = INFANTRY) => {
    const m = setUp([{ at: 'c3', id, skills: { assist: assistId, ...more } }, { at: 'c4' }, { at: 'c7' }]);
    const s = run(m, [adjust({ unit: 'blue-0', ...own }, { unit: 'blue-1', ...theirs }, { unit: 'blue-2', hp: 10 })]);
    return { m, s, problem: assistProblem(m, s, 'blue-0', 'c3', 'blue-1'), after: () => run(m, [assist('blue-0', 'c3', 'blue-1')], s) };
  };

  it('Harsh Command no se puede usar sin penalizaciones que quitar; los bonus que invierte Panic no cuentan', () => {
    const problem = (id: string, theirs: object) => helped(id, {}, theirs).problem !== null;
    expect(problem('harsh-command', {})).toBe(true);
    expect(problem('harsh-command', { bonuses: { atk: 6 }, statuses: ['panic'] })).toBe(true);
    expect(problem('harsh-command', { penalties: { atk: 5 } })).toBe(false);
    expect(problem('harsh-command-plus', { statuses: ['panic'] })).toBe(false);
  });

  it('Reciprocal Aid no cura a quien tiene Deep Wounds, y el otro baja igual', () => {
    const { m, after } = helped('reciprocal-aid', { hp: 30 }, { hp: 5, statuses: ['deep-wounds'] });
    expect(['blue-0', 'blue-1'].map((id) => at(m, id, after()).hp)).toEqual([5, 5]);
  });

  it('dos Live to Serve no se suman: cuenta la mayor', () => {
    const staff = 'maribelle-dire-damsel';
    const healed = (more: UnitBuild['skills']) => at(...((x) => [x.m, 'blue-0', x.after()] as const)(helped('mend', { hp: 5 }, { hp: 5 }, more, staff))).hp;
    expect([healed({ b: 'live-to-serve-3' }), healed({ b: 'live-to-serve-3', seal: 'live-to-serve-3' })]).toEqual([15, 15]);
  });

  it('Heavenly Light cura a los demás aliados, no a la unidad ni al objetivo', () => {
    const { m, after } = helped('reconcile', { hp: 5, specialCount: 0 }, { hp: 5 }, { special: 'heavenly-light' }, 'maribelle-dire-damsel');
    const plain = helped('reconcile', { hp: 5 }, { hp: 5 }, {}, 'maribelle-dire-damsel');
    const hp = (x: Match, s: MatchState) => ['blue-0', 'blue-1', 'blue-2'].map((id) => at(x, id, s).hp);
    const [a, b, c] = hp(plain.m, plain.after());
    expect(hp(m, after())).toEqual([a, b, c! + 10]);
  });
});

describe('inicio de turno', () => {
  it('las Tactic cuentan solo a los aliados que siguen en el tablero', () => {
    const flier = 'shanna-sprightly-flier';
    const m = setUp([{ at: 'c3', skills: { c: 'atk-tactic-3' } }, { at: 'c4', id: flier }, { at: 'c5', id: flier }, { at: 'b3', id: flier }]);
    const bonus = (s: MatchState) => at(m, 'blue-1', nextTurn(m, s)).bonuses.atk ?? 0;
    expect([bonus(m.start), bonus(run(m, [adjust({ unit: 'blue-3', hp: 0 })]))]).toEqual([0, 6]);
  });

  it('Thief, con dos rivales empatados a Bonus, roba al que tiene uno de más arriba en la lista; con los mismos, a los dos', () => {
    const steal = (a: string[], b: string[]) => {
      const m = setUp([{ at: 'c3', skills: {} }], [{}, {}]);
      const actor = { unit: 'blue-0' };
      const s = run(m, [adjust({ unit: 'red-0', statuses: a }, { unit: 'red-1', statuses: b })]);
      return groupMembers(m, s, actor, { who: 'foes', mostBonuses: true });
    };
    // Resonance: Blades es la primera de la lista; Dodge, la 37.
    expect(steal(['dodge'], ['resonance-blades'])).toEqual(['red-1']);
    expect(steal(['dodge'], ['dodge'])).toEqual(['red-0', 'red-1']);
    expect(steal(['dodge', 'incited'], ['resonance-blades'])).toEqual(['red-0']);
  });
});
