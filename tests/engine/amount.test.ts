/**
 * Valores calculados (docs/mecanicas/estados.md §4).
 */
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { validateSkills } from '../../src/data/validate';
import type { CombatStats } from '../../src/engine/combat/simulate';
import { evaluateAmount, percentOf } from '../../src/engine/skills/amount';
import { evaluateCondition, type ConditionContext } from '../../src/engine/skills/conditions';
import { resolveSkills, type SkillSide } from '../../src/engine/skills/resolve';
import type { Amount, SkillData, SkillEffectBlock, StatusData, WeaponTypeId } from '../../src/engine/types';
import { weaponTypeInfo } from '../../src/engine/weapons';

const { statusesById } = loadGameData();
const status = (id: string): StatusData => {
  const s = statusesById.get(id);
  if (!s) throw new Error(`estado desconocido ${id}`);
  return s;
};

const STATS: CombatStats = { atk: 40, spd: 30, def: 20, res: 20 };

function view(overrides: Partial<ConditionContext['unit']> = {}): ConditionContext['unit'] {
  return { weapon: weaponTypeInfo('red-sword'), range: 1, hp: 40, maxHp: 40, stats: STATS, ...overrides };
}
function ctx(overrides: Partial<ConditionContext> = {}): ConditionContext {
  return { unit: view(), foe: view({ weapon: weaponTypeInfo('blue-lance') }), unitInitiates: true, ...overrides };
}
const value = (a: Amount, c: ConditionContext = ctx()) => evaluateAmount(a, c);

function side(weaponType: WeaponTypeId, overrides: Partial<SkillSide> = {}): SkillSide {
  return { skills: [], weapon: weaponTypeInfo(weaponType), range: 1, hp: 40, maxHp: 40, stats: STATS, ...overrides };
}
function custom(id: string, effects: readonly SkillEffectBlock[]): SkillData {
  return { id, name: id, wikiPage: '(ficticio)', slot: 'a', exclusive: false, effects };
}

describe('percentOf', () => {
  it('redondea a la baja: 70 % de 5 = 3 y 70 % de 1 = 0 (nota "BonusStatDamage" de la wiki)', () => {
    expect(percentOf(5, 70)).toBe(3);
    expect(percentOf(1, 70)).toBe(0);
    expect(percentOf(10, 70)).toBe(7);
    expect(percentOf(33, 20)).toBe(6);
    expect(percentOf(7)).toBe(7);
  });
});

describe('evaluateAmount', () => {
  it('un número es él mismo', () => {
    expect(value(6)).toBe(6);
  });

  it('% de un stat, al empezar el combate o en ese momento', () => {
    const c = ctx({ unit: view({ stats: { ...STATS, spd: 40 }, startStats: { ...STATS, spd: 33 } }) });
    expect(value({ terms: [{ stat: 'spd', who: 'unit', moment: 'start', percent: 20 }] }, c)).toBe(6);
    expect(value({ terms: [{ stat: 'spd', who: 'unit', moment: 'current', percent: 20 }] }, c)).toBe(8);
    expect(value({ terms: [{ stat: 'def', who: 'foe', moment: 'current' }] }, c)).toBe(20);
  });

  it('diferencia de stats, con tope (70 % de la diferencia de Spd, máx. 7)', () => {
    const amount: Amount = { terms: [{ diff: 'spd', moment: 'current', percent: 70 }], min: 0, max: 7 };
    const withSpd = (spd: number) => ctx({ unit: view({ stats: { ...STATS, spd } }) });
    expect(value(amount, withSpd(31))).toBe(0); // 1 de diferencia → 0,7 → 0
    expect(value(amount, withSpd(32))).toBe(1);
    expect(value(amount, withSpd(40))).toBe(7);
    expect(value(amount, withSpd(45))).toBe(7); // tope
    expect(value(amount, withSpd(20))).toBe(0); // negativa → min 0
    expect(value({ terms: [{ diff: 'atk', foeStat: 'def', moment: 'current' }] })).toBe(20);
  });

  it('"4 + nº de efectos Penalty, máx. 8" (Atk Shackle): no cuenta las penalizaciones de stats', () => {
    const shackle: Amount = { base: 4, terms: [{ count: 'penalty-effects', who: 'unit' }], max: 8 };
    const penalties = (n: number) =>
      ctx({ unit: view({ statuses: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, kind: 'penalty' as const })), penalties: { atk: 7 } }) });
    expect(value(shackle, penalties(1))).toBe(5);
    expect(value(shackle, penalties(3))).toBe(7);
    expect(value(shackle, penalties(6))).toBe(8);
  });

  it('aliados cercanos, bonus y penalizaciones de stats', () => {
    const c = ctx({
      unit: view({ situation: { allies: [{ distance: 1 }, { distance: 2 }, { distance: 4 }] }, bonuses: { atk: 6, spd: 4 } }),
      foe: view({ penalties: { def: 5, res: 3 } }),
    });
    expect(value({ base: 2, terms: [{ count: 'allies', within: 2 }], max: 5 }, c)).toBe(4);
    expect(value({ terms: [{ bonus: 'atk', who: 'unit' }] }, c)).toBe(6);
    expect(value({ terms: [{ bonus: 'total', who: 'unit' }] }, c)).toBe(10);
    expect(value({ terms: [{ penalty: 'total', who: 'foe' }] }, c)).toBe(8);
    expect(value({ terms: [{ bonus: 'atk', who: 'unit', percent: 50 }] }, c)).toBe(3);
  });

  it('condición compare', () => {
    const c = ctx({ unit: view({ situation: { allies: [{ distance: 1 }] } }), foe: view({ situation: { allies: [] } }) });
    expect(
      evaluateCondition(
        { type: 'compare', left: { terms: [{ count: 'allies', within: 2 }] }, op: '>', right: { terms: [{ count: 'allies', who: 'foe', within: 2 }] } },
        c,
      ),
    ).toBe(true);
  });
});

