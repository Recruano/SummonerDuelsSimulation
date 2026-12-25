/** Los datos del juego como los pide una partida (createMatch): los usan web.test.ts y varias pruebas del motor. */
import { loadGameData } from '../../src/data';
import { loadCatalog } from '../../src/data/catalog';
import { refineImplementedWeapon } from '../../src/data/catalogSkills';
import { loadAllSkills } from '../../src/data/effects';
import type { MatchLookup } from '../../src/engine';
import { asSacredSeal } from '../../src/engine/battle';
import { SKILL_SLOTS, type SkillData } from '../../src/engine/types';

const { skills: catalog, descriptions } = await loadCatalog();
const catalogById = new Map(catalog.map((s) => [s.id, s]));
const data = await loadAllSkills(loadGameData(), catalogById, descriptions);

const skill = (id: string): SkillData | undefined => {
  const direct = data.skillsById.get(id);
  if (direct) return direct;
  const [base, path] = id.split('#');
  const weapon = base ? data.skillsById.get(base) : undefined;
  const c = base ? catalogById.get(base) : undefined;
  if (weapon?.slot !== 'weapon' || !c || !path) return undefined;
  return refineImplementedWeapon(weapon, c, path, descriptions) ?? undefined;
};

const lookup: MatchLookup = {
  hero: (build) => ({
    unit: data.unitsById.get(build.unitId)!,
    build,
    skills: SKILL_SLOTS.flatMap((slot) => {
      const id = build.skills[slot];
      const s = id === undefined ? undefined : skill(id);
      if (!s) return [];
      return [slot === 'seal' && s.slot !== 'seal' ? asSacredSeal(s) : s];
    }),
  }),
  status: (id) => data.statusesById.get(id),
  button: (unitId) => data.buttonsByUnit.get(unitId),
};

export const ctx = { lookup };
