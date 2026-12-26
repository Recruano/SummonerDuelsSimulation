/**
 * Las 10 skills que tenían una parte en `mapPart` y se terminaron el 2026-12-24 (más Black Eagle Claw,
 * que comparte Leap con Brio), con sus datos de verdad en el tablero. Salen del texto de la wiki
 * (con el juego solo está comprobada la Divine Vein en diagonal de Blazing Lion);
 * reglas en docs/mecanicas/mapa.md §8 a §11.
 */
import { describe, expect, it } from 'vitest';
import {
  MatchError,
  applyStep,
  assistProblem,
  createBoard,
  createMatch,
  forecastAttack,
  matchMoves,
  movementRange,
  tileAt,
  type Match,
  type MatchState,
  type MatchStep,
  type Square,
} from '../../src/engine';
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
const AZURA = 'azura-lady-of-reflection';
/** Canto (Rem.), para que haya un "después de Canto". */
const canto = 'gullinbursti';

/** Partida con esas skills reales; los que falten hasta 5 van a sus salidas. */
function setUp(blue: readonly Hero[], red: readonly Hero[] = [], rows: readonly string[] = ROWS): Match {
  const team = (list: readonly Hero[], starts: readonly Square[]) =>
    starts.map((start, i) => {
      const { at: square = start, id = INFANTRY, skills = {} } = list[i] ?? {};
      return { build: { ...neutralBuild(unit(id)), skills }, square };
    });
  return createMatch({ map: { rows }, teams: { blue: team(blue, LEFT), red: team(red, RIGHT) } }, ctx.lookup);
}

const assist = (id: string, to: Square, target: string, style = false): MatchStep => ({ type: 'assist', unit: id, to, target, ...(style && { style }) });
const done: MatchStep = { type: 'done' };
const acted = (m: Match, s: MatchState, ...ids: string[]) => ids.map((id) => at(m, id, s).acted);
/** El turno siguiente, cuando le toca al equipo azul. */
const blueNext = (m: Match, s: MatchState): MatchState => {
  const next = nextTurn(m, s);
  return next.phase === 'blue' ? next : run(m, [over], next);
};
const spent = (...ids: string[]) => adjust(...ids.map((unit) => ({ unit, acted: true })));

describe('Yours to Climb: Style para asistir de lejos', () => {
  const m = setUp([{ at: 'c3', id: AZURA, skills: { assist: 'yours-to-climb', seal: canto } }, { at: 'c8' }, { at: 'e5' }, { at: 'c4' }]);
  const start = run(m, [spent('blue-1', 'blue-2')]);

  it('llega a 5 casillas dentro de sus 3 filas o columnas, sin moverse', () => {
    expect(assistProblem(m, start, 'blue-0', 'c3', 'blue-1')).toMatch(/no está a 1 casilla/);
    expect(assistProblem(m, start, 'blue-0', 'c3', 'blue-1', true)).toBeNull();
    expect(assistProblem(m, start, 'blue-0', 'c3', 'blue-3', true)).toBeNull();
    expect(assistProblem(m, start, 'blue-0', 'c3', 'blue-2', true)).toMatch(/no llega a/);
    expect(assistProblem(m, start, 'blue-0', 'd3', 'blue-1', true)).toMatch(/no puede moverse/);
    expect(() => run(m, [assist('blue-0', 'd3', 'blue-1', true)], start)).toThrow(/no puede moverse/);
  });

  it('da otra acción, a su Canto no le queda movimiento y vuelve a actuar una vez', () => {
    const s = run(m, [assist('blue-0', 'c3', 'blue-1', true)], start);
    expect(s.open).toBeNull();
    expect(acted(m, s, 'blue-0', 'blue-1')).toEqual([false, false]);
    // Sin el Style, el Canto (Rem.) sí deja la acción abierta.
    expect(run(m, [spent('blue-3'), assist('blue-0', 'c3', 'blue-3')], start).open?.canto).toBe(2);
  });

  it('una vez por turno', () => {
    const s = run(m, [assist('blue-0', 'c3', 'blue-1', true), over, spent('blue-1')], start);
    expect(() => run(m, [assist('blue-0', 'c3', 'blue-1', true)], s)).toThrow(/no puede usar ahora un Style/);
    expect(assistProblem(m, nextTurn(m, s), 'blue-0', 'c3', 'blue-3', true)).toBeNull();
  });

  it('gastada su otra acción, tampoco reactiva Canto', () => {
    const once = run(m, [spent('blue-3'), assist('blue-0', 'c3', 'blue-3'), done], start);
    expect(at(m, 'blue-0', once)).toMatchObject({ acted: false, cantoUsed: false });
    const twice = run(m, [over, spent('blue-3'), assist('blue-0', 'c3', 'blue-3'), done], once);
    expect(at(m, 'blue-0', twice)).toMatchObject({ acted: true, cantoUsed: true });
  });

  it('no sirve para atacar', () => {
    const armed = setUp([{ at: 'c3', skills: { weapon, assist: 'yours-to-climb' } }], [{ at: 'c5' }]);
    expect(() => run(armed, [attack('blue-0', 'c3', 'red-0', { style: true })])).toThrow(MatchError);
  });

  it('Perform vuelve a actuar si se lo dan otra vez en el mismo turno', () => {
    const again = adjust({ unit: 'blue-1', statuses: ['perform'] });
    const once = run(m, [adjust({ unit: 'blue-1', acted: false, statuses: ['perform'] }), move('blue-1', 'c8')], start);
    expect([at(m, 'blue-1', once).acted, at(m, 'blue-1', once).statuses]).toEqual([false, []]);
    expect(at(m, 'blue-1', run(m, [over, again, move('blue-1', 'c8')], once)).acted).toBe(false);
  });
});

