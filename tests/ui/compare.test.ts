import { beforeAll, describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { loadCatalog } from '../../src/data/catalog';
import {
  compareObserved,
  emptyObserved,
  hasObservations,
  parseHits,
  parseObserved,
  swapObserved,
  toGoldenCase,
  type Observed,
} from '../../src/ui/calculator/compare';
import { reportText } from '../../src/ui/calculator/report';
import { computeBattle, defaultSide, type CalcContext, type ReadyCalc } from '../../src/ui/calculator/model';
import { exampleCalc } from './examples';
import { caseRules, compareCase, prepareCase, validateCases, type GoldenCase, type GoldenLookup } from '../golden/cases';
import { runBattle } from '../../src/engine';

let ctx: CalcContext;
let lookup: GoldenLookup;

beforeAll(async () => {
  const game = loadGameData();
  const { skills, descriptions } = await loadCatalog();
  ctx = { game, catalog: new Map(skills.map((s) => [s.id, s])), descriptions };
  const ids = new Set(skills.flatMap((s) => [s.id, ...(s.refines ?? []).map((r) => `${s.id}#${r.path}`)]));
  lookup = { unit: (id) => game.unitsById.get(id), skill: (id) => game.skillsById.get(id), inCatalog: (id) => ids.has(id), status: (id) => game.statusesById.get(id) };
});

const names = { attacker: 'Ophelia', defender: 'Alfonse' };

function okOutcome(state: ReadyCalc) {
  const out = computeBattle(state, ctx);
  if (!out.ok) throw new Error(out.error);
  return out;
}

/** Lo observado igual a lo que da el motor. */
function observedFromEngine(state: ReadyCalc): Observed {
  const { result } = okOutcome(state);
  const side = (k: 'attacker' | 'defender') => ({
    stats: { ...result[k].visibleStats },
    combatChanges: {
      atk: result[k].combatStats.atk - result[k].statsBeforeCombat.atk,
      def: result[k].combatStats.def - result[k].statsBeforeCombat.def,
    },
    hits: result.combat.strikes.filter((s) => s.side === k).map((s) => s.damage).join(', '),
    hpAfterCombat: result[k].hpAfterCombat,
    hpFinal: result[k].hpFinal,
  });
  return { source: 'result', description: '', attacker: side('attacker'), defender: side('defender'), aoeDamage: null };
}

describe('modo comparar: golpes escritos a mano', () => {
  it('entiende las formas habituales', () => {
    expect(parseHits('')).toBeNull();
    expect(parseHits('32 ×2')).toEqual({ ok: true, hits: [32, 32] });
    expect(parseHits('32x2')).toEqual({ ok: true, hits: [32, 32] });
    expect(parseHits('32, 40')).toEqual({ ok: true, hits: [32, 40] });
    expect(parseHits('32 + 40 + 7')).toEqual({ ok: true, hits: [32, 40, 7] });
    expect(parseHits('0')).toEqual({ ok: true, hits: [0] });
  });

  it('avisa de lo que no entiende', () => {
    expect(parseHits('treinta')).toMatchObject({ ok: false });
    expect(parseHits('32 ×0')).toMatchObject({ ok: false });
  });
});

describe('modo comparar: comparación con el motor', () => {
  it('sin nada observado no hay filas', () => {
    expect(hasObservations(emptyObserved())).toBe(false);
    expect(compareObserved(emptyObserved(), okOutcome(exampleCalc())).rows).toEqual([]);
  });

  it('lo mismo que el motor coincide en todo', () => {
    const state = exampleCalc();
    const obs = observedFromEngine(state);
    expect(hasObservations(obs)).toBe(true);
    const { rows, errors } = compareObserved(obs, okOutcome(state));
    expect(errors).toEqual([]);
    expect(rows.length).toBeGreaterThan(10);
    expect(rows.filter((r) => !r.match)).toEqual([]);
    // El bonus de rango 1 sale en la fila de combate de Alfonse.
    expect(rows).toContainEqual({ side: 'defender', label: 'En combate: Def', game: '+7', engine: '+7', match: true });
  });

  it('marca las diferencias y los golpes que no entiende', () => {
    const state = exampleCalc();
    const obs = observedFromEngine(state);
    const wrong: Observed = {
      ...obs,
      attacker: { ...obs.attacker, hits: '30 ×2', hpFinal: 1 },
      defender: { ...obs.defender, hits: 'no sé' },
      aoeDamage: 10,
    };
    const { rows, errors } = compareObserved(wrong, okOutcome(state));
    expect(rows.filter((r) => !r.match).map((r) => r.label)).toEqual(['Golpes', 'HP final', 'Daño del Special de área']);
    // El golpe con Special se marca con ★.
    expect(rows.find((r) => r.label === 'Golpes')!.engine).toBe('32 + 40★');
    expect(errors).toHaveLength(1);
  });
});

describe('reporte de Feedback', () => {
  const caseOf = (text: string): unknown => JSON.parse(text.slice(text.lastIndexOf('\n') + 1));

  it('cuenta el combate, lo que no coincide y, en la última línea, el caso', () => {
    const base = exampleCalc();
    const state: ReadyCalc = { ...base, turn: 2, attacker: { ...base.attacker, merges: 10, hp: 20, bonuses: { atk: 6 }, statuses: ['guard'], allies: [{ distance: 1 }] } };
    const outcome = okOutcome(state);
    const right = outcome.result.defender.hpAfterCombat;
    const obs: Observed = { ...emptyObserved(), description: ' El Special no sale ', attacker: { ...emptyObserved().attacker, hits: '1 + 2' }, defender: { ...emptyObserved().defender, hpAfterCombat: right } };
    const text = reportText(state, obs, outcome, '2026-12-25', ctx);
    for (const part of [
      'Ophelia ataca a Alfonse',
      'Summoner Duels · turno 2',
      'Comentario: El Special no sale',
      'ATACANTE: Ophelia: Dramatic Heroine\n  +10\n  Arma: Missiletainn\n  Special: Moonbow',
      'Antes del combate: HP 20 · Bonus Atk +6 · Estados: Guard · Aliados cerca: 1 (a casillas: 1)',
      '✗ Ophelia · Golpes: juego 1 + 2, simulador ',
      `✓ Alfonse · HP al terminar los golpes: juego ${right}, simulador ${right}`,
    ]) expect(text).toContain(part);
    expect(caseOf(text)).toEqual(toGoldenCase(state, obs, '2026-12-25', names));
    expect(validateCases({ cases: [caseOf(text)] }).problems).toEqual([]);
  });

  it('con solo un comentario también sirve', () => {
    const state = exampleCalc();
    const text = reportText(state, { ...emptyObserved(), description: 'No sé por qué' }, okOutcome(state), '2026-12-25', ctx);
    expect(text).toContain('EL SIMULADOR DICE');
    expect(text).not.toContain('VISTO EN EL JUEGO');
    expect(caseOf(text)).toMatchObject({ description: 'No sé por qué', expected: {} });
  });
});

describe('modo comparar: caso golden', () => {
  it('el caso copiado es válido y el test golden da lo mismo que la calculadora', () => {
    const state = exampleCalc();
    const obs = observedFromEngine(state);
    const json = toGoldenCase(state, obs, '2026-12-19', names);
    expect(json.id).toBe('2026-12-19-ophelia-vs-alfonse');
    const { problems, cases } = validateCases({ cases: [json] });
    expect(problems).toEqual([]);
    const c = cases[0]!;
    const prepared = prepareCase(c, lookup);
    if (!prepared.ready) throw new Error(`pendiente: ${prepared.missing.join(', ')}`);
    expect(compareCase(c, runBattle(prepared.attacker, prepared.defender, caseRules(c)))).toEqual([]);
  });

  it('guarda la situación de antes del combate, el refinado y las reglas', () => {
    const state: ReadyCalc = {
      summonerDuels: false,
      noSupport: false,
      turn: 3,
      turnStart: null,
      spacesMoved: 0,
      distance: null,
      attacker: { ...defaultSide('claude-the-schemer', { weapon: 'cunning-bow', a: 'hp-def-2' }), refine: 'skill1', hp: 30, bonuses: { atk: 6, spd: 0 } },
      defender: {
        ...defaultSide('sharena-princess-of-askr', { weapon: 'fensalir' }),
        penalties: { def: 7 },
        defensiveTerrain: true,
        statuses: ['guard', 'panic'],
        isCaptain: true,
        allies: [{ distance: 1 }, { distance: 2, moveType: 'cavalry' }],
      },
    };
    const obs: Observed = { ...emptyObserved(), defender: { ...emptyObserved().defender, hpAfterCombat: 0 } };
    const json = toGoldenCase(state, obs, '2026-12-19', { attacker: 'Claude', defender: 'Sharena' }) as GoldenCase;
    expect(json.summonerDuels).toBe(false);
    expect(json.attacker.skills).toEqual({ weapon: 'cunning-bow#skill1', a: 'hp-def-2' });
    expect(json.attacker.hp).toBe(30);
    expect(json.attacker.bonuses).toEqual({ atk: 6 });
    expect(json.defender.penalties).toEqual({ def: 7 });
    expect(json.defender.defensiveTerrain).toBe(true);
    expect(json.turn).toBe(3);
    expect(json.defender.statuses).toEqual(['guard', 'panic']);
    expect(json.defender.situation).toEqual({ allies: [{ distance: 1 }, { distance: 2, moveType: 'cavalry' }], isCaptain: true });
    expect(json.attacker.situation).toBeUndefined();
    expect(validateCases({ cases: [json] }).problems).toEqual([]);
    // Con skills sin implementar, el caso queda pendiente con la lista de lo que falta.
    expect(prepareCase(json, lookup)).toEqual({ ready: false, missing: ['refinado cunning-bow#skill1', 'hp-def-2', 'fensalir'] });
  });
});

describe('modo comparar: equipos con anillo, capitán y ayuda de aliados', () => {
  it('el caso copiado lleva todos los datos y da lo mismo que la calculadora', () => {
    const state: ReadyCalc = {
      summonerDuels: true,
      noSupport: true,
      turn: 2,
      turnStart: null,
      spacesMoved: 3,
      distance: null,
      attacker: {
        ...defaultSide('sigurd-legacy-of-justice', { weapon: 'sacred-ambition', special: 'blazing-wind', emblem: 'emblem-lyn', b: 'no-risk', assist: 'swap' }),
        ascended: 'atk',
        merges: 5,
        vignettes: 1,
        aidesEssence: true,
        engageMerges: 10,
        chosenMerges: 3,
        greatTalent: { atk: 4 },
        firstCombatThisTurn: true,
        flags: ['terrain-nearby'],
        allies: [{ distance: 2, skills: ['dual-support-4'], statuses: ['union'], bonuses: { atk: 6 } }],
      },
      defender: {
        ...defaultSide('hector-of-strength', { weapon: 'brash-axe', special: 'storms-eye', captain: 'dauntless' }),
        isCaptain: true,
        allies: [{ distance: 1, skills: ['ethereal-gungnir'], statuses: ['hexblade'], foeDistance: 2 }],
      },
    };
    const obs = observedFromEngine(state);
    const json = toGoldenCase(state, obs, '2026-12-22', { attacker: 'Sigurd', defender: 'Hector' }) as GoldenCase;
    expect(json).toMatchObject({ spacesMoved: 3, attacker: { ascended: 'atk', vignettes: 1, aidesEssence: true, engageMerges: 10, chosenMerges: 3, greatTalent: { atk: 4 } } });
    expect(json.defender.situation).toEqual({ allies: state.defender.allies, isCaptain: true });
    const { problems, cases } = validateCases({ cases: [json] });
    expect(problems).toEqual([]);
    const prepared = prepareCase(cases[0]!, lookup);
    if (!prepared.ready) throw new Error(`pendiente: ${prepared.missing.join(', ')}`);
    const result = runBattle(prepared.attacker, prepared.defender, caseRules(json));
    // Los límites de los estados llevan una función, que no se compara.
    const values = (r: unknown): unknown => JSON.parse(JSON.stringify(r));
    expect(values(result)).toEqual(values(okOutcome(state).result));
    expect(result.attacker.skills.activeAuras).toEqual(['dual-support-4', 'union']);
    expect(result.defender.skills.activeAuras).toEqual(['ethereal-gungnir']);
  });
});

describe('modo comparar: guardar y cargar', () => {
  it('lo guardado se recupera igual y lo roto queda vacío', () => {
    const obs = observedFromEngine(exampleCalc());
    expect(parseObserved(JSON.stringify(obs))).toEqual(obs);
    expect(parseObserved('{roto')).toEqual(emptyObserved());
    expect(swapObserved(swapObserved(obs))).toEqual(obs);
  });
});
