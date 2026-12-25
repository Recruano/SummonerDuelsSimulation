/**
 * Las 10 últimas skills que tenían una parte sin escribir (8 en el mapa y 2 en el combate), con sus
 * datos de verdad en el tablero. Se terminaron el 2026-12-24. Salen del texto de la wiki: ninguna
 * está comprobada con el juego. Reglas en docs/mecanicas/mapa.md §5 a §11 y skills.md §Auras.
 */
import { describe, expect, it } from 'vitest';
import { applyStep, cantoSings, createMatch, forecastAttack, matchMoves, type AllySupportPair, type Match, type MatchState, type MatchStep, type Square } from '../../src/engine';
import type { UnitBuild } from '../../src/engine/types';
import { ctx } from '../golden/gameData';
import { neutralBuild, unit } from './fixtures';
import { INFANTRY, LEFT, RIGHT, ROWS, adjust, at, attack, nextTurn, over, run } from './map-setup';

interface Hero {
  readonly at?: Square;
  readonly id?: string;
  readonly skills?: UnitBuild['skills'];
}
const SWORD = 'silver-sword-plus';
const ARMOR = 'arden-strong-and-tough';
const CAVALRY = 'cain-the-bull';
const DAGGER = 'colm-capable-thief';
/** Canto (Rem.), que no es el de ningún Special. */
const CANTO = 'gullinbursti';

function setUp(blue: readonly Hero[], red: readonly Hero[] = [], more: { rows?: readonly string[]; supports?: readonly AllySupportPair[] } = {}): Match {
  const team = (list: readonly Hero[], starts: readonly Square[]) =>
    starts.map((start, i) => {
      const { at: square = start, id = INFANTRY, skills = {} } = list[i] ?? {};
      return { build: { ...neutralBuild(unit(id)), skills }, square };
    });
  const teams = { blue: team(blue, LEFT), red: team(red, RIGHT) };
  return createMatch({ map: { rows: more.rows ?? ROWS }, teams, supports: { blue: more.supports ?? [] } }, ctx.lookup);
}
const done: MatchStep = { type: 'done' };
const statuses = (m: Match, s: MatchState, id: string) => at(m, id, s).statuses;
/** Cambio de stats del rival en ese ataque. */
const foeChange = (m: Match, unitId: string, to: Square, target: string, s: MatchState = m.start) =>
  forecastAttack(m, s, { unit: unitId, to, target }).defender.combatChanges;

describe('Hippity-Hop Axe: 1 de daño a quien la lleva', () => {
  const axe = { id: 'altina-unrivaled-dawn', skills: { weapon: 'hippity-hop-axe' } };
  const lost = (from: Square, foe: Hero, changes: object = {}) => {
    const m = setUp([{ ...axe, at: from }, { at: 'c5', skills: { weapon: SWORD } }], [foe]);
    const start = run(m, [adjust({ unit: 'red-0', ...changes })]);
    return at(m, 'blue-0', start).hp - at(m, 'blue-0', run(m, [attack('blue-1', 'c5', 'red-0')], start)).hp;
  };

  it('si el rival de su aliado llegó a atacar', () => {
    expect(lost('c3', { at: 'c6', skills: { weapon: SWORD } })).toBe(1);
  });

  it('no, si el rival no atacó o si el aliado está a más de 2 casillas', () => {
    expect(lost('c3', { at: 'c6' })).toBe(0);
    expect(lost('c3', { at: 'c6', skills: { weapon: SWORD } }, { hp: 1 })).toBe(0);
    expect(lost('c2', { at: 'c6', skills: { weapon: SWORD } })).toBe(0);
  });
});

describe('Mighty Roar: no actúa con otro Savior', () => {
  const guarded = (c?: string) => {
    const m = setUp([{ at: 'c3', id: ARMOR, skills: { special: 'mighty-roar', ...(c ? { c } : {}) } }, { at: 'c4' }]);
    return ['blue-1', 'red-0'].map((id) => statuses(m, m.start, id).includes('magic-twin-save'));
  };

  it('sin Savior o con uno de P Save, sí', () => {
    expect(guarded()).toEqual([true, false]);
    expect(guarded('s-d-twin-p-save')).toEqual([true, false]);
  });

  it('con uno que protege de otras armas, no', () => {
    expect(guarded('a-d-far-save-3')).toEqual([false, false]);
    expect(guarded('d-r-near-save-3')).toEqual([false, false]);
    expect(guarded('a-r-twin-m-save')).toEqual([false, false]);
  });
});

