/**
 * Skills reales con "una vez por turno" y Sing/Dance con Perform, en el tablero.
 * Reglas confirmadas jugando, docs/mecanicas/mapa.md §8 y §11: el efecto puede
 * actuar en cualquier combate del turno mientras no lo haya hecho ya.
 */
import { describe, expect, it } from 'vitest';
import { createMatch, type Match, type MatchState, type Square } from '../../src/engine';
import type { UnitBuild } from '../../src/engine/types';
import { ctx } from '../golden/gameData';
import { neutralBuild, unit } from './fixtures';
import { ARCHER, INFANTRY, LEFT, RIGHT, ROWS, adjust, at, attack, move, over, run } from './map-setup';

interface Hero {
  readonly at: Square;
  readonly id?: string;
  readonly skills?: UnitBuild['skills'];
}
const weapon = 'silver-sword-plus';

/** Partida con esas skills reales (con el catálogo entero); los que falten hasta 5 van a sus salidas. */
function setUp(blue: readonly Hero[], red: readonly Hero[] = []): Match {
  const team = (list: readonly Hero[], starts: readonly Square[]) =>
    starts.map((start, i) => {
      const { at: square = start, id = INFANTRY, skills = {} } = list[i] ?? {};
      return { build: { ...neutralBuild(unit(id)), skills }, square };
    });
  return createMatch({ map: { rows: ROWS }, teams: { blue: team(blue, LEFT), red: team(red, RIGHT) } }, ctx.lookup);
}

const used = (m: Match, id: string, s: MatchState) => Object.keys(at(m, id, s).used).filter((k) => k.endsWith('#combat'));

describe('"una vez por turno" en el combate', () => {
  it('Supreme Astra: se gasta en el combate en que activa el Special, aunque no sea el primero', () => {
    const m = setUp([{ at: 'c5', skills: { weapon, special: 'supreme-astra' } }], [{ at: 'c6' }]);
    const again = (specialCount: number) => adjust({ unit: 'blue-0', acted: false, specialCount }, { unit: 'red-0', hp: 40 });
    const first = run(m, [again(2), attack('blue-0', 'c5', 'red-0')]);
    expect(used(m, 'blue-0', first)).toEqual([]);
    const second = run(m, [move('red-1', 'g10'), again(0), attack('blue-0', 'c5', 'red-0')], first);
    expect(used(m, 'blue-0', second)).toEqual(['supreme-astra#combat']);
  });

  it.each(['covenant-blast', 'dragon-blast-ii'])('%s: a un aliado con Bonded, en el primer ataque de un rival en que cuente', (special) => {
    const m = setUp([{ at: 'a5', skills: { weapon, special } }, { at: 'c4', skills: { weapon } }], [{ at: 'c6', skills: { weapon } }, { at: 'd6', skills: { weapon } }]);
    const { hp } = at(m, 'blue-1');
    const lost = (s: MatchState) => hp - at(m, 'blue-1', s).hp;
    const bonded = adjust({ unit: 'blue-1', hp, statuses: ['bonded'] });
    const hit = (id: string, to: 'c5' | 'd4') => attack(id, to, 'blue-1', { free: true });
    // Sin Bonded no actúa ni se gasta; con él, actúa en el combate siguiente y una sola vez.
    const plain = run(m, [over, adjust({ unit: 'blue-1', statuses: [] }), hit('red-0', 'c5')]);
    expect(used(m, 'blue-0', plain)).toEqual([]);
    const reduced = run(m, [bonded, hit('red-1', 'd4')], plain);
    expect(lost(reduced)).toBeLessThan(lost(plain));
    expect(used(m, 'blue-0', reduced)).toEqual([`${special}#combat`]);
    const spent = run(m, [bonded, adjust({ unit: 'red-1', acted: false }), hit('red-1', 'd4')], reduced);
    expect(lost(spent)).toBe(lost(plain));
  });

  it.each([
    ['vali-god-of-vengeance', 'vengeful-god', 'miracle', 'vengeful-god'],
    ['vali-devoted-sister', 'bolganone-plus', 'invincible-sister', 'invincible-sister'],
  ])('%s: anular el daño después de Miracle, una vez por turno, ataque o defienda', (id, own, special, source) => {
    const m = setUp([{ at: 'c4', id, skills: { weapon: own, special } }], [{ at: 'c6', id: ARCHER, skills: { weapon: 'silver-bow-plus' } }]);
    const max = at(m, 'blue-0').hp;
    const dying = adjust({ unit: 'blue-0', acted: false, hp: Math.ceil(max / 3), specialCount: 0, penalties: { def: 40, res: 40 } }, { unit: 'red-0', bonuses: { atk: 60, res: 60 } });
    const saved = run(m, [move('blue-1', 'b1'), dying, attack('red-0', 'c6', 'blue-0')]);
    // La primera vez queda en 1 y cura 40; después, Miracle la deja en 1, pero sin lo demás.
    expect(at(m, 'blue-0', saved).hp).toBe(Math.min(max, 41));
    expect(used(m, 'blue-0', saved)).toEqual([`${source}#combat`]);
    const later = run(m, [dying, attack('blue-0', 'c4', 'red-0')], saved);
    expect(at(m, 'blue-0', later).hp).toBeLessThanOrEqual(1);
  });
});

