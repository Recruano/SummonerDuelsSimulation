/**
 * Unidades y helpers para las pruebas del motor. Las unidades reales salen de
 * data/units.json (base de datos de la wiki, CC BY-NC-SA); las marcadas como
 * ficticias solo existen aquí.
 */
import { loadGameData } from '../../src/data';
import type { BattleUnit } from '../../src/engine/battle';
import type { SkillData, UnitBuild, UnitData, WeaponSkillData } from '../../src/engine/types';

const data = loadGameData();

/** Unidad de data/units.json por id (falla si no existe). */
export function unit(id: string): UnitData {
  const found = data.unitsById.get(id);
  if (!found) throw new Error(`No existe la unidad ${id} en data/`);
  return found;
}

export const ALFONSE = unit('alfonse-prince-of-askr');
export const OPHELIA = unit('ophelia-dramatic-heroine');
export const NOWI = unit('nowi-eternal-youth');

/** Ficticia: solo para probar skills de acorazados. */
export const TEST_KNIGHT: UnitData = {
  id: 'test-knight',
  name: 'Test Knight',
  title: 'Ficticio',
  wikiPage: '(ficticio)',
  weaponType: 'green-axe',
  moveType: 'armored',
  baseStats: { hp: 20, atk: 9, spd: 3, def: 11, res: 3 },
  growthRates: { hp: 60, atk: 55, spd: 30, def: 70, res: 30 },
  releaseDate: '2026-12-01',
  hasResplendent: false,
  origins: ['heroes'],
};

/** Ficticia: arquera incolora, para probar arcos. */
export const TEST_ARCHER: UnitData = {
  id: 'test-archer',
  name: 'Test Archer',
  title: 'Ficticio',
  wikiPage: '(ficticio)',
  weaponType: 'colorless-bow',
  moveType: 'infantry',
  baseStats: { hp: 17, atk: 7, spd: 8, def: 5, res: 5 },
  growthRates: { hp: 50, atk: 55, spd: 55, def: 40, res: 35 },
  releaseDate: '2026-12-01',
  hasResplendent: false,
  origins: ['heroes'],
};

/** Ficticia: voladora de lanza, para probar la efectividad contra voladores. */
export const TEST_FLIER: UnitData = {
  id: 'test-flier',
  name: 'Test Flier',
  title: 'Ficticio',
  wikiPage: '(ficticio)',
  weaponType: 'blue-lance',
  moveType: 'flying',
  baseStats: { hp: 17, atk: 6, spd: 8, def: 5, res: 8 },
  growthRates: { hp: 50, atk: 50, spd: 60, def: 40, res: 55 },
  releaseDate: '2026-12-01',
  hasResplendent: false,
  origins: ['heroes'],
};

/** Armas ficticias para las unidades que aún no tienen una en data/. */
export const TEST_BREATH: WeaponSkillData = {
  id: 'test-breath',
  name: 'Test Breath',
  wikiPage: '(ficticio)',
  slot: 'weapon',
  exclusive: false,
  canUseWeapon: ['blue-breath'],
  might: 14,
  range: 1,
  statModifiers: { atk: 14 },
  effects: [],
};

export const TEST_AXE: WeaponSkillData = {
  id: 'test-axe',
  name: 'Test Axe',
  wikiPage: '(ficticio)',
  slot: 'weapon',
  exclusive: false,
  canUseWeapon: ['green-axe'],
  might: 16,
  range: 1,
  statModifiers: { atk: 16 },
  effects: [],
};

/** Skill de data/ por id (falla si no existe). */
export function skill(id: string): SkillData {
  const found = data.skillsById.get(id);
  if (!found) throw new Error(`No existe la skill ${id} en data/`);
  return found;
}

/** Build neutral, +0, sin flores ni apoyo. */
export function neutralBuild(unit: UnitData): UnitBuild {
  return {
    unitId: unit.id,
    asset: null,
    flaw: null,
    merges: 0,
    dragonflowers: 0,
    resplendent: false,
    summonerSupport: 'none',
    skills: {},
  };
}

/** Unidad lista para runBattle, con skills de data/ (por id) o fichas de prueba. */
export function fighter(
  unit: UnitData,
  skills: readonly (string | SkillData)[],
  extra: Partial<Omit<BattleUnit, 'unit' | 'skills'>> = {},
): BattleUnit {
  return {
    unit,
    build: neutralBuild(unit),
    skills: skills.map((s) => (typeof s === 'string' ? skill(s) : s)),
    ...extra,
  };
}
