/// <reference types="vite/types/importMeta.d.ts" />
/** Tres equipos inventados (teams/*.json; formato en el README). Solo son para las pruebas: la página no los lleva. */
import { SKILL_SLOTS, TEAM_SIZE, buildProblems, type AllySupportPair, type SkillSlot, type UnitBuild, type UnitData } from '../../src/engine';
import { supportProblems } from '../../src/ui/map/model';

export interface TeamData {
  readonly id: string;
  readonly name: string;
  /** Los 5 héroes en orden; el primero es el capitán. Un arma refinada va como "arma#ruta". */
  readonly units: readonly UnitBuild[];
  /** Parejas de apoyo (Ally Support), por su puesto en `units`. */
  readonly supports?: readonly AllySupportPair[];
}

/** Lo que hace falta para comprobar un equipo: las unidades y la ranura de cada skill. */
export interface TeamLookup {
  readonly unit: (id: string) => UnitData | undefined;
  readonly hasSkill: (id: string) => boolean;
}

const files = import.meta.glob<unknown>('./teams/*.json', { eager: true, import: 'default' });

/** Problemas de un equipo (vacío si está bien). `file` es su nombre sin ".json". */
export function teamProblems(input: unknown, file: string, lookup: TeamLookup): string[] {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return ['debe ser un objeto'];
  const team = input as Partial<TeamData>;
  const problems: string[] = [];
  if (team.id !== file) problems.push(`id: debe ser "${file}", como el archivo`);
  if (typeof team.name !== 'string' || team.name.trim() === '') problems.push('name: debe ser un texto no vacío');
  if (!Array.isArray(team.units) || team.units.length !== TEAM_SIZE) return [...problems, `units: deben ser ${TEAM_SIZE} héroes`];
  team.units.forEach((build: UnitBuild, i) => {
    const unit = lookup.unit(build.unitId);
    if (!unit) return void problems.push(`units[${i}]: unidad desconocida "${build.unitId}"`);
    problems.push(...buildProblems(unit, build).map((p) => `units[${i}] ${build.unitId}: ${p}`));
    for (const [slot, ref] of Object.entries(build.skills ?? {})) {
      if (!SKILL_SLOTS.includes(slot as SkillSlot)) problems.push(`units[${i}] ${build.unitId}: ranura desconocida "${slot}"`);
      if (!lookup.hasSkill(ref.split('#')[0]!)) problems.push(`units[${i}] ${build.unitId}: skill desconocida "${ref}"`);
    }
  });
  if (team.supports !== undefined) problems.push(...supportProblems(team.supports));
  return problems;
}

export function loadTeams(lookup: TeamLookup): readonly TeamData[] {
  const problems: string[] = [];
  const teams: TeamData[] = [];
  for (const [path, json] of Object.entries(files)) {
    const file = path.split('/').pop()!.replace(/\.json$/, '');
    const found = teamProblems(json, file, lookup);
    problems.push(...found.map((p) => `${file}.json ${p}`));
    if (found.length === 0) teams.push(json as TeamData);
  }
  if (problems.length > 0) throw new Error(`Equipos no válidos en tests/golden/teams/:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  return teams;
}
