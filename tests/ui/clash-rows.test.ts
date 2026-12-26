import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { loadCatalog } from '../../src/data/catalog';
import { loadAllSkills } from '../../src/data/effects';
import { loadKits } from '../../src/data/kits';
import { clashRows, hitsText } from '../../src/ui/calculator/clashRows';
import { computeBattle, defaultSide, newCalc, type CalcContext } from '../../src/ui/calculator/model';
import { SIDES, nameParts } from '../../src/ui/calculator/explain';

const { skills, descriptions } = await loadCatalog();
const catalog = new Map(skills.map((s) => [s.id, s]));
const ctx: CalcContext = { game: await loadAllSkills(loadGameData(), catalog, descriptions), catalog, descriptions };
const kits = await loadKits();
const lookups = { skillName: (id: string) => ctx.game.skillsById.get(id)?.name ?? id, statusName: (id: string) => ctx.game.statusesById.get(id)?.name ?? id };

/** Un combate entre dos héroes con sus skills de serie. */
function fight(attacker: string, defender: string) {
  const out = computeBattle(newCalc(defaultSide(attacker, kits[attacker]!), defaultSide(defender, kits[defender]!)), ctx);
  if (!out.ok) throw new Error(out.error);
  return { out, rows: new Map(clashRows(out, lookups).map((r) => [r.key, r.cells])) };
}

describe('resumen del combate, como el pronóstico del juego', () => {
  it('junta los golpes seguidos iguales', () => {
    expect([hitsText([25]), hitsText([25, 25]), hitsText([36, 36, 41]), hitsText([36, 41, 36])]).toEqual(['25', '25 ×2', '36 ×2 + 41', '36 + 41 + 36']);
  });

  it('si alguien pierde HP sin que le ataquen, dice cuándo y por qué', () => {
    // Aelfric no contraataca: los 10 HP los quita su tomo.
    const { rows } = fight('abel-the-panther', 'aelfric-custodian-monk');
    expect(rows.get('hp')).toEqual({ attacker: { from: '44', value: '34' }, defender: { from: '43', value: '18' } });
    expect(rows.get('damage')).toEqual({ attacker: { value: '25' }, defender: { value: 'No ataca', tone: 'none' } });
    const { attacker, defender } = rows.get('begins')!;
    expect(defender).toBeNull();
    expect(attacker).toMatchObject({ value: '−10 HP', tone: 'down' });
    expect(nameParts(attacker!.why!)).toEqual([{ text: 'Cardinal\'s Tome', name: true }, { text: ' (Aelfric)', name: false }]);
  });

  it('los HP cuadran: lo de antes, los golpes y lo de después dan los HP finales', () => {
    const ids = Object.keys(kits).filter((id) => kits[id]?.weapon && ctx.game.unitsById.has(id));
    const change = (value: string | undefined) => (value ? Number(value.replace('−', '-').replace(/[+ HP]/g, '')) : 0);
    let checked = 0;
    for (let i = 0; i + 7 < ids.length; i += 5) {
      const { out, rows } = fight(ids[i]!, ids[i + 7]!);
      for (const side of SIDES) {
        const r = out.result[side];
        const foe = side === 'attacker' ? 'defender' : 'attacker';
        // Quien cae, sobrevive con 1 HP o recibe área no llega a perder todo el daño.
        if (r.hpAfterCombat <= 1 || (side === 'defender' && out.result.aoeDamage !== null)) continue;
        const taken = out.result.combat.strikes.filter((s) => s.side === foe).reduce((n, s) => n + s.damage, 0);
        const parts = (['begins', 'heal', 'after'] as const).reduce((n, key) => n + change(rows.get(key)?.[side]?.value), 0);
        expect(r.hpStart - taken + parts, `${ids[i]} contra ${ids[i + 7]}, ${side}`).toBe(r.hpFinal);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });
});