describe('Firm Canto Curb: nadie les acaba la acción', () => {
  it('ni les deja el estado que la acaba en su próximo turno', () => {
    const m = setUp([{ at: 'c5', id: 'lyon-esteemed-royals' }], [{ at: 'c9', skills: { c: 'firm-canto-curb' } }, { at: 'e5' }, { at: 'c8' }, { at: 'h5' }]);
    const s = run(m, [adjust({ unit: 'red-0', acted: true }, { unit: 'red-3', acted: true }), { type: 'duo', unit: 'blue-0' }]);
    // A 3 casillas o menos de quien la lleva: ninguno de los dos efectos. Más lejos, los dos.
    expect([at(m, 'red-0', s).statuses, at(m, 'red-2', s).acted]).toEqual([[], false]);
    expect([at(m, 'red-1', s).acted, at(m, 'red-3', s).statuses]).toEqual([true, ['action-ends-after-start-of-turn']]);
  });

  it('tampoco el de después de un combate', () => {
    const left = (c: UnitBuild['skills']) => {
      const m = setUp([{ at: 'c5', skills: { weapon: SWORD, a: 'gray-illusion' } }], [{ at: 'c6' }, { at: 'c8', skills: c }]);
      const s = run(m, [adjust({ unit: 'red-1', acted: true }), attack('blue-0', 'c5', 'red-0')]);
      return at(m, 'red-1', s).statuses;
    };
    expect(left({})).toEqual(['action-ends-after-start-of-turn']);
    expect(left({ c: 'firm-canto-curb' })).toEqual([]);
  });
});

describe('Requiem Prayer: Sing/Dance con otro Canto', () => {
  const after = (skills: UnitBuild['skills'], specialCount: number) => {
    const m = setUp([{ at: 'c5', id: 'cordelia-knight-paragon', skills: { weapon: 'silver-lance-plus', special: 'requiem-prayer', ...skills } }, { at: 'c4' }], [{ at: 'c6' }]);
    const s = run(m, [adjust({ unit: 'blue-0', specialCount }, { unit: 'blue-1', acted: true }), attack('blue-0', 'c5', 'red-0')]);
    return { m, s };
  };

  it('con el Canto de otra skill, active o no su Special', () => {
    for (const count of [0, 2]) {
      const { m, s } = after({ seal: CANTO }, count);
      expect(cantoSings(m, s, 'blue-0')).toBe(true);
      expect(at(m, 'blue-1', run(m, [{ type: 'canto', to: 'c5', assist: 'blue-1' }], s)).acted).toBe(false);
    }
  });

  it('con el suyo solo se mueve', () => {
    const { m, s } = after({}, 0);
    expect(cantoSings(m, s, 'blue-0')).toBe(false);
    expect(at(m, 'blue-0', run(m, [{ type: 'canto', to: 'd4' }], s)).square).toBe('d4');
    expect(() => run(m, [{ type: 'canto', to: 'c5', assist: 'blue-1' }], s)).toThrow();
  });
});

