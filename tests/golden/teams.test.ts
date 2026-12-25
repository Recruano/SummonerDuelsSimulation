import { beforeAll, describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { loadCatalog } from '../../src/data/catalog';
import { loadAllSkills } from '../../src/data/effects';
import { loadTeams, teamProblems, type TeamData, type TeamLookup } from './teams';
import { duelBuilds } from '../../src/engine';
import { resolveSide, sideFromBuild, type CalcContext } from '../../src/ui/calculator/model';

let ctx: CalcContext;
let lookup: TeamLookup;
let teams: readonly TeamData[];

beforeAll(async () => {
  const { skills, descriptions } = await loadCatalog();
  const catalog = new Map(skills.map((s) => [s.id, s]));
  ctx = { game: await loadAllSkills(loadGameData(), catalog, descriptions), catalog, descriptions };
  lookup = { unit: (id) => ctx.game.unitsById.get(id), hasSkill: (id) => ctx.game.skillsById.has(id) };
  teams = loadTeams(lookup);
});

describe('equipos de ejemplo (teams/)', () => {
  it('están los tres equipos, con el capitán el primero', () => {
    expect(teams.map((t) => [t.id, t.units[0]!.unitId])).toEqual([
      ['gullveig', 'gullveig-seer-reborn'],
      ['leonie', 'leonie-relentless-rays'],
      ['sigurd', 'sigurd-legacy-of-justice'],
    ]);
  });

  it('su HP en la temporada de Fuego y Viento (un legendario de esos elementos da HP +3 a los demás)', () => {
    const season = (t: TeamData) => duelBuilds(t.units.map((build) => ({ unit: ctx.game.unitsById.get(build.unitId)!, build })), { season: ['fire', 'wind'] });
    const hp = Object.fromEntries(teams.map((t) => [t.id, season(t).map((b) => resolveSide(sideFromBuild(b), ctx).visible.hp)]));
    expect(hp).toEqual({ gullveig: [44, 40, 40, 54, 40], leonie: [61, 47, 40, 55, 41], sigurd: [45, 38, 43, 55, 53] });
  });

  it('todas sus skills se resuelven sin avisos de datos que falten', () => {
    for (const t of teams) for (const [i, b] of t.units.entries()) expect(resolveSide(sideFromBuild(b, i === 0), ctx).warnings, b.unitId).toEqual([]);
  });

  it('rechaza equipos mal escritos', () => {
    const [team] = teams;
    const [first, ...rest] = team!.units;
    const check = (change: object) => teamProblems({ ...team, ...change }, 'gullveig', lookup).join('\n');
    expect(check({})).toBe('');
    expect(check({ units: rest })).toContain('deben ser 5');
    expect(check({ units: [{ ...first, unitId: 'nadie' }, ...rest] })).toContain('unidad desconocida "nadie"');
    expect(check({ units: [{ ...first, merges: 11 }, ...rest] })).toContain('merges');
    expect(check({ units: [{ ...first, skills: { weapon: 'nada#atk' } }, ...rest] })).toContain('skill desconocida "nada#atk"');
    expect(check({ id: 'otro' })).toContain('id: debe ser "gullveig"');
    expect(check({ supports: [{ heroes: [0, 1], rank: 'S+', bouquet: ['atk', 'spd'] }, { heroes: [2, 4], rank: 'C' }] })).toBe('');
    expect(check({ supports: [{ heroes: [0, 5], rank: 'D', bouquet: ['atk'] }] })).toMatch(/heroes: deben ser dos puestos[^]*rank: debe ser[^]*bouquet: deben ser dos stats/);
    expect(check({ supports: [{ heroes: [0, 1], rank: 'S' }, { heroes: [1, 2], rank: 'S' }] })).toContain('una sola pareja');
    expect(check({ units: [{ ...first, pairUp: { atk: 5 } }, ...rest] })).toContain('Pair Up');
  });
});