describe('Váli con otro efecto que deja con 1 HP sin ser un Special', () => {
  /** Un rival la ataca con golpes mortales, con su Special listo: cómo acaba ella. */
  const struck = (bow: string, own: UnitBuild['skills'], ally: Omit<Hero, 'at'>) => {
    const vali = { at: 'c4', id: 'vali-god-of-vengeance', skills: { weapon: 'enraptured-god', special: 'invincible-sister', ...own } } as const;
    const m = setUp([vali, { at: 'c3', ...ally }], [{ at: 'c6', id: ARCHER, skills: { weapon: bow } }]);
    const dying = adjust({ unit: 'blue-0', hp: 20, specialCount: 0, penalties: { def: 40, res: 40 } }, { unit: 'red-0', greatTalent: { atk: 60, def: 60, res: 60 } });
    const s = run(m, [move('blue-2', 'c1'), dying, attack('red-0', 'c6', 'blue-0')]);
    return { max: at(m, 'blue-0').hp, special: used(m, 'blue-0', s), ...at(m, 'blue-0', s) };
  };

  it.each(['silver-bow-plus', 'brave-bow-plus'])('sin él, su Special la salva, anula el resto del daño y la cura (%s)', (bow) => {
    const { hp, max, special, greatTalent } = struck(bow, {}, {});
    expect(hp).toBe(Math.min(max, 41));
    expect(greatTalent).toEqual({ atk: 10, spd: 10 });
    expect(special).toEqual(['invincible-sister#combat']);
  });

  // Actúa antes que su Special, que con 1 HP ya no puede activarse (docs/mecanicas/combate.md §8).
  it.each<[string, UnitBuild['skills'], Omit<Hero, 'at'>]>([
    ['el anillo de Roy', { emblem: 'emblem-roy' }, {}],
    ['Devoted Breath de un aliado', {}, { id: 'fae-divine-dragon', skills: { weapon: 'devoted-breath' } }],
    ['Sacrifice Staff de un aliado', {}, { id: 'mist-helpful-sister', skills: { weapon: 'sacrifice-staff' } }],
  ])('con %s, el primer golpe la deja en 1 HP y el segundo la derrota', (_, own, ally) => {
    const one = struck('silver-bow-plus', own, ally);
    // Sigue en pie, pero no por su Special: no gasta el contador ni gana Great Talent.
    expect(one).toMatchObject({ square: 'c4', specialCount: 0, greatTalent: {} });
    expect(one.special).not.toContain('invincible-sister#combat');
    expect(struck('brave-bow-plus', own, ally)).toMatchObject({ hp: 0, square: null });
  });
});

describe('Sing y Dance sobre un aliado que aún no ha actuado', () => {
  const team = (assist: string) => setUp([{ at: 'c4', skills: { assist } }, { at: 'c5' }]);
  const step = { type: 'assist', unit: 'blue-0', to: 'c4', target: 'blue-1' } as const;

  it('las normales no se pueden usar', () => {
    for (const id of ['sing', 'dance', 'gray-waves-ii']) expect(() => run(team(id), [step])).toThrow('todavía puede actuar');
  });

  it('Yours to Climb e Improviso sí: le dan Perform', () => {
    for (const id of ['yours-to-climb', 'improviso']) {
      const m = team(id);
      const s = run(m, [step]);
      expect(at(m, 'blue-1', s)).toMatchObject({ acted: false });
      expect(at(m, 'blue-1', s).statuses).toContain('perform');
      const tired = run(m, [adjust({ unit: 'blue-1', acted: true }), step]);
      expect(at(m, 'blue-1', tired).acted).toBe(false);
      expect(at(m, 'blue-1', tired).statuses).not.toContain('perform');
    }
  });
});
