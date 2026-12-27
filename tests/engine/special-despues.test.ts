/**
 * Los Specials que actúan después del combate: Galeforce, los dos Njörun's Zeal y Requiem Dance. Se activan si el
 * contador queda a 0 al terminar un combate que inició la unidad, y solo se gastan si la acción la dan ellos
 * (wiki, plantilla "Galeforce notes", leída el 2026-12-27). Reglas en docs/mecanicas/mapa.md §10.
 */
import { describe, expect, it } from 'vitest';
import weapons from '../../data/effects/weapons.json';
import { createMatch, type Match, type MatchState, type SkillData, type SkillEffectBlock, type Square } from '../../src/engine';
import type { UnitBuild } from '../../src/engine/types';
import { ctx } from '../golden/gameData';
import { neutralBuild, unit } from './fixtures';
import { INFANTRY, LEFT, RIGHT, ROWS, adjust, afterCombat, at, attack, over, passive, run } from './map-setup';

interface Hero {
  readonly at: Square;
  readonly id?: string;
  readonly skills?: UnitBuild['skills'];
}

/** Partida con skills reales; `extra` se añade a las de blue-0. */
function setUp(blue: readonly Hero[], red: readonly Hero[], extra?: SkillData): Match {
  const first = new Set<UnitBuild>();
  const team = (list: readonly Hero[], starts: readonly Square[]) =>
    starts.map((start, i) => {
      const { at: square = start, id = INFANTRY, skills = {} } = list[i] ?? {};
      const build = { ...neutralBuild(unit(id)), skills };
      if (list === blue && i === 0) first.add(build);
      return { build, square };
    });
  const teams = { blue: team(blue, LEFT), red: team(red, RIGHT) };
  const hero: typeof ctx.lookup.hero = (build) => {
    const h = ctx.lookup.hero(build);
    return extra && first.has(build) ? { ...h, skills: [...h.skills, extra] } : h;
  };
  return createMatch({ map: { rows: ROWS }, teams }, { ...ctx.lookup, hero });
}

const TANK = { at: 'c6', id: 'hector-general-of-ostia', skills: { weapon: 'silver-axe-plus' } } as const;
const LEIF = 'leif-unifier-of-thracia';
const weaponOf = (id: string) => (id === LEIF ? 'silver-bow-plus' : 'silver-sword-plus');
const duel = (special: string, extra?: SkillData, id = INFANTRY) => setUp([{ at: 'c5', id, skills: { weapon: weaponOf(id), special } }], [TANK], extra);
/** Ataca con ese contador, con los dos lejos de caer. */
const strike = (m: Match, specialCount: number, from?: MatchState): MatchState =>
  run(m, [adjust({ unit: 'blue-0', specialCount, hp: at(m, 'blue-0').hp }, { unit: 'red-0', hp: at(m, 'red-0').hp }), attack('blue-0', at(m, 'blue-0', from).square!, 'red-0')], from);
const seen = (m: Match, s: MatchState) => ({ acted: at(m, 'blue-0', s).acted, count: at(m, 'blue-0', s).specialCount, slow: at(m, 'blue-0', s).statuses.includes('gravity') });