describe('Improviso: Song of Angels', () => {
  const m = setUp([{ at: 'c5', id: AZURA, skills: { assist: 'improviso', seal: canto } }, { at: 'c6' }, { at: 'b5' }, { at: 'd5' }, { at: 'g8' }]);
  const start = run(m, [adjust({ unit: 'blue-2', acted: true, hp: 30 }, { unit: 'blue-3', acted: true, hp: 20 }, { unit: 'blue-4', acted: true })]);
  const styled = run(m, [assist('blue-0', 'c5', 'blue-1', true), done], start);

  it('además de su asistencia, da otra acción al aliado de al lado con más HP que ya actuó', () => {
    expect(at(m, 'blue-1', styled).statuses).toContain('perform');
    expect(acted(m, styled, 'blue-2', 'blue-3', 'blue-4')).toEqual([false, true, true]);
    const plain = run(m, [assist('blue-0', 'c5', 'blue-1'), done], start);
    expect(acted(m, plain, 'blue-2', 'blue-3', 'blue-4')).toEqual([true, true, true]);
  });

  it('justo después de usarlo aún recupera su acción, con Isolation', () => {
    expect(at(m, 'blue-0', styled)).toMatchObject({ acted: false });
    expect(at(m, 'blue-0', styled).statuses).toContain('isolation');
  });

  it('descansa 2 turnos si dio la acción, y entre tanto ella no recupera la suya', () => {
    const second = blueNext(m, styled);
    expect(() => run(m, [assist('blue-0', 'c5', 'blue-1', true)], second)).toThrow(/no puede usar ahora un Style/);
    expect(at(m, 'blue-0', run(m, [assist('blue-0', 'c5', 'blue-1'), done], second)).acted).toBe(true);
    const third = blueNext(m, second);
    expect(at(m, 'blue-0', run(m, [assist('blue-0', 'c5', 'blue-1', true), done], third)).acted).toBe(false);
  });

  it('con empate a HP no la recibe nadie, y el Style no descansa', () => {
    const tied = run(m, [adjust({ unit: 'blue-3', hp: 30 }), assist('blue-0', 'c5', 'blue-1', true), done], start);
    expect(acted(m, tied, 'blue-2', 'blue-3')).toEqual([true, true]);
    expect(at(m, 'blue-0', tied).styleFrom).toBeLessThanOrEqual(1);
    expect(at(m, 'blue-0', run(m, [assist('blue-0', 'c5', 'blue-1'), done], blueNext(m, tied))).acted).toBe(false);
  });
});

