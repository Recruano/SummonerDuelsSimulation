import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { loadCatalog } from '../../src/data/catalog';
import { loadAllSkills } from '../../src/data/effects';
import { loadMaps } from '../../src/data/maps';
import { exclusiveTag, foreignSkills, foreignText, ownersOf } from '../../src/ui/calculator/exclusive';
import { canEquip, sideFromBuild, skillOptions, type CalcContext } from '../../src/ui/calculator/model';
import { plainBuild } from '../../src/ui/map/model';
import { exampleTeams } from './examples';

const { skills, descriptions } = await loadCatalog();
const catalog = new Map(skills.map((s) => [s.id, s]));
const game = await loadAllSkills(loadGameData(), catalog, descriptions);
const ctx: CalcContext = { game, catalog, descriptions };
const unit = (id: string) => game.unitsById.get(id)!;
const wearing = (unitId: string, equipped: Record<string, string>) => ({ ...plainBuild(unitId), skills: equipped });

describe('aviso de skills exclusivas', () => {
  it('los tres equipos de ejemplo, que se pueden montar en el juego, no dan ninguno', () => {
    const builds = exampleTeams({ maps: loadMaps(), unitsById: game.unitsById }).flatMap((t) => t.units);
    expect(builds).toHaveLength(15);
    // Llevan exclusivas suyas: si no, la prueba no diría nada.
    expect(builds.filter((b) => ownersOf(b.skills.weapon!.split('#')[0]!, ctx)).length).toBeGreaterThan(5);
    expect(builds.flatMap((b) => foreignSkills(b, ctx).map((f) => `${b.unitId}: ${f.name}`))).toEqual([]);
  });

  it('avisa a quien no es su dueño, también con el arma refinada y en la calculadora', () => {
    const build = wearing('marth-altean-prince', { weapon: 'ragnell#skill1', a: 'death-blow-3', special: 'galeforce' });
    const found = foreignSkills(build, ctx);
    expect(found.map((f) => [f.slot, f.name])).toEqual([['weapon', 'Ragnell']]);
    expect(foreignSkills(sideFromBuild(build), ctx)).toEqual(found);
    expect(foreignText(unit(build.unitId), found[0]!)).toBe(
      'En el juego, Marth (Altean Prince) no puede llevar Ragnell: es exclusiva de Ike (Vanguard Legend) e Ike (Young Mercenary).',
    );
    for (const id of ['ike-vanguard-legend', 'ike-young-mercenary']) expect(foreignSkills({ ...build, unitId: id }, ctx)).toEqual([]);
    // Otra versión del mismo héroe tampoco puede.
    expect(foreignSkills({ ...build, unitId: 'ike-brave-mercenary' }, ctx)).toHaveLength(1);
  });

  it('solo avisa: se puede seguir poniendo', () => {
    const marth = unit('marth-altean-prince');
    expect(canEquip('weapon', 'ragnell', marth, ctx)).toBe(true);
    expect(skillOptions('weapon', marth, ctx).some((o) => o.id === 'ragnell')).toBe(true);
  });

  it('con muchos dueños nombra a dos, y sin ninguno lo dice', () => {
    const abel = unit('abel-the-panther');
    const [dance] = foreignSkills(wearing(abel.id, { assist: 'dance' }), ctx);
    expect(foreignText(abel, dance!)).toMatch(/^En el juego, Abel \(The Panther\) no puede llevar Dance: es exclusiva de .+ \(.+\), .+ \(.+\) y otros \d\d héroes\.$/);
    const alfonse = unit('alfonse-prince-of-askr');
    const [enemy] = foreignSkills(wearing(alfonse.id, { weapon: 'sword-breidablik' }), ctx);
    expect(foreignText(alfonse, enemy!)).toBe('En el juego, Alfonse (Prince of Askr) no puede llevar Sword Breidablik: no es de ningún héroe de esta página.');
  });

  it('en la lista dice de quién es', () => {
    const tag = (id: string, unitId: string) => exclusiveTag(id, unit(unitId), ctx);
    expect(tag('ragnell', 'ike-vanguard-legend')).toBe('exclusiva suya');
    expect(tag('ragnell', 'marth-altean-prince')).toBe('exclusiva de Ike');
    expect(tag('dance', 'abel-the-panther')).toBe('exclusiva de otros');
    expect(tag('sword-breidablik', 'marth-altean-prince')).toBe('de ningún héroe');
    expect(tag('silver-sword-plus', 'marth-altean-prince')).toBe('');
  });
});