describe('Galeforce', () => {
  const m = duel('galeforce');

  it('da otra acción si acaba el combate cargado, y su contador vuelve al máximo', () => {
    expect(seen(m, strike(m, 0))).toEqual({ acted: false, count: 5, slow: false });
    expect(seen(m, strike(m, 1))).toEqual({ acted: false, count: 5, slow: false });
  });

  it('sin cargar, no', () => {
    const s = strike(m, 5);
    expect(at(m, 'blue-0', s).specialCount).toBeGreaterThan(0);
    expect(at(m, 'blue-0', s).acted).toBe(true);
  });

  it('una vez por turno: la segunda vez se queda cargado', () => {
    const again = run(m, [over], strike(m, 0));
    expect(seen(m, strike(m, 0, again))).toEqual({ acted: true, count: 0, slow: false });
  });

  it('si otra skill da ya la acción, va antes, y Galeforce espera al combate siguiente', () => {
    const both = duel('galeforce', afterCombat('tormenta', [{ type: 'another-action', target: 'unit' }], { if: { type: 'unit-initiates' } }));
    const first = strike(both, 0);
    expect(seen(both, first)).toEqual({ acted: false, count: 0, slow: false });
    expect(Object.keys(at(both, 'blue-0', first).used)).toEqual(['tormenta#again']);
    expect(seen(both, strike(both, 0, run(both, [over], first)))).toEqual({ acted: false, count: 5, slow: false });
  });

  it('no actúa al defenderse', () => {
    const s = run(m, [over, adjust({ unit: 'blue-0', acted: true, specialCount: 0 }), attack('red-0', 'c6', 'blue-0')]);
    expect(seen(m, s)).toEqual({ acted: true, count: 0, slow: false });
  });
});

describe('Njörun’s Zeal', () => {
  it.each(['njoruns-zeal', 'njoruns-zeal-ii'])('%s: solo si está cargado, y con el movimiento limitado a 1 casilla', (special) => {
    const m = duel(special, undefined, LEIF);
    const from = run(m, [adjust({ unit: 'blue-0', square: 'c4' })]);
    expect(seen(m, strike(m, 0, from))).toEqual({ acted: false, count: 3, slow: true });
    const { acted, slow } = seen(m, strike(m, 3, from));
    expect([acted, slow]).toEqual([true, false]);
  });
});

describe('Requiem Dance', () => {
  const m = setUp([{ at: 'c5', skills: { weapon: 'silver-sword-plus', special: 'requiem-dance' } }, { at: 'b5' }, { at: 'd5' }], [TANK]);
  const allies = (hp: number, other: number) => run(m, [adjust({ unit: 'blue-1', acted: true, hp }, { unit: 'blue-2', acted: true, hp: other })]);
  const after = (s: MatchState) => ['blue-1', 'blue-2'].map((id) => [at(m, id, s).acted, at(m, id, s).statuses.includes('gravity')]);

  it('cargado, el aliado con más HP que ya actuó vuelve a actuar, con el movimiento limitado', () => {
    const s = strike(m, 0, allies(20, 30));
    expect(after(s)).toEqual([[true, false], [false, true]]);
    expect(seen(m, s)).toEqual({ acted: true, count: 3, slow: false });
  });

  it('sin cargar, nadie', () => {
    expect(after(strike(m, 3, allies(20, 30)))).toEqual([[true, false], [true, false]]);
  });

  it('si empatan a HP no se activa y sigue cargado', () => {
    const s = strike(m, 0, allies(30, 30));
    expect(after(s)).toEqual([[true, false], [true, false]]);
    expect(at(m, 'blue-0', s).specialCount).toBe(0);
  });
});

it('Closing Florets: sin pareja de apoyo en el equipo, baja 2 el del aliado con más Spd a 2 casillas o menos', () => {
  const onMap = weapons['closing-florets'].effects.filter((b) => b.when === 'on-map') as unknown as SkillEffectBlock[];
  const charged = { weapon: 'silver-sword-plus', special: 'moonbow' };
  /** Los contadores de Marth (más Spd) y de Alfonse al empezar, con Marth en esa casilla. */
  const counts = (fast: Square) => {
    const m = setUp([{ at: 'c4' }, { at: fast, id: 'marth-altean-prince', skills: charged }, { at: 'c5', skills: charged }], [], passive('closing-florets', onMap));
    return ['blue-1', 'blue-2'].map((id) => at(m, id).specialCount);
  };
  expect(counts('c3')).toEqual([0, 2]);
  // A 3 casillas ya no cuenta: le toca al siguiente.
  expect(counts('c1')).toEqual([2, 0]);
});