/** En la fila 6: agua en b, d y e, y un muro que no se rompe en g. */
const LAKE = ['........', '........', '........', '........', '.W.WW.#.', '........', '........', '........', '........', '........'];

describe('Leap', () => {
  const m = setUp([{ at: 'b5', id: CAVALRY, skills: { c: 'brio' } }, { at: 'd5', id: CAVALRY, skills: { c: 'brio' } }, { at: 'g5', id: CAVALRY, skills: { c: 'brio' } }, { at: 'h4', id: CAVALRY }], [], LAKE);

  it('cruza una casilla que solo pisan los voladores, pero no se queda en ella', () => {
    const moves = matchMoves(m, m.start, 'blue-0');
    expect(tileAt(m.board, 'b6').terrain).toBe('water');
    expect(moves.has('b7')).toBe(true);
    expect(moves.has('b6')).toBe(false);
  });

  it('no cruza dos seguidas ni un muro', () => {
    const board = createBoard({ rows: LAKE });
    const from = (square: Square, leap: boolean) => movementRange(board, { id: 'x', side: 'blue', square, moveType: 'infantry', range: 1, movement: { leap } }, []);
    // b6 y d6 se cruzan con 2 casillas; de d6 no se pasa a e6, ni por g6 (muro) a g7.
    expect(from('b5', true).get('b7')).toMatchObject({ cost: 2, from: 'b6', canStop: true });
    expect(from('b5', true).get('b6')?.canStop).toBe(false);
    expect(from('b5', false).has('b7')).toBe(false);
    expect(from('c6', true).get('d6')).toMatchObject({ cost: 1, canStop: false });
    expect(from('c6', true).has('e6')).toBe(false);
    expect(from('g5', true).has('g6')).toBe(false);
  });

  it('también con Black Eagle Claw', () => {
    const beast = setUp([{ at: 'b5', id: 'edelgard-hegemon-husk', skills: { weapon: 'black-eagle-claw' } }], [], LAKE);
    expect(matchMoves(beast, beast.start, 'blue-0').has('b7')).toBe(true);
  });
});

describe('To Conquer Fate: Dual Strike a 2 casillas', () => {
  /** Golpes de blue-0, que no lleva la skill: la lleva blue-2, en `a5`. */
  const twice = (assist: string, ally: Square, statuses: readonly string[] = ['dual-strike'], own: readonly string[] = ['dual-strike']) => {
    const m = setUp([{ at: 'c5', skills: { weapon } }, { at: ally }, { at: 'a5', skills: { assist } }], [{ at: 'c6' }]);
    const s = run(m, [adjust({ unit: 'blue-0', statuses: own }, { unit: 'blue-1', statuses })]);
    return forecastAttack(m, s, { unit: 'blue-0', to: 'c5', target: 'red-0' }).combat.strikes.filter((x) => x.side === 'attacker').length;
  };

  it('vale para todo su equipo; sin ella, solo al lado', () => {
    expect(twice('reposition', 'c4')).toBe(2 * twice('reposition', 'c3'));
    expect(twice('to-conquer-fate', 'c3')).toBe(twice('reposition', 'c4'));
    expect(twice('to-conquer-fate', 'c2')).toBe(twice('reposition', 'c3'));
  });

  it('comparte también los bonus de stats, no solo los estados', () => {
    // "any Bonus effects active on unit", sin "(excluding stat bonuses)": visto en una partida.
    const m = setUp([{ at: 'c5', skills: { weapon, assist: 'to-conquer-fate' } }, { at: 'c4' }]);
    const s = run(m, [adjust({ unit: 'blue-0', bonuses: { atk: 6, def: 5 } }, { unit: 'blue-1', bonuses: { def: 6 } }), { type: 'assist', unit: 'blue-0', to: 'c5', target: 'blue-1' }]);
    expect(at(m, 'blue-1', s).bonuses).toMatchObject({ atk: 6, def: 6 });
  });

  it('un aliado con Schism no cuenta, y quien lo tiene no ataca dos veces', () => {
    const single = twice('reposition', 'c3');
    expect(twice('reposition', 'c4', ['dual-strike', 'schism'])).toBe(single);
    expect(twice('to-conquer-fate', 'c3', ['dual-strike', 'schism'])).toBe(single);
    expect(twice('to-conquer-fate', 'c3', ['dual-strike'], ['dual-strike', 'schism'])).toBe(single);
  });
});

