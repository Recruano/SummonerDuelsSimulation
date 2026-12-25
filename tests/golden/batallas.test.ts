/**
 * Batallas reales del juego (tests/golden/casos.json; cómo añadir una, en el README).
 * Son la referencia final: si el motor no coincide, el motor está mal.
 *
 * Solo se guardan los números, nunca imágenes del juego.
 * Un caso que usa skills con algún efecto sin implementar queda como pendiente
 * (todo) y dice cuáles faltan.
 */
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { loadCatalog } from '../../src/data/catalog';
import { refineImplementedWeapon } from '../../src/data/catalogSkills';
import { loadAllSkills } from '../../src/data/effects';
import { runBattle } from '../../src/engine/battle';
import casesJson from './casos.json';
import { caseRules, compareCase, prepareCase, validateCases, type GoldenLookup } from './cases';

const { skills: catalog, descriptions } = await loadCatalog();
const catalogById = new Map(catalog.map((s) => [s.id, s]));
const data = await loadAllSkills(loadGameData(), catalogById, descriptions);
const catalogIds = new Set(catalog.flatMap((s) => [s.id, ...(s.refines ?? []).map((r) => `${s.id}#${r.path}`)]));

const lookup: GoldenLookup = {
  unit: (id) => data.unitsById.get(id),
  skill: (id) => {
    const direct = data.skillsById.get(id);
    if (direct) return direct;
    // Refinado de un arma implementada: vale si no cambia el efecto del arma
    // (mismo criterio que la calculadora).
    const [base, path] = id.split('#');
    const weapon = base ? data.skillsById.get(base) : undefined;
    const c = base ? catalogById.get(base) : undefined;
    if (weapon?.slot !== 'weapon' || !c || !path) return undefined;
    return refineImplementedWeapon(weapon, c, path, descriptions) ?? undefined;
  },
  inCatalog: (id) => catalogIds.has(id),
  status: (id) => data.statusesById.get(id),
};

const { cases, problems } = validateCases(casesJson);

describe('batallas reales (casos.json)', () => {
  it('el archivo de casos es válido', () => {
    expect(problems).toEqual([]);
  });

  if (cases.length === 0) it.todo('todavía no hay casos: ver tests/golden/README.md');

  for (const c of cases) {
    const prepared = prepareCase(c, lookup);
    if (!prepared.ready) {
      it.todo(`${c.id}: falta implementar ${prepared.missing.join(', ')}`);
      continue;
    }
    it(`${c.id}: ${c.description}`, () => {
      const result = runBattle(prepared.attacker, prepared.defender, caseRules(c));
      expect(compareCase(c, result)).toEqual([]);
    });
  }
});
