/**
 * Después del combate, de quien cae solo actúa lo que su Special reparte entre sus aliados si se activó: lo dicen los
 * textos de Fire Emblem, Holy Knight Aura o Righteous Wind ("aunque sus HP lleguen a 0") y, sin que su texto lo diga,
 * se ve en el juego con Ascendant King (tests/golden/trailers.json). Regla en docs/mecanicas/combate.md §9.
 */
import { describe, expect, it } from 'vitest';
import { createMatch, type Match, type MatchState } from '../../src/engine';
import type { UnitBuild } from '../../src/engine/types';
import { ctx } from '../golden/gameData';
import { neutralBuild, unit } from './fixtures';
import { INFANTRY, LEFT, RIGHT, ROWS, adjust, at, attack, run } from './map-setup';

const sword = { weapon: 'silver-sword-plus' };

/** blue-0 lleva ese Special; blue-1 está a su lado y red-0, delante, lo derrota al contraatacar. */
function setUp(special: string, id = INFANTRY): Match {
  const team = (skills: UnitBuild['skills'], starts: readonly string[], first: string) =>
    starts.map((square, i) => ({ build: { ...neutralBuild(unit(i === 0 ? id : INFANTRY)), skills: i === 0 ? skills : sword }, square: (i === 0 ? first : square) as (typeof LEFT)[number] }));
  return createMatch({ map: { rows: ROWS }, teams: { blue: team({ ...sword, special }, LEFT, 'c5'), red: team(sword, RIGHT, 'c6') } }, ctx.lookup);
}

const fall = (m: Match, specialCount: number): MatchState =>
  run(m, [adjust({ unit: 'blue-0', hp: 1, specialCount }, { unit: 'blue-1', hp: 5 }, { unit: 'red-0', bonuses: { atk: 60, def: 90 } }), attack('blue-0', 'c5', 'red-0')]);

/** Lo que cambia en su aliado si el Special se activó y si no, con quien lo lleva ya derrotado. */
function shared<T>(special: string, read: (m: Match, s: MatchState) => T, id?: string): readonly [T, T] {
  const m = setUp(special, id);
  return [0, 5].map((count) => {
    const s = fall(m, Math.min(count, m.heroes.get('blue-0')!.maxSpecialCount ?? 0));
    expect(at(m, 'blue-0', s).square).toBeNull();
    return read(m, s);
  }) as unknown as readonly [T, T];
}

describe('lo que reparte el Special de quien cae', () => {
  it('Holy Knight Aura: Atk +6 y 1 casilla más a los aliados', () => {
    const [fired, plain] = shared('holy-knight-aura', (m, s) => ({ atk: at(m, 'blue-1', s).bonuses.atk ?? 0, far: at(m, 'blue-1', s).statuses.includes('mobility-increased') }));
    expect([fired, plain]).toEqual([{ atk: 6, far: true }, { atk: 0, far: false }]);
  });

  it('Righteous Wind: cura 10 a los aliados', () => {
    const [fired, plain] = shared('righteous-wind', (m, s) => at(m, 'blue-1', s).hp);
    expect(fired - plain).toBe(10);
  });

  it('Ascendant King y Makings of a King: Great Talent a los aliados a 3 filas o columnas', () => {
    const talent = (special: string) => shared(special, (m, s) => at(m, 'blue-1', s).greatTalent.atk ?? 0);
    const gained = (special: string) => talent(special).reduce((a, b) => a - b);
    expect(['ascendant-king', 'makings-of-a-king'].map(gained)).toEqual([4, 2]);
  });
});
