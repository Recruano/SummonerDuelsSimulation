import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { heroStats, level40Stats, maxDragonflowers } from '../../src/engine/stats';
import type { Stats, UnitBuild, UnitData } from '../../src/engine/types';
import level40Wiki from './level40-wiki.json';

/**
 * level40-wiki.json: por cada unidad, sus stats a nivel 40, 5★, neutrales y sin
 * nada extra (HP/Atk/Spd/Def/Res) según la página "Level 40 stats table" de la
 * wiki, y como sexto número cuánto suma a cada stat la tabla "with
 * Dragonflowers" (máximo de flores / 5). Datos de la wiki (CC BY-NC-SA),
 * generados con scripts/wiki/ el 2026-12-18.
 */
const WIKI = level40Wiki as Record<string, number[]>;

const { units } = loadGameData();

function asArray(stats: Stats): number[] {
  return [stats.hp, stats.atk, stats.spd, stats.def, stats.res];
}

function neutralBuild(unit: UnitData, dragonflowers: number): UnitBuild {
  return {
    unitId: unit.id,
    asset: null,
    flaw: null,
    merges: 0,
    dragonflowers,
    resplendent: false,
    summonerSupport: 'none',
    skills: {},
  };
}

/** Unidades cuyo cálculo no coincide con la wiki, con lo que da cada lado. */
function mismatches(compute: (unit: UnitData) => number[], expected: (row: number[]) => number[]): string[] {
  return units.flatMap((unit) => {
    const row = WIKI[unit.wikiPage];
    if (!row) return [`${unit.wikiPage}: no está en la tabla`];
    const ours = compute(unit);
    const theirs = expected(row);
    return ours.join() === theirs.join() ? [] : [`${unit.wikiPage}: motor ${ours.join('/')} ≠ wiki ${theirs.join('/')}`];
  });
}

describe('data/units.json', () => {
  it('tiene todas las unidades jugables de la wiki, una vez cada una', () => {
    expect(units.length).toBe(Object.keys(WIKI).length);
    expect(new Set(units.map((u) => u.wikiPage)).size).toBe(units.length);
  });

  it('cubre los 24 tipos de arma y los cuatro tipos de movimiento', () => {
    expect(new Set(units.map((u) => u.weaponType)).size).toBe(24);
    expect(new Set(units.map((u) => u.moveType))).toEqual(new Set(['infantry', 'armored', 'cavalry', 'flying']));
  });

  it('nivel 40 neutral = tabla de la wiki, en todas las unidades', () => {
    expect(mismatches((u) => asArray(level40Stats(u)), (row) => row.slice(0, 5))).toEqual([]);
  });

  it('con el máximo de flores = tabla de la wiki con flores, en todas las unidades', () => {
    expect(
      mismatches(
        // La tabla no cuenta el +1 que los Aided traen de serie.
        (u) => asArray(heroStats(u, neutralBuild(u, maxDragonflowers(u)))).map((v) => v - (u.aided ? 1 : 0) - (u.vista ? 2 : 0)),
        (row) => row.slice(0, 5).map((v) => v + row[5]!),
      ),
    ).toEqual([]);
  });

  it('casos conocidos', () => {
    const byPage = new Map(units.map((u) => [u.wikiPage, u]));
    const ophelia = byPage.get('Ophelia: Dramatic Heroine')!;
    expect(ophelia.id).toBe('ophelia-dramatic-heroine');
    expect(asArray(level40Stats(ophelia))).toEqual([38, 37, 33, 20, 23]);
    expect(maxDragonflowers(ophelia)).toBe(45);
    expect(byPage.get('Alfonse: Prince of Askr')!.hasResplendent).toBe(false);
    // Nombres con letras fuera del inglés: el id queda en ASCII.
    expect(byPage.get('Þjazi: Ruthless Jötun')!.id).toBe('thjazi-ruthless-jotun');
  });

  it('héroes Duo y Harmonized (tablas DuoHero y HarmonizedHero de la wiki)', () => {
    const count = (kind: UnitData['duo']) => units.filter((u) => u.duo === kind).length;
    expect([count('duo'), count('harmonized')]).toEqual([62, 43]);
    const kind = (id: string) => units.find((u) => u.id === id)!.duo;
    expect(kind('alm-lovebird-duo')).toBe('duo');
    expect(kind('marth-timeless-warmth')).toBe('harmonized');
    expect(kind('ophelia-dramatic-heroine')).toBeUndefined();
  });

  it('héroes que pueden llevar Sing o Dance (tabla UnitSkills de la wiki)', () => {
    const dancers = units.filter((u) => u.dancer);
    expect(dancers).toHaveLength(65);
    // Las tres bestias: a ellas puede ir quien lleve Tome of Favors.
    expect(dancers.filter((u) => u.weaponType.endsWith('-beast')).map((u) => u.id)).toEqual(['leanne-forests-song', 'rafiel-blessed-wings', 'reyson-white-prince']);
  });
});

describe('máximo de flores de dragón (módulo MaxStatsTable de la wiki)', () => {
  const at = (releaseDate: string, moveType: UnitData['moveType'] = 'cavalry') =>
    maxDragonflowers({ releaseDate, moveType });

  it('infantería anterior a la 3.2.0 (2019-02-07): 45', () => {
    expect(at('2017-02-02', 'infantry')).toBe(45);
    expect(at('2019-02-06', 'infantry')).toBe(45);
    expect(at('2019-02-07', 'infantry')).toBe(40);
  });

  it('los demás bajan 5 en cada aniversario', () => {
    expect(at('2017-02-02')).toBe(40);
    expect(at('2020-08-17')).toBe(40);
    expect(at('2020-08-18')).toBe(35);
    expect(at('2021-08-17')).toBe(30);
    expect(at('2022-08-17')).toBe(25);
    expect(at('2023-08-16')).toBe(20);
    expect(at('2024-08-16')).toBe(15);
    expect(at('2025-08-15')).toBe(10);
    expect(at('2026-08-16')).toBe(10);
  });

  it('las unidades más nuevas: 5', () => {
    expect(at('2026-08-17')).toBe(5);
    expect(at('2026-12-18', 'infantry')).toBe(5);
  });
});