describe('Philanderer: tras la acción de un aliado con Bonded', () => {
  const m = setUp([{ at: 'c5', id: 'sylvain-ladies-knight', skills: { c: 'philanderer', seal: canto, assist: 'swap' } }, { at: 'c8' }, { at: 'g9' }, { at: 'd4' }]);
  const start = run(m, [adjust({ unit: 'blue-0', acted: true }, { unit: 'blue-1', statuses: ['bonded'] }, { unit: 'blue-2', statuses: ['bonded'] })]);

  it('si ya actuó y el aliado acaba a 3 casillas o menos, puede actuar otra vez', () => {
    expect(at(m, 'blue-0', run(m, [move('blue-1', 'c7')], start)).acted).toBe(false);
    expect(at(m, 'blue-0', run(m, [move('blue-2', 'g8')], start)).acted).toBe(true);
    expect(at(m, 'blue-0', run(m, [move('blue-3', 'd5')], start)).acted).toBe(true);
  });

  it('una vez por turno, y no se gasta mientras aún pueda actuar', () => {
    const early = run(m, [adjust({ unit: 'blue-0', acted: false }), move('blue-1', 'c7'), over, spent('blue-0'), adjust({ unit: 'blue-1', acted: false }), move('blue-1', 'c7')], start);
    expect(at(m, 'blue-0', early).acted).toBe(false);
    const twice = run(m, [spent('blue-0'), adjust({ unit: 'blue-1', acted: false }), move('blue-1', 'c7')], early);
    expect(at(m, 'blue-0', twice).acted).toBe(true);
  });

  it('se cuenta aparte de la de después de su Canto', () => {
    const own = run(m, [adjust({ unit: 'blue-0', acted: false }), assist('blue-0', 'd5', 'blue-3'), done], start);
    // La suya: usó una asistencia, activó Canto y hay aliados con Bonded en el mapa.
    expect(at(m, 'blue-0', own).acted).toBe(false);
    const after = run(m, [over, spent('blue-0'), move('blue-1', 'd7')], own);
    expect(at(m, 'blue-0', after).acted).toBe(false);
  });
});

describe('Awakening Voice: los Bonus protegidos', () => {
  const TIKI = 'tiki-everlasting-voice';
  const giver: Hero = { at: 'c4', skills: { c: 'brio' } };
  const deceit: Hero = { at: 'c9', id: AZURA, skills: { c: 'divine-deceit' } };
  const bonuses = ['truly-incited', 'atk-liberate', 'spd-liberate'];
  const kept = (tiki: Hero) => at(setUp([tiki, giver], [deceit]), 'blue-1').statuses.filter((s) => bonuses.includes(s)).length;

  it('a ella y a sus aliados a 3 casillas no se los quita Divine Deceit; más lejos, sí', () => {
    expect(kept({ at: 'c3', id: TIKI, skills: { weapon: 'awakening-voice' } })).toBe(3);
    expect(kept({ at: 'c3', id: TIKI })).toBe(0);
    expect(kept({ at: 'g4', id: TIKI, skills: { weapon: 'awakening-voice' } })).toBe(0);
  });

  it('tampoco los botones de los rivales', () => {
    const lost = (skills: UnitBuild['skills']) => {
      const m = setUp([{ at: 'c5', id: TIKI, skills }, { at: 'c6' }], [{ at: 'c8', id: 'thorr-sun-kissed-gods' }]);
      const s = run(m, [over, adjust({ unit: 'blue-1', bonuses: { atk: 6 }, statuses: ['hexblade'] }), { type: 'duo', unit: 'red-0' }]);
      return at(m, 'blue-1', s).statuses.includes('hexblade') ? 'conserva' : 'pierde';
    };
    expect([lost({ weapon: 'awakening-voice' }), lost({})]).toEqual(['conserva', 'pierde']);
  });
});

