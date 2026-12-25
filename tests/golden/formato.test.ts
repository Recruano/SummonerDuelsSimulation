/**
 * Pruebas del formato de casos golden (cases.ts). Los casos de aquí son
 * ficticios: solo prueban la lectura, la validación y la comparación, no el
 * motor. Los reales van en casos.json.
 */
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { runBattle } from '../../src/engine/battle';
import { compareCase, prepareCase, validateCases, type GoldenCase, type GoldenLookup, type GoldenSide } from './cases';

const data = loadGameData();
const lookup: GoldenLookup = {
  unit: (id) => data.unitsById.get(id),
  skill: (id) => data.skillsById.get(id),
  // Catálogo reducido para la prueba: lo implementado más dos skills sin implementar.
  inCatalog: (id) => data.skillsById.has(id) || ['chill-res-3', 'rally-attack', 'missiletainn-tome#atk'].includes(id),
  status: (id) => data.statusesById.get(id),
};

const side = (unit: string, skills: GoldenSide['skills'], extra: Partial<GoldenSide> = {}): GoldenSide => ({
  unit,
  asset: null,
  flaw: null,
  merges: 0,
  dragonflowers: 0,
  resplendent: false,
  summonerSupport: 'none',
  skills,
  ...extra,
});

const ophelia = side('ophelia-dramatic-heroine', { weapon: 'missiletainn-tome', assist: 'rally-attack', b: 'chill-res-3' }, {
  outOfCombat: ['chill-res-3'],
});
const alfonse = side('alfonse-prince-of-askr', { weapon: 'silver-sword-plus' });

const sample: GoldenCase = {
  id: 'ficticio',
  description: 'Ophelia ataca a Alfonse',
  source: 'result',
  attacker: ophelia,
  defender: alfonse,
  expected: { defender: { hpAfterCombat: 0 } },
};

