import { describe, expect, it } from 'vitest';
import {
  buildProblems,
  dragonflowerBonus,
  growthValue,
  heroStats,
  level40Stats,
  mergeBonus,
  summonerSupportBonus,
  visibleStats,
} from '../../src/engine/stats';
import type { StatKey, Stats, UnitBuild, UnitData, WeaponSkillData } from '../../src/engine/types';

// Stats de nivel 1 a 5★ y tasas de crecimiento: base de datos de la wiki
// (tabla UnitStats, CC BY-NC-SA), consultada el 2026-12-18.
function unit(id: string, baseStats: Stats, growthRates: Stats): UnitData {
  return {
    id,
    name: id,
    title: id,
    wikiPage: id,
    weaponType: 'red-sword',
    moveType: 'infantry',
    baseStats,
    growthRates,
    // Infantería de 2017: máximo de 45 flores (ver maxDragonflowers).
    releaseDate: '2017-02-02',
    hasResplendent: false,
    origins: ['heroes'],
  };
}

const alfonse = unit(
  'alfonse-prince-of-askr',
  { hp: 19, atk: 9, spd: 6, def: 8, res: 5 },
  { hp: 55, atk: 60, spd: 45, def: 55, res: 40 },
);
const nowi = unit(
  'nowi-eternal-youth',
  { hp: 17, atk: 6, spd: 5, def: 6, res: 5 },
  { hp: 65, atk: 65, spd: 50, def: 55, res: 50 },
);
const olwen = unit(
  'olwen-blue-mage-knight',
  { hp: 17, atk: 7, spd: 8, def: 5, res: 6 },
  { hp: 40, atk: 45, spd: 60, def: 35, res: 55 },
);

const OTHER: Record<StatKey, StatKey> = { hp: 'atk', atk: 'hp', spd: 'hp', def: 'hp', res: 'hp' };

/**
 * Comprueba la tabla "desventaja / neutral / ventaja" de nivel 40 a 5★ que
 * muestra la wiki en la página de cada héroe.
 */
function expectLevel40Table(u: UnitData, table: Record<StatKey, [number, number, number]>) {
  for (const [key, [flawed, neutral, asset]] of Object.entries(table) as [StatKey, [number, number, number]][]) {
    expect(level40Stats(u)[key], `${key} neutral`).toBe(neutral);
    expect(level40Stats(u, { asset: OTHER[key], flaw: key })[key], `${key} con desventaja`).toBe(flawed);
    expect(level40Stats(u, { asset: key, flaw: OTHER[key] })[key], `${key} con ventaja`).toBe(asset);
  }
}

describe('valor de crecimiento (nivel 1 → 40)', () => {
  it('ejemplo de la wiki: tasa 60 % a 5★ → 26 (Micaiah: Summer\'s Dawn)', () => {
    expect(growthValue(60, 5)).toBe(26);
  });

  it('ejemplo de la wiki: Jagen a 4★ (tasas 40/45/55/35 → 16/18/22/14)', () => {
    expect(growthValue(40, 4)).toBe(16);
    expect(growthValue(45, 4)).toBe(18);
    expect(growthValue(55, 4)).toBe(22);
    expect(growthValue(35, 4)).toBe(14);
  });

  it('ejemplo de la wiki: pasar de 70 % a 75 % suma 3, no 2, a 4★ y 5★ (Fae)', () => {
    expect(growthValue(75, 5) - growthValue(70, 5)).toBe(3);
    expect(growthValue(75, 4) - growthValue(70, 4)).toBe(3);
  });
});

describe('stats a nivel 40 (tablas de las páginas de cada héroe en la wiki)', () => {
  it('Alfonse: Prince of Askr', () => {
    expectLevel40Table(alfonse, {
      hp: [40, 43, 46],
      atk: [32, 35, 38],
      spd: [22, 25, 29], // ventaja de +4 ("superboon")
      def: [29, 32, 35],
      res: [19, 22, 25],
    });
  });

  it('Nowi: Eternal Youth', () => {
    expectLevel40Table(nowi, {
      hp: [42, 45, 48],
      atk: [31, 34, 37],
      spd: [23, 27, 30], // desventaja de −4 ("superbane")
      def: [27, 30, 33],
      res: [23, 27, 30],
    });
  });
});