describe('Fight and Flight: Share Spoils+ dos veces por turno', () => {
  const again = (b: string) => {
    const m = setUp([{ at: 'a5', skills: { b } }, { at: 'c5', skills: { weapon } }, { at: 'd5', skills: { weapon } }, { at: 'e5', skills: { weapon } }], [{ at: 'c6' }, { at: 'd6' }, { at: 'e6' }]);
    // Se pone también después de que el rival acabe el turno: acabarlo quita las penalizaciones de quien aún podía actuar.
    const mark = (...ids: string[]) => adjust(...ids.map((unit) => ({ unit, hp: 1, statuses: ['share-spoils-plus'] })));
    const s = run(m, [mark('red-0'), attack('blue-1', 'c5', 'red-0'), over, mark('red-1', 'red-2'), attack('blue-2', 'd5', 'red-1'), attack('blue-3', 'e5', 'red-2')]);
    return acted(m, s, 'blue-1', 'blue-2', 'blue-3').map((a) => !a);
  };
  it('con ella en el equipo, dos; sin ella, una', () => {
    expect(again('fight-and-flight')).toEqual([true, true, false]);
    expect(again('wrath-3')).toEqual([true, false, false]);
  });
});

describe('Sacaen Hunter: Great Talent hasta +24 para ella', () => {
  const talent = { atk: 10, spd: 10 };
  const after = (killer: string) => {
    const m = setUp([{ at: 'c5', id: 'shamir-snipers-path', skills: { weapon: 'sacaen-hunter' } }, { at: 'd6', skills: { weapon } }, { at: 'g5' }], [{ at: 'c7' }]);
    const s = run(m, [adjust(...['blue-0', 'blue-1', 'blue-2'].map((unit) => ({ unit, greatTalent: talent })), { unit: 'red-0', hp: 1, statuses: ['exposure'] }), attack(killer, killer === 'blue-0' ? 'c5' : 'c6', 'red-0')]);
    expect(at(m, 'red-0', s).hp).toBe(0);
    return ['blue-0', 'blue-1', 'blue-2'].map((id) => at(m, id, s).greatTalent.atk);
  };
  it('sea quien sea quien derrote al rival con Exposure', () => {
    expect(after('blue-0')).toEqual([14, 12, 12]);
    expect(after('blue-1')).toEqual([14, 12, 12]);
  });
});

describe('Holy-Knight Glow: Frozen en la zona de su Special', () => {
  const sigurd: Hero = { at: 'c5', id: 'sigurd-honorable-nobles', skills: { weapon, special: 'holy-knight-glow' } };
  // Desde c5 contra c6 la zona son las 3 filas de b a d: 6, 7 y 8.
  const m = setUp([sigurd], [{ at: 'c6' }, { at: 'd7' }, { at: 'c8' }, { at: 'e6' }, { at: 'c9' }]);
  const frozen = (s: MatchState) => ['red-0', 'red-1', 'red-2', 'red-3', 'red-4'].filter((id) => at(m, id, s).statuses.includes('frozen'));
  /** Con defensa de sobra para que nadie caiga: a los caídos no se les ven estados. */
  const tough = { bonuses: { def: 60, res: 60 } };
  const hit = (specialCount: number, savior: readonly string[] = []) =>
    run(m, [adjust({ unit: 'blue-0', specialCount }, { unit: 'red-0', ...tough }, { unit: 'red-3', ...tough, statuses: savior }), attack('blue-0', 'c5', 'red-0')]);

  it('a todos los rivales que alcanzó, y a los de fuera no aunque estén más cerca del objetivo', () => {
    expect(frozen(hit(0))).toEqual(['red-0', 'red-1', 'red-2']);
  });

  it('sin activar el Special, a nadie', () => {
    expect(frozen(hit(4))).toEqual([]);
  });

  it('con Savior, lo recibe quien protege y no el protegido', () => {
    const s = hit(0, ['physical-twin-save']);
    expect([at(m, 'red-0', s).defenses, at(m, 'red-3', s).defenses]).toEqual([0, 1]);
    expect(frozen(s)).toEqual(['red-1', 'red-2', 'red-3']);
  });
});

