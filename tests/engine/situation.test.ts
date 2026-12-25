/**
 * Situación del combate (aliados y rivales cercanos, turno,
 * capitán) y estados. Reglas: docs/mecanicas/estados.md.
 */
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import type { CombatStats } from '../../src/engine/combat/simulate';
import { countNearby, evaluateCondition, type ConditionContext } from '../../src/engine/skills/conditions';
import { resolveSkills, type SkillSide } from '../../src/engine/skills/resolve';
import type { SkillCondition, SkillData, SkillEffectBlock, StatusData, WeaponTypeId } from '../../src/engine/types';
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
const check = (cond: SkillCondition, c: ConditionContext = ctx()) => evaluateCondition(cond, c);

function side(weaponType: WeaponTypeId, overrides: Partial<SkillSide> = {}): SkillSide {
  return { skills: [], weapon: weaponTypeInfo(weaponType), range: 1, hp: 40, maxHp: 40, stats: STATS, ...overrides };
}
function custom(id: string, effects: readonly SkillEffectBlock[]): SkillData {
  return { id, name: id, wikiPage: '(ficticio)', slot: 'a', exclusive: false, effects };
}

describe('countNearby', () => {
  const allies = [
    { distance: 1, moveType: 'infantry', weaponType: 'red-sword' },
    { distance: 2, moveType: 'cavalry', weaponType: 'blue-tome' },
    { distance: 3, moveType: 'flying', weaponType: 'green-axe' },
    { distance: 5 },
  ] as const;

  it('cuenta a N casillas o menos (1 = adyacente)', () => {
    expect(countNearby(allies, { distance: 1 })).toBe(1);
    expect(countNearby(allies, { distance: 2 })).toBe(2);
    expect(countNearby(allies, { distance: 3 })).toBe(3);
    expect(countNearby(undefined, { distance: 3 })).toBe(0);
  });

  it('filtra por movimiento y por familia de arma; sin el dato, no cuenta', () => {
    expect(countNearby(allies, { distance: 9, moveTypes: ['cavalry', 'flying'] })).toBe(2);
    expect(countNearby(allies, { distance: 9, families: ['tome'] })).toBe(1);
  });
});

describe('condiciones de situación', () => {
  const c = ctx({
    unit: view({ situation: { allies: [{ distance: 1 }, { distance: 2 }], foes: [{ distance: 3 }], isCaptain: true } }),
    foe: view({ situation: { allies: [{ distance: 2, moveType: 'armored' }] } }),
    turn: 3,
  });

  it('aliados y rivales cercanos, de la unidad o del rival', () => {
    expect(check({ type: 'allies-within', distance: 1, op: '>=', count: 1 }, c)).toBe(true);
    expect(check({ type: 'allies-within', distance: 2, op: '>=', count: 2 }, c)).toBe(true);
    expect(check({ type: 'allies-within', distance: 2, op: '>=', count: 3 }, c)).toBe(false);
    expect(check({ type: 'allies-within', distance: 2, op: '=', count: 0 }, ctx())).toBe(true);
    expect(check({ type: 'foes-within', distance: 3, op: '>=', count: 1 }, c)).toBe(true);
    expect(check({ type: 'foes-within', distance: 2, op: '>=', count: 1 }, c)).toBe(false);
    expect(check({ type: 'allies-within', who: 'foe', distance: 2, op: '>=', count: 1, moveTypes: ['armored'] }, c)).toBe(
      true,
    );
  });

  it('turno (por defecto, 1) y capitán', () => {
    expect(check({ type: 'turn', op: '>=', value: 3 }, c)).toBe(true);
    expect(check({ type: 'turn', op: '=', value: 1 }, ctx())).toBe(true);
    expect(check({ type: 'is-captain' }, c)).toBe(true);
    expect(check({ type: 'is-captain', who: 'foe' }, c)).toBe(false);
  });

  it('estados: uno concreto o cualquier efecto Bonus/Penalty (incluye bonus/penalizaciones de stats)', () => {
    const withStatus = ctx({ unit: view({ statuses: [{ id: 'guard', kind: 'penalty' }] }) });
    expect(check({ type: 'has-status', status: 'guard' }, withStatus)).toBe(true);
    expect(check({ type: 'has-status', status: 'panic' }, withStatus)).toBe(false);
    expect(check({ type: 'has-status', kind: 'penalty' }, withStatus)).toBe(true);
    expect(check({ type: 'has-status', kind: 'bonus' }, withStatus)).toBe(false);
    expect(check({ type: 'has-status', who: 'foe', kind: 'bonus' }, ctx({ foe: view({ bonuses: { atk: 6 } }) }))).toBe(true);
    expect(check({ type: 'has-status', kind: 'penalty' }, ctx({ unit: view({ penalties: { atk: 0 } }) }))).toBe(false);
  });
});