describe('merges (ejemplo de Olwen: Blue Mage Knight en la wiki)', () => {
  const neutral = { asset: null, flaw: null };

  it.each([
    [1, { hp: 2, atk: 1, spd: 2, def: 0, res: 0 }], // HP y Spd, + bonus neutral a HP, Spd y Atk
    [2, { hp: 2, atk: 2, spd: 2, def: 0, res: 1 }], // + Atk y Res
    [3, { hp: 3, atk: 2, spd: 2, def: 1, res: 1 }], // + Def y HP
    [5, { hp: 3, atk: 3, spd: 3, def: 2, res: 2 }],
    [10, { hp: 5, atk: 5, spd: 5, def: 4, res: 4 }],
  ])('neutral +%i', (merges, expected) => {
    expect(mergeBonus(olwen, neutral, merges)).toEqual(expected);
  });

  it.each([
    [1, { hp: 1, atk: 1, spd: 0, def: 0, res: 3 }], // HP y Atk (empate con Spd: Atk primero), Res +3 anula la desventaja
    [2, { hp: 1, atk: 1, spd: 1, def: 1, res: 3 }], // + Spd y Def (empate con Res: Def primero)
    [3, { hp: 2, atk: 1, spd: 1, def: 1, res: 4 }], // + Res y HP
    [4, { hp: 2, atk: 2, spd: 2, def: 1, res: 4 }], // + Atk y Spd
    [5, { hp: 2, atk: 2, spd: 2, def: 2, res: 5 }], // + Def y Res
  ])('+Atk/−Res +%i', (merges, expected) => {
    expect(mergeBonus(olwen, { asset: 'atk', flaw: 'res' }, merges)).toEqual(expected);
  });

  it('el primer merge anula una desventaja de −4 con +4 (Nowi +HP/−Res)', () => {
    expect(mergeBonus(nowi, { asset: 'hp', flaw: 'res' }, 1)).toEqual({ hp: 1, atk: 1, spd: 0, def: 0, res: 4 });
  });

  it('sin merges no hay bonus', () => {
    expect(mergeBonus(olwen, neutral, 0)).toEqual({ hp: 0, atk: 0, spd: 0, def: 0, res: 0 });
  });
});

describe('flores de dragón', () => {
  it('primero HP y luego de mayor a menor stat de nivel 1 (Olwen neutral: Spd, Atk, Res, Def)', () => {
    const neutral = { asset: null, flaw: null };
    expect(dragonflowerBonus(olwen, neutral, 1)).toEqual({ hp: 1, atk: 0, spd: 0, def: 0, res: 0 });
    expect(dragonflowerBonus(olwen, neutral, 2)).toEqual({ hp: 1, atk: 0, spd: 1, def: 0, res: 0 });
    expect(dragonflowerBonus(olwen, neutral, 4)).toEqual({ hp: 1, atk: 1, spd: 1, def: 0, res: 1 });
    expect(dragonflowerBonus(olwen, neutral, 7)).toEqual({ hp: 2, atk: 1, spd: 2, def: 1, res: 1 });
  });

  it('empates: Atk > Spd > Def > Res (Olwen +Atk/−Res)', () => {
    expect(dragonflowerBonus(olwen, { asset: 'atk', flaw: 'res' }, 4)).toEqual({ hp: 1, atk: 1, spd: 1, def: 1, res: 0 });
  });
});

describe('Summoner Support', () => {
  it('rango S: HP +5 y +2 al resto', () => {
    expect(summonerSupportBonus('S')).toEqual({ hp: 5, atk: 2, spd: 2, def: 2, res: 2 });
  });
  it('sin apoyo: nada', () => {
    expect(summonerSupportBonus('none')).toEqual({ hp: 0, atk: 0, spd: 0, def: 0, res: 0 });
  });
});