describe("Light Is Time: otra acción o Time's Gate", () => {
  const m = setUp([{ at: 'c5', skills: { weapon: SWORD, special: 'light-is-time' } }, { at: 'c4' }, { at: 'd5' }], [{ at: 'c6' }]);
  const result = (...allies: { acted: boolean; hp?: number }[]) => {
    const changes = allies.map((a, i) => ({ unit: `blue-${i + 1}`, ...a }));
    const s = run(m, [adjust({ unit: 'blue-0', specialCount: 0 }, ...changes), attack('blue-0', 'c5', 'red-0')]);
    return { gate: statuses(m, s, 'blue-0').includes('times-gate'), acted: [at(m, 'blue-1', s).acted, at(m, 'blue-2', s).acted] };
  };

  it('uno solo con más HP: otra acción para él', () => {
    expect(result({ acted: true, hp: 20 }, { acted: true, hp: 10 })).toEqual({ gate: false, acted: [false, true] });
  });

  it('si empatan, o si ninguno ha actuado, Time’s Gate para ella', () => {
    expect(result({ acted: true, hp: 20 }, { acted: true, hp: 20 })).toEqual({ gate: true, acted: [true, true] });
    expect(result({ acted: false }, { acted: false })).toEqual({ gate: true, acted: [false, false] });
  });

  it('sin activar el Special, nada', () => {
    const s = run(m, [adjust({ unit: 'blue-0', specialCount: 3 }), attack('blue-0', 'c5', 'red-0')]);
    expect(statuses(m, s, 'blue-0')).toEqual([]);
  });
});

describe('Constant Dagger: se cambia de sitio con su pareja de apoyo', () => {
  const supports: readonly AllySupportPair[] = [{ heroes: [0, 1], rank: 'S' }];
  const places = (more: { weapon?: string; partner?: Hero; hp?: number; rows?: readonly string[]; pair?: boolean } = {}) => {
    const m = setUp(
      [{ at: 'c5', id: DAGGER, skills: { weapon: more.weapon ?? 'constant-dagger' } }, { at: 'c4', ...more.partner }],
      [{ at: 'c7', id: ARMOR, skills: { b: 'wary-fighter-3' } }],
      { ...(more.rows ? { rows: more.rows } : {}), supports: more.pair === false ? [] : supports },
    );
    const s = run(m, [adjust(...(more.hp ? [{ unit: 'red-0', hp: more.hp }] : [])), attack('blue-0', 'c5', 'red-0')]);
    return [at(m, 'blue-0', s).square, at(m, 'blue-1', s).square];
  };

  it('después del combate que inicia, también con el refinado', () => {
    expect(places()).toEqual(['c4', 'c5']);
    expect(places({ weapon: 'constant-dagger#skill1' })).toEqual(['c4', 'c5']);
  });

  it('no, si no es su pareja, si está a más de 2 casillas o si el rival cayó', () => {
    expect(places({ pair: false })).toEqual(['c5', 'c4']);
    expect(places({ partner: { at: 'c2' } })).toEqual(['c5', 'c2']);
    expect(places({ hp: 1 })).toEqual(['c5', 'c4']);
  });

  it('no, si uno de los dos no puede estar en la casilla del otro', () => {
    const trees = ROWS.map((row, i) => (i === 5 ? `${row.slice(0, 2)}F${row.slice(3)}` : row));
    expect(places({ rows: trees, partner: { id: CAVALRY } })).toEqual(['c5', 'c4']);
    expect(places({ rows: trees })).toEqual(['c4', 'c5']);
  });
});

describe('Tome of Favors: junto a una bestia que pueda llevar Sing o Dance', () => {
  const goes = (ally: string, weapon = 'tome-of-favors#skill1') => {
    const m = setUp([{ at: 'a3', id: 'athos-omniscient-one', skills: { weapon } }, { at: 'g8', id: ally }]);
    return matchMoves(m, m.start, 'blue-0').has('g7');
  };

  it('aunque no la tenga equipada, y a cualquier distancia', () => {
    expect(goes('reyson-white-prince')).toBe(true);
    expect(goes('leanne-forests-song')).toBe(true);
  });

  it('no con otra bestia, con quien baila sin ser bestia ni sin el refinado', () => {
    expect(goes('dimitri-echoing-roar')).toBe(false);
    expect(goes('azura-lady-of-reflection')).toBe(false);
    expect(goes('reyson-white-prince', 'tome-of-favors')).toBe(false);
  });
});

