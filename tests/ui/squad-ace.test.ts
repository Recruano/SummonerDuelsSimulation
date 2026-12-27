import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { loadCatalog } from '../../src/data/catalog';
import { loadAllSkills } from '../../src/data/effects';
import { canEquip, resolveSide, sideFromBuild, skillOptions, type CalcContext } from '../../src/ui/calculator/model';
import { squadAceLevels, topSquadAces, withSquadAceNames } from '../../src/ui/calculator/squadAce';
import { statGroups } from '../../src/ui/calculator/statGroups';
import { plainBuild } from '../../src/ui/map/model';

const { skills, descriptions } = await loadCatalog();
const catalog = new Map(skills.map((s) => [s.id, s]));
const plain: CalcContext = { game: await loadAllSkills(loadGameData(), catalog, descriptions), catalog, descriptions };
const ctx = withSquadAceNames(plain);
const unit = ctx.game.unitsById.get('marth-altean-prince')!;
const nameOf = (id: string) => ctx.game.skillsById.get(id)?.name;
const aces = skills.filter((s) => s.wikiPage.startsWith('Squad Ace '));
const options = topSquadAces(skillOptions('seal', unit, ctx), ctx);
const shown = options.filter((o) => o.id.startsWith('squad-ace-'));

describe('stats en pocas letras', () => {
  it('los HP aparte y, juntos, los que cambian lo mismo', () => {
    expect(statGroups({ hp: 6, spd: 4, def: 4 }, '+')).toEqual(['HP+6', 'Spd/Def+4']);
    expect(statGroups({ atk: 7, spd: 5, res: 7 }, '−')).toEqual(['Atk/Res−7', 'Spd−5']);
    expect(statGroups({}, '+')).toEqual([]);
  });
});

describe('sellos Squad Ace', () => {
  it('conservan su nombre del juego, con sus stats al lado', () => {
    expect(nameOf('squad-ace-cz-3')).toBe('Squad Ace CZ 3 (HP+6 Spd/Def+4)');
    expect(nameOf('squad-ace-dc-3')).toBe('Squad Ace DC 3 (Atk/Spd/Def+4)');
    expect(nameOf('squad-ace-ae-2')).toBe('Squad Ace AE 2 (HP+4 Atk+2)');
    expect(nameOf('squad-ace-a-3')).toBe('Squad Ace A 3 (HP+5)');
  });

  it('solo cambia el nombre, y solo el de ellos', () => {
    for (const s of plain.game.skills) {
      const { name, ...rest } = ctx.game.skillsById.get(s.id)!;
      expect(rest).toEqual((({ name: _, ...own }) => own)(s));
      if (!s.wikiPage.startsWith('Squad Ace ')) expect(name).toBe(s.name);
    }
    expect(ctx.catalog.get('squad-ace-cz-3')!.name).toBe(nameOf('squad-ace-cz-3'));
  });

  it('la lista enseña todos, cada uno en su nivel más alto, y ningún otro sello se pierde', () => {
    const pages = [...new Set(aces.map((s) => s.wikiPage))];
    expect(shown).toHaveLength(pages.length);
    for (const page of pages) {
      const levels = aces.filter((s) => s.wikiPage === page).map((s) => s.id).sort();
      expect(shown.filter((o) => levels.includes(o.id)).map((o) => o.id), page).toEqual([levels.at(-1)]);
      expect(squadAceLevels(levels[0]!, ctx).map((l) => l.id), page).toEqual([...levels].reverse());
    }
    const others = (list: readonly { id: string }[]) => list.map((o) => o.id).filter((id) => !id.startsWith('squad-ace-')).sort();
    expect(others(options)).toEqual(others(skillOptions('seal', unit, plain)));
  });

  it('los demás sellos no tienen niveles que elegir', () => {
    expect(squadAceLevels('atk-spd-bond-3', ctx)).toEqual([]);
    expect(squadAceLevels(null, ctx)).toEqual([]);
  });

  it('se buscan también por sus otros niveles y por las iniciales de sus stats', () => {
    expect(shown.find((o) => o.id === 'squad-ace-cz-3')?.keywords).toBe('hsd 1 2 3');
    expect(shown.find((o) => o.id === 'squad-ace-ae-2')?.keywords).toBe('ha 1 2');
  });

  it('una build con cualquiera de sus niveles vale, con los mismos stats de siempre', () => {
    for (const s of aces) {
      expect(canEquip('seal', s.id, unit, ctx), s.id).toBe(true);
      const side = sideFromBuild({ ...plainBuild(unit.id), skills: { seal: s.id } });
      expect(resolveSide(side, ctx).visible).toEqual(resolveSide(side, plain).visible);
    }
  });
});