const baseBuild: UnitBuild = {
  unitId: 'alfonse-prince-of-askr',
  asset: null,
  flaw: null,
  merges: 0,
  dragonflowers: 0,
  resplendent: false,
  summonerSupport: 'none',
  skills: {},
};

describe('build completa', () => {
  it('sin nada extra es igual al nivel 40', () => {
    expect(heroStats(alfonse, baseBuild)).toEqual(level40Stats(alfonse));
  });

  it('suma merges, flores, Resplendent y Summoner Support', () => {
    // Composición calculada a mano a partir de las reglas (no es un dato de la wiki):
    // nivel 40 43/35/25/32/22; +10 neutral: HP/Atk/Def +5, Spd/Res +4;
    // 20 flores: +4; Resplendent: +2; Summoner Support S: HP +5, resto +2.
    // Alfonse no tiene Resplendent: la copia lo permite solo para probar la suma.
    const withResplendent: UnitData = { ...alfonse, hasResplendent: true };
    const build: UnitBuild = { ...baseBuild, merges: 10, dragonflowers: 20, resplendent: true, summonerSupport: 'S' };
    expect(heroStats(withResplendent, build)).toEqual({ hp: 59, atk: 48, spd: 37, def: 45, res: 34 });
  });

  it('los merges del Chosen Hero suman como las flores, aparte de los del anillo', () => {
    // Orden de Alfonse: HP, Atk (el más alto a nivel 1), Def, Spd, Res.
    const gain = (build: Partial<UnitBuild>) => {
      const [now, before] = [heroStats(alfonse, { ...baseBuild, ...build }), heroStats(alfonse, baseBuild)];
      return [now.hp - before.hp, now.atk - before.atk, now.spd - before.spd, now.def - before.def, now.res - before.res];
    };
    expect(gain({ chosenMerges: 10 })).toEqual([2, 2, 2, 2, 2]);
    expect(gain({ chosenMerges: 2 })).toEqual([1, 1, 0, 0, 0]);
    expect(gain({ chosenMerges: 2 })).toEqual(gain({ engageMerges: 2 }));
    expect(gain({ chosenMerges: 2, engageMerges: 2 })).toEqual([2, 2, 0, 0, 0]);
  });

  it('los stats visibles suman los statModifiers (que en las armas ya incluyen el poder)', () => {
    const weapon: WeaponSkillData = {
      id: 'example-sword',
      name: 'Example Sword',
      wikiPage: 'Example Sword',
      slot: 'weapon',
      exclusive: false,
      canUseWeapon: ['red-sword'],
      might: 8,
      range: 1,
      statModifiers: { atk: 8, spd: -5 },
      effects: [],
    };
    expect(visibleStats(alfonse, baseBuild, [weapon])).toEqual({ hp: 43, atk: 43, spd: 20, def: 32, res: 22 });
  });
});

describe('validación de la build', () => {
  it('una build correcta no tiene problemas', () => {
    expect(buildProblems(alfonse, { ...baseBuild, asset: 'atk', flaw: 'res', merges: 10, dragonflowers: 20 })).toEqual([]);
  });

  it.each([
    ['ventaja sin desventaja', { asset: 'atk' as const }],
    ['ventaja y desventaja en el mismo stat', { asset: 'atk' as const, flaw: 'atk' as const }],
    ['11 merges', { merges: 11 }],
    ['merges con decimales', { merges: 1.5 }],
    ['más flores que el máximo', { dragonflowers: 46 }],
    ['Resplendent en una unidad que no lo tiene', { resplendent: true }],
    ['11 merges del Chosen Hero', { chosenMerges: 11 }],
    ['build de otra unidad', { unitId: 'nowi-eternal-youth' }],
  ])('detecta: %s', (_desc, patch) => {
    expect(buildProblems(alfonse, { ...baseBuild, ...patch })).not.toEqual([]);
  });

  it('heroStats rechaza una build no válida', () => {
    expect(() => heroStats(alfonse, { ...baseBuild, merges: 11 })).toThrow('Build no válida');
  });
});