describe('Entombment: la Cadenza de un aliado', () => {
  const reach = (skills: UnitBuild['skills'], status: readonly string[] = [], foe: string = INFANTRY) => {
    const m = setUp([{ at: 'a5', skills: { special: 'entombment' } }, { at: 'c5', skills: { weapon: SWORD, ...skills } }], [{ at: 'c6', id: foe }, { at: 'd6' }]);
    // Al empezar el turno, Entombment deja Feud en los rivales más cercanos: aquí se quita para probar cada caso.
    const start = run(m, [adjust({ unit: 'red-0', statuses: [...status] }, { unit: 'red-1', statuses: [] })]);
    return run(m, [attack('blue-1', 'c5', 'red-0')], start).open?.cadenza.length ?? 0;
  };

  it('con el estado Feud en el rival o con una skill del aliado que anula las de todos', () => {
    expect(reach({}, ['feud'])).toBeGreaterThan(0);
    expect(reach({ c: 'impenetrable-void' })).toBeGreaterThan(0);
  });

  it('no con una que solo anula las de un color, ni sin nada', () => {
    // Red Feud anula las de todos solo si el rival es rojo; si no, solo las de los rojos.
    expect(reach({ c: 'red-feud-3' }, [], 'cordelia-knight-paragon')).toBe(0);
    expect(reach({ c: 'red-feud-3' })).toBeGreaterThan(0);
    expect(reach({})).toBe(0);
  });
});

describe('Flower of Ease: los rivales con algún Penalty en sus 3 columnas', () => {
  const change = (holder: Square, weapon = 'flower-of-ease', penalty = true) => {
    const m = setUp([{ at: holder, skills: { weapon } }, { at: 'd5', skills: { weapon: SWORD } }], [{ at: 'd6' }]);
    const s = run(m, [adjust({ unit: 'red-0', statuses: penalty ? ['guard'] : [] })]);
    return foeChange(m, 'blue-1', 'd5', 'red-0', s);
  };

  it('también en los combates de sus aliados, a cualquier número de filas', () => {
    expect(change('c2')).toEqual({ atk: -3, spd: 0, def: -3, res: -3 });
    expect(change('e9')).toEqual({ atk: -3, spd: 0, def: -3, res: -3 });
    expect(change('c2', 'flower-of-ease#skill1')).toEqual({ atk: -4, spd: 0, def: -4, res: -4 });
  });

  it('no a 2 columnas, ni a quien no tiene ninguno', () => {
    expect(change('b6')).toEqual({ atk: 0, spd: 0, def: 0, res: 0 });
    expect(change('c2', 'flower-of-ease', false)).toEqual({ atk: 0, spd: 0, def: 0, res: 0 });
  });
});

describe('Múspell Fireposy: Spd/Res según los aliados de quien la lleva', () => {
  const TOME = 'arvis-emperor-of-flame';
  const change = (attacker: 'blue-0' | 'blue-1', extra: readonly Hero[]) => {
    const weapon = 'muspell-fireposy#skill1';
    const m = setUp([{ at: 'd5', id: TOME, skills: { weapon } }, { at: 'd6', skills: { weapon: SWORD } }, ...extra], [{ at: 'd7' }]);
    return foeChange(m, attacker, attacker === 'blue-0' ? 'd5' : 'd6', 'red-0');
  };

  it('en sus combates y en los de sus aliados cuenta a los mismos', () => {
    expect(change('blue-0', [])).toMatchObject({ atk: 0, spd: -2, res: -2 });
    expect(change('blue-1', [])).toMatchObject({ atk: 0, spd: -2, res: -2 });
    // b4 está a 3 casillas de quien la lleva, y a 4 del que combate.
    expect(change('blue-1', [{ at: 'b4' }])).toMatchObject({ spd: -4, res: -4 });
    expect(change('blue-1', [{ at: 'b4' }, { at: 'e5' }, { at: 'd4' }])).toMatchObject({ spd: -6, res: -6 });
  });

  it('el rival tiene que estar a 3 casillas o menos de ella', () => {
    const m = setUp([{ at: 'd3', id: TOME, skills: { weapon: 'muspell-fireposy#skill1' } }, { at: 'd6', skills: { weapon: SWORD } }], [{ at: 'd7' }]);
    expect(foeChange(m, 'blue-1', 'd6', 'red-0')).toMatchObject({ spd: 0, res: 0 });
  });
});
