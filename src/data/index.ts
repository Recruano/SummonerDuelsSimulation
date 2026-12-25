/**
 * Carga y valida los JSON de data/. Si algún archivo no es válido, lanza un
 * error con la lista completa de problemas (así nunca se usa un dato roto).
 */
import type { SkillData, SkillSlot, StatusData, UnitData } from '../engine/types';
import type { ButtonData } from '../engine/map/format';
import { allEffectBlocks, referencedStatusIds, validateButtons, validateSkills, validateStatuses, validateUnits } from './validate';

import unitsJson from '../../data/units.json';
import weaponsJson from '../../data/skills/weapons.json';
import assistsJson from '../../data/skills/assists.json';
import specialsJson from '../../data/skills/specials.json';
import aJson from '../../data/skills/a.json';
import bJson from '../../data/skills/b.json';
import cJson from '../../data/skills/c.json';
import sealsJson from '../../data/skills/seals.json';
import xJson from '../../data/skills/x.json';
import captainJson from '../../data/skills/captain.json';
import emblemsJson from '../../data/skills/emblems.json';
import statusesJson from '../../data/statuses.json';
import buttonsJson from '../../data/buttons.json';

/** Cada archivo de skills solo puede contener skills de su ranura. */
// Las skills A/B/C que también existen como Sacred Seal van en a/b/c.json con
// `sacredSeal: true`; seals.json es solo para los sellos que no son skills A/B/C.
const SKILL_FILES: readonly { file: string; slots: readonly SkillSlot[]; json: unknown }[] = [
  { file: 'skills/weapons.json', slots: ['weapon'], json: weaponsJson },
  { file: 'skills/assists.json', slots: ['assist'], json: assistsJson },
  { file: 'skills/specials.json', slots: ['special'], json: specialsJson },
  { file: 'skills/a.json', slots: ['a'], json: aJson },
  { file: 'skills/b.json', slots: ['b'], json: bJson },
  { file: 'skills/c.json', slots: ['c'], json: cJson },
  { file: 'skills/seals.json', slots: ['seal'], json: sealsJson },
  { file: 'skills/x.json', slots: ['x'], json: xJson },
  { file: 'skills/captain.json', slots: ['captain'], json: captainJson },
  // Anillos de Engage: no son skills del catálogo, sino efectos que se añaden al Special.
  { file: 'skills/emblems.json', slots: ['emblem'], json: emblemsJson },
];

export interface GameData {
  readonly units: readonly UnitData[];
  readonly skills: readonly SkillData[];
  readonly unitsById: ReadonlyMap<string, UnitData>;
  readonly skillsById: ReadonlyMap<string, SkillData>;
  /** Estados (data/statuses.json). */
  readonly statuses: readonly StatusData[];
  readonly statusesById: ReadonlyMap<string, StatusData>;
  /** Botones Duo y Harmonized (data/buttons.json), por unidad. */
  readonly buttonsByUnit: ReadonlyMap<string, ButtonData>;
}

export class DataValidationError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(`Datos no válidos en data/:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'DataValidationError';
  }
}

export function loadGameData(): GameData {
  const problems: string[] = [];

  const unitsResult = validateUnits(unitsJson);
  problems.push(...unitsResult.errors.map((e) => `units.json ${e}`));

  const skills: SkillData[] = [];
  const skillFileById = new Map<string, string>();
  for (const { file, slots, json } of SKILL_FILES) {
    const result = validateSkills(json, slots);
    problems.push(...result.errors.map((e) => `${file} ${e}`));
    for (const skill of result.value) {
      const other = skillFileById.get(skill.id);
      if (other) problems.push(`${file}: id de skill repetido "${skill.id}" (ya está en ${other})`);
      skillFileById.set(skill.id, file);
      skills.push(skill);
    }
  }

  const statusesResult = validateStatuses(statusesJson);
  problems.push(...statusesResult.errors.map((e) => `statuses.json ${e}`));
  const statusIds = new Set(statusesResult.value.map((s) => s.id));
  for (const source of [...skills, ...statusesResult.value]) {
    for (const id of referencedStatusIds(allEffectBlocks(source))) {
      if (!statusIds.has(id)) problems.push(`${source.id}: nombra un estado que no existe "${id}"`);
    }
  }

  const unitIds = new Set(unitsResult.value.map((u) => u.id));
  for (const s of skills) {
    if ('emblemUnit' in s && s.emblemUnit && !unitIds.has(s.emblemUnit)) problems.push(`${s.id}: no existe la unidad "${s.emblemUnit}"`);
  }

  const buttonsResult = validateButtons(buttonsJson);
  problems.push(...buttonsResult.errors.map((e) => `buttons.json ${e}`));
  for (const button of buttonsResult.value) {
    if (!unitsResult.value.some((u) => u.id === button.unitId && u.duo)) problems.push(`buttons.json: ${button.unitId} no es una unidad Duo ni Harmonized`);
    for (const id of referencedStatusIds(button.effects)) if (!statusIds.has(id)) problems.push(`buttons.json: ${button.unitId} nombra un estado que no existe "${id}"`);
  }

  if (problems.length > 0) throw new DataValidationError(problems);

  const units = unitsResult.value;
  return {
    units,
    skills,
    unitsById: new Map(units.map((u) => [u.id, u])),
    skillsById: new Map(skills.map((s) => [s.id, s])),
    statuses: statusesResult.value,
    statusesById: new Map(statusesResult.value.map((s) => [s.id, s])),
    buttonsByUnit: new Map(buttonsResult.value.map((b) => [b.unitId, b])),
  };
}
