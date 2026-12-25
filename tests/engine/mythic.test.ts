/** Wings of Light y Wings of Light+ (página de la wiki, 2026-12-24): lo que dan a los aliados Mythic, contados en el tablero. */
import { describe, expect, it } from 'vitest';
import { createMatch, prepareBattle, runBattle, type MatchState, type Square } from '../../src/engine';
import { ctx } from '../golden/gameData';
import { neutralBuild, unit } from './fixtures';

const OWNER = 'seiros-saint-of-legend';
const MYTHIC = 'sothis-girl-on-the-throne';
const OTHER = 'alfonse-prince-of-askr';
/** Todo llano. */
const ROWS = ['xx......', 'xx......', ...Array<string>(6).fill('........'), '......xx', '......xx'];
/** Lejos de blue-0 (b3): fuera de sus 3 filas y sus 3 columnas. */
const FAR: readonly Square[] = ['d6', 'e7', 'f7', 'g7'];

/** blue-0 lleva la skill en b3; blue-1 y los demás, en `at` (por defecto, lejos). Ataca `who` a red-0. */
function fight(c: string, team: readonly string[], { who = 'blue-1', turn = 1, at = FAR }: { who?: string; turn?: number; at?: readonly Square[] } = {}) {
  const battle = (skills: object) => {
    const hero = (id: string, square: Square, own: object = {}) => ({ build: { ...neutralBuild(unit(id)), skills: { weapon: id === OTHER ? 'silver-sword-plus' : 'fire-breath-plus', ...own } }, square });
    const from: Square = who === 'blue-0' ? 'b3' : at[0]!;
    const foe = (from === 'b3' ? 'b4' : `${from[0]}${Number(from[1]) + 1}`) as Square;
    const m = createMatch(
      { map: { rows: ROWS }, teams: { blue: [hero(OWNER, 'b3', skills), ...team.map((id, i) => hero(id, at[i] ?? FAR[i]!))], red: [hero(OTHER, foe)] } },
      ctx.lookup,
    );
    const state: MatchState = { ...m.start, turn };
    const p = prepareBattle(m, state, { unit: who, to: from, target: 'red-0' });
    return runBattle(p.attacker, p.defender, p.rules);
  };
  const [plain, winged] = [battle({}), battle({ c })];
  const { atk, spd, def, res } = plain.attacker.combatStats;
  const more = winged.attacker.combatStats;
  const taken = (b: typeof plain) => b.combat.strikes.filter((s) => s.side === 'defender').map((s) => s.damage)[0];
  return { boost: [more.atk - atk, more.spd - spd, more.def - def, more.res - res], taken: [taken(plain), taken(winged)] };
}
const all = (n: number) => [n, n, n, n];

describe('Wings of Light', () => {
  const c = 'wings-of-light';
  it('da 2 + turno a los aliados Mythic de todo el mapa, y a nadie más', () => {
    expect(fight(c, [MYTHIC]).boost).toEqual(all(3));
    expect(fight(c, [MYTHIC], { turn: 5 }).boost).toEqual(all(7));
    expect(fight(c, [OTHER]).boost).toEqual(all(0));
    expect(fight(c, [MYTHIC], { who: 'blue-0' }).boost).toEqual(all(0));
  });
  it('solo con 3 Mythic o menos en el equipo, contando a quien la lleva', () => {
    expect(fight(c, [MYTHIC, MYTHIC, OTHER]).boost).toEqual(all(3));
    expect(fight(c, [MYTHIC, MYTHIC, MYTHIC]).boost).toEqual(all(0));
  });
});

describe('Wings of Light+', () => {
  const c = 'wings-of-light-plus';
  it('a los aliados Mythic, turno + 3 (máximo 8) y 30 % menos de daño', () => {
    const { boost, taken } = fight(c, [MYTHIC]);
    expect(boost).toEqual(all(4));
    // Los +4 de Def y, de los 14 que quedan, el 30 % menos (4,2 → 4).
    expect(taken).toEqual([18, 10]);
    expect(fight(c, [MYTHIC], { turn: 5 }).boost).toEqual(all(8));
    expect(fight(c, [OTHER]).boost).toEqual(all(0));
  });
  it('se suma a los +4 de sus 3 filas o 3 columnas, que valen para cualquiera', () => {
    expect(fight(c, [OTHER], { at: ['c6'] }).boost).toEqual(all(4));
    expect(fight(c, [MYTHIC], { at: ['c6'] }).boost).toEqual(all(8));
  });
  it('la unidad tiene +5 con otro Mythic en el equipo o con un aliado en esa zona', () => {
    expect(fight(c, [OTHER], { who: 'blue-0' }).boost).toEqual(all(0));
    expect(fight(c, [MYTHIC], { who: 'blue-0' }).boost).toEqual(all(5));
    expect(fight(c, [OTHER], { who: 'blue-0', at: ['c6'] }).boost).toEqual(all(5));
  });
});