describe('Blazing Lion: la Divine Vein aunque Roy caiga', () => {
  const m = setUp([{ at: 'c5', id: 'roy-of-binding', skills: { weapon, special: 'blazing-lion' } }], [{ at: 'c6', skills: { weapon } }]);
  const veins = (s: MatchState) => Object.keys(s.veins).sort();
  const fall = (specialCount: number) => run(m, [adjust({ unit: 'blue-0', hp: 1, specialCount }, { unit: 'red-0', bonuses: { atk: 60, def: 90 } }), attack('blue-0', 'c5', 'red-0')]);
  const lines = ['a6', 'a7', 'b6', 'b7', 'c6', 'c7', 'd6', 'd7', 'e6', 'e7'];

  it('si activó su Special, sí; si no, no', () => {
    const [fired, plain] = [fall(0), fall(5)];
    expect([at(m, 'blue-0', fired).square, at(m, 'blue-0', plain).square]).toEqual([null, null]);
    expect(veins(fired)).toEqual(lines);
    expect(new Set(Object.values(fired.veins).map((v) => `${v!.side} ${v!.status}`))).toEqual(new Set(['blue divine-vein-flame']));
    expect(veins(plain)).toEqual([]);
  });

  // Visto en el juego: Roy ataca con su Style de e4 a f3 y derrota a Est.
  it('en diagonal, las dos filas quedan como en el juego', () => {
    const open = Array.from({ length: 10 }, () => '........');
    const duel = setUp([{ at: 'e4', id: 'roy-of-binding', skills: { weapon: 'young-lion-edge', special: 'blazing-lion' } }], [{ at: 'f3' }, { at: 'f4' }, { at: 'g4' }, { at: 'h3' }], open);
    const s = run(duel, [adjust({ unit: 'blue-0', specialCount: 0 }, { unit: 'red-0', hp: 1 }), attack('blue-0', 'e4', 'red-0', { style: true })]);
    expect(at(duel, 'red-0', s).square).toBeNull();
    const front = ['d1', 'e2', 'f3', 'g4', 'h5'];
    const behind = ['f1', 'g2', 'h3'];
    expect(veins(s)).toEqual([...front, ...behind].sort());
  });

  it('salta los muros que no se rompen', () => {
    const wall = setUp([{ at: 'f5', id: 'roy-of-binding', skills: { weapon, special: 'blazing-lion' } }], [{ at: 'f6' }], LAKE);
    expect(veins(run(wall, [attack('blue-0', 'f5', 'red-0')]))).toEqual(['d6', 'd7', 'e6', 'e7', 'f6', 'f7', 'g7', 'h6', 'h7']);
  });

  it('si sobrevive, una sola vez, con el Special o sin él', () => {
    for (const specialCount of [0, 5]) {
      const start = run(m, [adjust({ unit: 'blue-0', specialCount })]);
      const { state, events } = applyStep(m, start, attack('blue-0', 'c5', 'red-0'));
      expect(at(m, 'blue-0', state).hp).toBeGreaterThan(0);
      expect(events.filter((e) => e.type === 'veins')).toHaveLength(1);
      expect(veins(state)).toEqual(lines);
    }
  });
});

describe('Schism en el mapa', () => {
  it('quien lo tiene no deja pasar gratis con Pathfinder, y al quitárselo pierde también lo que anulaba', () => {
    const m = setUp([{ at: 'c5' }, { at: 'c6' }, { at: 'd6', id: 'lissa-sprightly-cleric', skills: { assist: 'restore' } }]);
    const with_ = (statuses: readonly string[]) => run(m, [adjust({ unit: 'blue-1', statuses })]);
    expect(matchMoves(m, with_(['pathfinder']), 'blue-0').has('c8')).toBe(true);
    const split = with_(['pathfinder', 'dual-strike', 'hexblade', 'schism']);
    expect(matchMoves(m, split, 'blue-0').has('c8')).toBe(false);
    expect(at(m, 'blue-1', applyStep(m, split, assist('blue-2', 'd6', 'blue-1')).state).statuses).toEqual(['hexblade']);
  });
});
