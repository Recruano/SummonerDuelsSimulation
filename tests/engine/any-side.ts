/** Una unidad cualquiera del juego lista para combatir, siempre la misma para el mismo número. */
import type { SkillData } from '../../src/engine';
import type { BattleUnit } from '../../src/engine/battle';
import type { GameData } from '../../src/data';
import { plainBuild } from '../../src/ui/map/model';

const SLOTS = ['weapon', 'a', 'b', 'c', 'special', 'x'] as const;

/**
 * Lleva, en cada ranura, la primera skill que puede llevar a partir de un puesto que depende del
 * número, y dos estados. Entre todas las unidades salen miles de skills distintas.
 */
export function anySides(data: GameData): (i: number) => BattleUnit {
  const skills = [...data.skillsById.values()];
  const pools = SLOTS.map((slot) => skills.filter((s) => s.slot === slot));
  const statuses = [...data.statusesById.values()];
  return (i) => {
    const unit = data.units[i % data.units.length]!;
    const fits = (s: SkillData) =>
      (!('canUseWeapon' in s) || !s.canUseWeapon || (s.canUseWeapon as readonly string[]).includes(unit.weaponType)) &&
      (!('canUseMove' in s) || !s.canUseMove || (s.canUseMove as readonly string[]).includes(unit.moveType));
    const pick = (pool: readonly SkillData[], start: number): SkillData[] => {
      for (let n = 0; n < pool.length; n++) {
        const s = pool[(start + n) % pool.length]!;
        if (fits(s)) return [s];
      }
      return [];
    };
    return {
      unit,
      build: { ...plainBuild(unit.id), skills: {} },
      skills: pools.flatMap((pool, j) => pick(pool, i * 7 + j * 101)),
      ...(i % 3 === 0 ? { specialCount: 0 } : {}),
      bonuses: i % 2 ? { atk: 6, spd: 6 } : {},
      penalties: i % 5 ? {} : { def: 7, res: 7 },
      statuses: [...new Set([statuses[(i * 3) % statuses.length]!, statuses[(i * 11 + 5) % statuses.length]!])],
      ...(i % 4 ? {} : { greatTalent: { atk: 10, def: 4 } }),
    };
  };
}
