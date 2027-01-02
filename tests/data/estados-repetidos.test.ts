/**
 * En la wiki, el texto de una skill lleva detrás la explicación de los estados que nombra. Si esa explicación se
 * escribe como efecto de la skill, cuenta dos veces: aquí se busca eso en todas (scripts/skills/GUIA.md, criterio 18).
 */
import { expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { loadCatalog } from '../../src/data/catalog';
import { loadAllSkills } from '../../src/data/effects';
import type { SkillEffectBlock } from '../../src/engine';

/** Su texto dice lo mismo que el del estado que dan: el efecto es suyo. */
const OWN = [
  'collapsed-star', 'deep-star', 'fallen-star', 'fallen-star-ii', 'pure-starfall', 'to-conquer-fate', 'diplomacy-staff#any',
  'faithful-loyalty', 'faithful-loyalty-ii', 'goddess-of-fate', 'gautier-stone', 'relax', 'unwind', 'dream-deliverer', 'wedding-bell-axe#skill1',
];

const sorted = (o: unknown): string =>
  JSON.stringify(o, (_, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
const effectsOf = (blocks: readonly SkillEffectBlock[], when: string) => blocks.filter((b) => b.when === when).flatMap((b) => b.then.map(sorted));

it('ninguna skill repite como suyo un efecto del estado que da', async () => {
  const data = loadGameData();
  const catalog = await loadCatalog();
  const { skills } = await loadAllSkills(data, new Map(catalog.skills.map((s) => [s.id, s])), catalog.descriptions);
  const repeated = new Set<string>();
  for (const s of skills) {
    const parts: [string, readonly SkillEffectBlock[]][] = [[s.id, s.effects], ...('refineEffects' in s && s.refineEffects ? Object.entries(s.refineEffects).map(([k, b]): [string, readonly SkillEffectBlock[]] => [`${s.id}#${k}`, b ?? []]) : [])];
    for (const [id, blocks] of parts) {
      const given = new Set([...JSON.stringify(blocks).matchAll(/"status":"([a-z0-9-]+)"/g)].map((m) => m[1]));
      for (const status of data.statuses.filter((x) => given.has(x.id))) {
        for (const when of ['during-combat', 'after-combat']) {
          const own = new Set(effectsOf(blocks, when));
          if (effectsOf(status.effects ?? [], when).some((e) => own.has(e))) repeated.add(id);
        }
      }
    }
  }
  expect([...repeated].sort()).toEqual([...OWN].sort());
});
