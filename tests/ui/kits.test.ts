import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { loadCatalog } from '../../src/data/catalog';
import { loadAllSkills } from '../../src/data/effects';
import { KIT_SLOTS, loadKits } from '../../src/data/kits';
import { foreignSkills } from '../../src/ui/calculator/exclusive';
import { canEquip, hasKit, resolveSide, sideFromBuild, withKit, type CalcContext } from '../../src/ui/calculator/model';
import { plainBuild } from '../../src/ui/map/model';

const { skills, descriptions } = await loadCatalog();
const catalog = new Map(skills.map((s) => [s.id, s]));
const game = await loadAllSkills(loadGameData(), catalog, descriptions);
const ctx: CalcContext = { game, catalog, descriptions };
const kits = await loadKits();
const bare = (id: string) => sideFromBuild(plainBuild(id));

describe('skills de serie', () => {
  it('las hay de todas las unidades, y solo de ellas', () => {
    expect(Object.keys(kits).sort()).toEqual(game.units.map((u) => u.id).sort());
  });

  it('cada unidad puede llevar las suyas: van en su ranura y no son exclusivas de otra', () => {
    const wrong = game.units.flatMap((unit) => {
      const kit = kits[unit.id]!;
      const unknown = Object.keys(kit).filter((slot) => !(KIT_SLOTS as readonly string[]).includes(slot));
      const misplaced = KIT_SLOTS.filter((slot) => kit[slot] && !canEquip(slot, kit[slot], unit, ctx));
      const foreign = foreignSkills(withKit(bare(unit.id), kit), ctx).map((f) => f.slot);
      return [...unknown, ...misplaced, ...foreign].map((slot) => `${unit.id}: ${slot}`);
    });
    expect(wrong).toEqual([]);
  });

  it('con ellas se pueden calcular los stats de todas', () => {
    const broken = game.units.filter((u) => {
      try {
        return Object.values(resolveSide(withKit(bare(u.id), kits[u.id]!), ctx).visible).some((v) => !Number.isInteger(v));
      } catch {
        return true;
      }
    });
    expect(broken.map((u) => u.id)).toEqual([]);
  });

  it('son las últimas que aprende, también el arma', () => {
    // Camilla llega con Brave Axe+ y su arma propia se añadió después; no trae B ni asistencia.
    expect(kits['camilla-bewitching-beauty']).toEqual({ weapon: 'camillas-axe', special: 'draconic-aura', a: 'darting-blow-3', c: 'savage-blow-3' });
  });

  it('cambian esas ranuras y dejan el sello, el anillo y la build como estaban', () => {
    const before = {
      ...bare('camilla-bewitching-beauty'),
      merges: 7,
      refine: 'atk',
      skills: { ...bare('camilla-bewitching-beauty').skills, weapon: 'silver-axe-plus', b: 'desperation-3', seal: 'attack-plus-3', emblem: 'emblem-corrin' },
    };
    const kit = kits[before.unitId]!;
    expect(hasKit(before, kit)).toBe(false);
    const after = withKit(before, kit);
    expect(hasKit(after, kit)).toBe(true);
    expect(after).toEqual({
      ...before,
      refine: null,
      skills: { ...before.skills, weapon: 'camillas-axe', assist: null, special: 'draconic-aura', a: 'darting-blow-3', b: null, c: 'savage-blow-3', x: null },
    });
    expect(hasKit({ ...after, refine: 'skill1' }, kit)).toBe(false);
  });
});