describe('estados en resolveSkills', () => {
  it('los bloques de un estado se aplican como los de una skill y se listan aparte', () => {
    const r = resolveSkills(side('red-sword', { statuses: [status('dark-emblem')] }), side('blue-lance'));
    expect(r.attacker.stats).toEqual({ atk: 45, spd: 35, def: 25, res: 25 });
    expect(r.attacker.activeStatuses).toEqual(['dark-emblem']);
    expect(r.attacker.activeSkills).toEqual([]);
  });

  it('Guard: carga −1 en los golpes que da y en los que recibe', () => {
    const r = resolveSkills(side('red-sword', { statuses: [status('guard')] }), side('blue-lance'));
    expect(r.attacker.specialChargeOnAttack).toBe(-1);
    expect(r.attacker.specialChargeWhenAttacked).toBe(-1);
    expect(r.defender.specialChargeOnAttack).toBe(0);
  });

  it('Guard y Special Cooldown Charge +1 se anulan (como sus skills)', () => {
    const r = resolveSkills(
      side('red-sword', { statuses: [status('guard'), status('special-cooldown-charge-plus-1')] }),
      side('blue-lance'),
    );
    expect(r.attacker.specialChargeOnAttack).toBe(0);
  });

  it('Vantage y Desperation dependen de quién inicia', () => {
    const vantage = [status('vantage')];
    expect(resolveSkills(side('red-sword'), side('blue-lance', { statuses: vantage })).defender.vantage).toBe(true);
    expect(resolveSkills(side('red-sword', { statuses: vantage }), side('blue-lance')).attacker.vantage).toBe(false);
    const desperation = [status('desperation')];
    expect(resolveSkills(side('red-sword', { statuses: desperation }), side('blue-lance')).attacker.desperation).toBe(true);
  });

  it('Anathema baja Spd/Def/Res 4 al rival del combate', () => {
    const r = resolveSkills(side('red-sword'), side('blue-lance', { statuses: [status('anathema')] }));
    expect(r.attacker.stats).toEqual({ atk: 40, spd: 26, def: 16, res: 16 });
  });

  it('Anathema también actúa en los combates de los aliados, a 3 casillas o menos del rival', () => {
    const ally = (foeDistance: number) => ({ allies: [{ distance: 2, foeDistance, statuses: ['anathema'], auraStatuses: [status('anathema')] }] });
    const spd = (foeDistance: number) => resolveSkills(side('red-sword'), side('blue-lance', { situation: ally(foeDistance) })).attacker.stats.spd;
    expect([spd(3), spd(4)]).toEqual([26, 30]);
  });

  it('Paranoia: Atk +5 con HP ≤ 99 % y doble antes del contraataque si inicia', () => {
    const paranoia = [status('paranoia')];
    const hurt = resolveSkills(side('red-sword', { statuses: paranoia, hp: 39 }), side('blue-lance'));
    expect(hurt.attacker.stats.atk).toBe(45);
    expect(hurt.attacker.desperation).toBe(true);
    const full = resolveSkills(side('red-sword', { statuses: paranoia }), side('blue-lance'));
    expect(full.attacker.stats.atk).toBe(40);
    expect(full.attacker.desperation).toBe(false);
  });

  it('las skills leen la situación, los estados y el turno', () => {
    const rally = custom('test-captain-turn', [
      {
        when: 'during-combat',
        if: {
          type: 'all',
          of: [
            { type: 'is-captain' },
            { type: 'allies-within', distance: 2, op: '>=', count: 1 },
            { type: 'has-status', who: 'foe', status: 'guard' },
            { type: 'turn', op: '<=', value: 2 },
          ],
        },
        then: [{ type: 'stat-boost', stats: { atk: 3 } }],
      },
    ]);
    const me = side('red-sword', { skills: [rally], situation: { isCaptain: true, allies: [{ distance: 2 }] } });
    const foe = side('blue-lance', { statuses: [status('guard')] });
    expect(resolveSkills(me, foe, { turn: 2 }).attacker.stats.atk).toBe(43);
    expect(resolveSkills(me, foe, { turn: 3 }).attacker.stats.atk).toBe(40);
    expect(resolveSkills(me, side('blue-lance'), { turn: 1 }).attacker.stats.atk).toBe(40);
  });
});