describe('formato de casos golden', () => {
  it('acepta un caso bien escrito', () => {
    expect(validateCases({ cases: [sample] }).problems).toEqual([]);
  });

  it('señala campos que faltan, desconocidos o repetidos', () => {
    const bad = { ...sample, expected: {}, extra: 1 };
    const { problems, cases } = validateCases({ cases: [bad, sample, sample] });
    expect(cases).toEqual([]);
    expect(problems).toContain('cases[0]: campo desconocido "extra"');
    expect(problems).toContain('cases[0].expected: no tiene nada que comparar');
    expect(problems).toContain('cases[2].id: repetido "ficticio"');
  });

  it('ignora asistencias y skills fuera de combate', () => {
    const p = prepareCase(sample, lookup);
    expect(p.ready).toBe(true);
    if (p.ready) expect(p.attacker.skills.map((s) => s.id)).toEqual(['missiletainn-tome']);
  });

  it('deja pendiente un caso con skills sin implementar', () => {
    const c = { ...sample, attacker: { ...ophelia, outOfCombat: [], skills: { ...ophelia.skills, weapon: 'missiletainn-tome#atk' } } };
    const p = prepareCase(c, lookup);
    expect(p).toEqual({ ready: false, missing: ['refinado missiletainn-tome#atk', 'chill-res-3'] });
  });

  it('falla si la unidad, la skill o la build no existen', () => {
    expect(() => prepareCase({ ...sample, defender: side('nadie', {}) }, lookup)).toThrow('no existe la unidad');
    expect(() => prepareCase({ ...sample, defender: side('alfonse-prince-of-askr', { a: 'inventada' }) }, lookup)).toThrow(
      'no existe en el catálogo',
    );
    expect(() => prepareCase({ ...sample, defender: { ...alfonse, merges: 11 } }, lookup)).toThrow('build imposible');
  });

  it('estados, situación y turno ', () => {
    const c: GoldenCase = {
      ...sample,
      turn: 2,
      attacker: { ...ophelia, statuses: ['guard'], situation: { allies: [{ distance: 1, moveType: 'cavalry' }], isCaptain: true } },
      defender: { ...alfonse, statuses: ['dark-emblem'] },
    };
    expect(validateCases({ cases: [c] }).problems).toEqual([]);
    const p = prepareCase(c, lookup);
    if (!p.ready) throw new Error('el caso debería estar listo');
    expect(p.attacker.statuses?.map((s) => s.id)).toEqual(['guard']);
    expect(p.attacker.situation).toEqual({ allies: [{ distance: 1, moveType: 'cavalry' }], isCaptain: true });
    const r = runBattle(p.attacker, p.defender, { summonerDuels: false, turn: 2 });
    expect(r.defender.combatStats.atk - r.defender.statsBeforeCombat.atk).toBe(5); // Dark Emblem

    const bad = {
      ...c,
      turn: 0,
      attacker: { ...ophelia, statuses: ['guard', 'guard'], situation: { allies: [{ distance: 0 }], extra: 1 } },
    };
    expect(validateCases({ cases: [bad] }).problems).toEqual([
      'cases[0].turn: entero desde 1',
      'cases[0].attacker.statuses: tiene repetidos',
      'cases[0].attacker.situation: campo desconocido "extra"',
      'cases[0].attacker.situation.allies[0].distance: entero desde 1',
    ]);
  });

  it('lee los campos opcionales y dice qué está mal escrito', () => {
    const c = {
      ...sample,
      spacesMoved: 2,
      attacker: {
        ...ophelia,
        ascended: 'spd',
        engageMerges: 3,
        situation: { flags: ['style'], allies: [{ distance: 2, skills: ['dual-support-4'], statuses: ['empathy'], foeRowsColumns: 3 }] },
      },
    };
    expect(validateCases({ cases: [c] }).problems).toEqual([]);
    const bad = {
      ...c,
      spacesMoved: -1,
      attacker: { ...c.attacker, situation: { flags: ['volando'], allies: [{ distance: 2, foeRowsColumns: 2 }], foes: [{ distance: 1, skills: [] }] } },
    };
    const { problems } = validateCases({ cases: [bad] });
    expect(problems).toHaveLength(4);
    expect(problems).toContain('cases[0].attacker.situation.foes[0]: campo desconocido "skills"');
  });

  it('un estado sin implementar deja el caso pendiente; uno inexistente es un error', () => {
    // Hoy no queda ninguno en data/statuses.json: se prueba con uno de mentira.
    const status = (id: string) => {
      const st = lookup.status(id);
      return id === 'fell-spirit' && st ? { ...st, combat: 'pending' as const, pending: 'algo' } : st;
    };
    expect(prepareCase({ ...sample, defender: { ...alfonse, statuses: ['fell-spirit'] } }, { ...lookup, status })).toEqual({
      ready: false,
      missing: ['estado fell-spirit'],
    });
    expect(() => prepareCase({ ...sample, defender: { ...alfonse, statuses: ['inventado'] } }, lookup)).toThrow('no existe el estado');
  });

  it('compara HP, stats y golpes con el resultado del motor', () => {
    const p = prepareCase(sample, lookup);
    if (!p.ready) throw new Error('el caso debería estar listo');
    const r = runBattle(p.attacker, p.defender);
    const strikes = r.combat.strikes.map((s) => ({ side: s.side, damage: s.damage }));
    const same: GoldenCase = {
      ...sample,
      expected: {
        attacker: { stats: r.attacker.visibleStats, hpFinal: r.attacker.hpFinal },
        defender: { hpAfterCombat: r.defender.hpAfterCombat },
        strikes,
      },
    };
    expect(compareCase(same, r)).toEqual([]);

    const wrong: GoldenCase = {
      ...sample,
      expected: { attacker: { stats: { atk: r.attacker.visibleStats.atk + 1 } }, strikes: strikes.slice(1) },
    };
    const diffs = compareCase(wrong, r);
    expect(diffs).toHaveLength(2);
    expect(diffs[0]).toContain('atacante atk de la ficha');
    expect(diffs[1]).toMatch(/^golpes: el juego dio/);
  });

  it('compara el cambio de stats en combate y los golpes de cada lado', () => {
    const p = prepareCase(sample, lookup);
    if (!p.ready) throw new Error('el caso debería estar listo');
    const r = runBattle(p.attacker, p.defender, { summonerDuels: true });
    const hits = r.combat.strikes.filter((s) => s.side === 'attacker').map((s) => s.damage);
    // Alfonse (rango 1) contra Ophelia (rango 2): Def/Res +7 en combate.
    const same: GoldenCase = {
      ...sample,
      expected: { attacker: { hits }, defender: { combatChanges: { atk: 0, def: 7, res: 7 } } },
    };
    expect(validateCases({ cases: [same] }).problems).toEqual([]);
    expect(compareCase(same, r)).toEqual([]);

    const wrong: GoldenCase = {
      ...sample,
      expected: { attacker: { hits: [...hits, 1] }, defender: { combatChanges: { def: 0 } } },
    };
    const diffs = compareCase(wrong, r);
    expect(diffs).toEqual([
      expect.stringContaining('atacante golpes: el juego dio'),
      'defensor cambio de def en combate: el juego dio 0, el motor 7',
    ]);
    expect(validateCases({ cases: [{ ...same, expected: { attacker: { hits: [-1] } } }] }).problems).toEqual([
      'cases[0].expected.attacker.hits: lista de daños (enteros desde 0)',
    ]);
  });
});