describe('valores calculados en resolveSkills', () => {
  it('"Atk +20 % de la Spd al empezar el combate" no ve los bonus de combate', () => {
    const skill = custom('test-percent', [
      { when: 'during-combat', then: [{ type: 'stat-boost', stats: { spd: 6 } }] },
      { when: 'during-combat', then: [{ type: 'stat-boost', stats: { atk: { terms: [{ stat: 'spd', who: 'unit', moment: 'start', percent: 20 }] } } }] },
    ]);
    const r = resolveSkills(side('red-sword', { skills: [skill], startStats: STATS }), side('blue-lance'));
    expect(r.attacker.stats.atk).toBe(46); // 20 % de 30, no de 36
    expect(r.attacker.stats.spd).toBe(36);
  });

  it('un bonus calculado que da menos de 0 cuenta como 0', () => {
    const skill = custom('test-negative', [
      { when: 'during-combat', then: [{ type: 'stat-boost', stats: { atk: { terms: [{ diff: 'def', moment: 'start' }] } } }] },
    ]);
    const r = resolveSkills(side('red-sword', { skills: [skill] }), side('blue-lance', { stats: { ...STATS, def: 30 } }));
    expect(r.attacker.stats.atk).toBe(40);
  });

  it('Atk Shackle con otro efecto Penalty: Atk −6 (4 + 2: Guard y el propio Shackle)', () => {
    const r = resolveSkills(side('red-sword', { statuses: [status('guard'), status('atk-shackle')] }), side('blue-lance'));
    expect(r.attacker.stats.atk).toBe(34);
  });

  it('Spd Liberate solo: Spd +5 (4 + el propio Liberate)', () => {
    const r = resolveSkills(side('red-sword', { statuses: [status('spd-liberate')] }), side('blue-lance'));
    expect(r.attacker.stats.spd).toBe(35);
  });

  it('Discord: −(2 + aliados a 2 casillas), máximo 5', () => {
    const withAllies = (n: number) =>
      resolveSkills(
        side('red-sword', { statuses: [status('discord')], situation: { allies: Array.from({ length: n }, () => ({ distance: 2 })) } }),
        side('blue-lance'),
      ).attacker.stats;
    expect(withAllies(0)).toEqual({ atk: 38, spd: 28, def: 18, res: 18 });
    expect(withAllies(2).atk).toBe(36);
    expect(withAllies(4).atk).toBe(35);
  });

  it("Time's Grip: −4 a todo para quien lo tiene", () => {
    const r = resolveSkills(side('red-sword'), side('blue-lance', { statuses: [status('times-grip')] }));
    expect(r.defender.stats).toEqual({ atk: 36, spd: 26, def: 16, res: 16 });
    expect(r.attacker.stats).toEqual(STATS);
  });
});

describe('validación de valores calculados', () => {
  const withEffect = (stats: unknown) => [
    { id: 'x', name: 'X', wikiPage: 'X', slot: 'a', exclusive: false, effects: [{ when: 'during-combat', then: [{ type: 'stat-boost', stats }] }] },
  ];

  it('acepta números y valores calculados', () => {
    expect(validateSkills(withEffect({ atk: 6 })).errors).toEqual([]);
    expect(
      validateSkills(withEffect({ atk: { base: 4, terms: [{ count: 'bonus-effects', who: 'unit' }], max: 8 } })).errors,
    ).toEqual([]);
    expect(validateSkills(withEffect({ spd: { terms: [{ diff: 'spd', moment: 'start', percent: 70 }], min: 0, max: 7 } })).errors).toEqual(
      [],
    );
  });

  it('rechaza términos mal formados', () => {
    expect(validateSkills(withEffect({ atk: { terms: [] } })).ok).toBe(false);
    expect(validateSkills(withEffect({ atk: { terms: [{ stat: 'spd', who: 'unit' }] } })).errors.join()).toContain('moment');
    expect(validateSkills(withEffect({ atk: { terms: [{ vida: 'max' }] } })).errors.join()).toContain('término desconocido');
    expect(validateSkills(withEffect({ atk: { terms: [{ hp: 'max', who: 'unit' }] } })).ok).toBe(false);
    expect(validateSkills(withEffect({ atk: { terms: [{ bonus: 'atk', who: 'unit' }], min: 5, max: 2 } })).ok).toBe(false);
  });

  it('valida las condiciones nuevas', () => {
    const withCond = (cond: unknown) => [
      { id: 'x', name: 'X', wikiPage: 'X', slot: 'a', exclusive: false, effects: [{ when: 'during-combat', if: cond, then: [{ type: 'vantage' }] }] },
    ];
    expect(validateSkills(withCond({ type: 'allies-within', distance: 2, op: '>=', count: 1 })).errors).toEqual([]);
    expect(validateSkills(withCond({ type: 'turn', op: '<=', value: 3 })).errors).toEqual([]);
    expect(validateSkills(withCond({ type: 'is-captain' })).errors).toEqual([]);
    expect(validateSkills(withCond({ type: 'has-status', who: 'foe', kind: 'penalty' })).errors).toEqual([]);
    expect(validateSkills(withCond({ type: 'has-status', status: 'panic', kind: 'penalty' })).ok).toBe(false);
    expect(validateSkills(withCond({ type: 'compare', left: 3, op: '>', right: { terms: [{ count: 'foes', within: 2 }] } })).errors).toEqual(
      [],
    );
  });
});
