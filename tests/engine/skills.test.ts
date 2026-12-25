import { describe, expect, it } from 'vitest';
import type { CombatStats } from '../../src/engine/combat/simulate';
import { evaluateCondition, hpPercent, type ConditionContext } from '../../src/engine/skills/conditions';
import { resolveSkills, type SkillSide } from '../../src/engine/skills/resolve';
import type {
  PassiveSkillData,
  SkillCondition,
  SkillData,
  SkillEffectBlock,
  WeaponRange,
  WeaponTypeId,
} from '../../src/engine/types';
import { weaponTypeInfo } from '../../src/engine/weapons';
import { TEST_AXE, skill } from './fixtures';

// ── Helpers ──────────────────────────────────────────────────────────────

const STATS: CombatStats = { atk: 40, spd: 30, def: 20, res: 20 };

function view(weaponType: WeaponTypeId, overrides: Partial<ConditionContext['unit']> = {}): ConditionContext['unit'] {
  return { weapon: weaponTypeInfo(weaponType), range: 1, hp: 40, maxHp: 40, stats: STATS, ...overrides };
}

function ctx(overrides: Partial<ConditionContext> = {}): ConditionContext {
  return { unit: view('red-sword'), foe: view('blue-lance'), unitInitiates: true, ...overrides };
}

function side(
  weaponType: WeaponTypeId,
  skills: readonly SkillData[],
  overrides: Partial<Omit<SkillSide, 'weapon' | 'skills'>> = {},
): SkillSide {
  const range: WeaponRange = weaponTypeInfo(weaponType).family === 'tome' ? 2 : 1;
  return { skills, weapon: weaponTypeInfo(weaponType), range, hp: 40, maxHp: 40, stats: STATS, ...overrides };
}

/** Skill ficticia para probar el sistema. */
function custom(id: string, slot: PassiveSkillData['slot'], effects: readonly SkillEffectBlock[]): SkillData {
  return { id, name: id, wikiPage: '(ficticio)', slot, exclusive: false, effects };
}

function customWeapon(id: string, effects: readonly SkillEffectBlock[]): SkillData {
  return { ...TEST_AXE, id, canUseWeapon: undefined, effects };
}

// ── Condiciones ──────────────────────────────────────────────────────────

describe('hpPercent: umbrales de HP sin redondear', () => {
  it('con 41 HP máximos, "HP ≥ 50 %" pide 21 HP (20,5 no se redondea)', () => {
    expect(hpPercent(21, 41, '>=', 50)).toBe(true);
    expect(hpPercent(20, 41, '>=', 50)).toBe(false);
  });

  it('con 43 HP máximos, "HP ≤ 75 %" llega hasta 32 HP (75 % = 32,25)', () => {
    expect(hpPercent(32, 43, '<=', 75)).toBe(true);
    expect(hpPercent(33, 43, '<=', 75)).toBe(false);
  });

  it('justo en el umbral cuenta para ≥ y ≤, no para > ni <', () => {
    expect(hpPercent(20, 40, '>=', 50)).toBe(true);
    expect(hpPercent(20, 40, '<=', 50)).toBe(true);
    expect(hpPercent(20, 40, '>', 50)).toBe(false);
    expect(hpPercent(20, 40, '<', 50)).toBe(false);
    expect(hpPercent(20, 40, '=', 50)).toBe(true);
  });
});

describe('evaluateCondition', () => {
  it('quién inicia el combate', () => {
    expect(evaluateCondition({ type: 'unit-initiates' }, ctx())).toBe(true);
    expect(evaluateCondition({ type: 'foe-initiates' }, ctx())).toBe(false);
    expect(evaluateCondition({ type: 'foe-initiates' }, ctx({ unitInitiates: false }))).toBe(true);
  });

  it('HP de la unidad y del rival', () => {
    const c = ctx({ unit: view('red-sword', { hp: 30 }), foe: view('blue-lance', { hp: 10 }) });
    expect(evaluateCondition({ type: 'unit-hp', op: '>=', percent: 75 }, c)).toBe(true);
    expect(evaluateCondition({ type: 'unit-hp', op: '>=', percent: 76 }, c)).toBe(false);
    expect(evaluateCondition({ type: 'foe-hp', op: '<=', percent: 25 }, c)).toBe(true);
  });

  it('arma del rival: familia, color, tipo de daño y alcance', () => {
    const c = ctx({ foe: view('green-tome', { range: 2 }) });
    expect(evaluateCondition({ type: 'foe-weapon', families: ['tome'] }, c)).toBe(true);
    expect(evaluateCondition({ type: 'foe-weapon', families: ['sword', 'lance'] }, c)).toBe(false);
    expect(evaluateCondition({ type: 'foe-weapon', colors: ['green'] }, c)).toBe(true);
    expect(evaluateCondition({ type: 'foe-weapon', damage: 'magical' }, c)).toBe(true);
    expect(evaluateCondition({ type: 'foe-weapon', damage: 'physical' }, c)).toBe(false);
    expect(evaluateCondition({ type: 'foe-weapon', range: 2 }, c)).toBe(true);
    // Todos los campos tienen que encajar.
    expect(evaluateCondition({ type: 'foe-weapon', families: ['tome'], colors: ['red'] }, c)).toBe(false);
  });

  it('comparación de stats, con otro stat del rival y con margen', () => {
    const c = ctx({
      unit: view('red-sword', { stats: { atk: 50, spd: 30, def: 20, res: 25 } }),
      foe: view('blue-lance', { stats: { atk: 45, spd: 28, def: 30, res: 20 } }),
    });
    expect(evaluateCondition({ type: 'stat-compare', stat: 'atk', op: '>' }, c)).toBe(true);
    expect(evaluateCondition({ type: 'stat-compare', stat: 'atk', op: '>', plus: 5 }, c)).toBe(false);
    expect(evaluateCondition({ type: 'stat-compare', stat: 'atk', op: '>=', plus: 5 }, c)).toBe(true);
    expect(evaluateCondition({ type: 'stat-compare', stat: 'res', op: '>', foeStat: 'def' }, c)).toBe(false);
    expect(evaluateCondition({ type: 'stat-compare', stat: 'spd', op: '<' }, c)).toBe(false);
  });

  it('HP de la unidad contra HP del rival (Fire Boost)', () => {
    const c = (unitHp: number, foeHp: number) => ctx({ unit: view('red-sword', { hp: unitHp }), foe: view('blue-lance', { hp: foeHp, maxHp: 60 }) });
    expect(evaluateCondition({ type: 'hp-compare', op: '>=', plus: 3 }, c(40, 37))).toBe(true);
    expect(evaluateCondition({ type: 'hp-compare', op: '>=', plus: 3 }, c(40, 38))).toBe(false);
    expect(evaluateCondition({ type: 'hp-compare', op: '>' }, c(40, 39))).toBe(true);
  });

  it('all, any y not', () => {
    const yes: SkillCondition = { type: 'unit-initiates' };
    const no: SkillCondition = { type: 'foe-initiates' };
    expect(evaluateCondition({ type: 'all', of: [yes, yes] }, ctx())).toBe(true);
    expect(evaluateCondition({ type: 'all', of: [yes, no] }, ctx())).toBe(false);
    expect(evaluateCondition({ type: 'any', of: [no, yes] }, ctx())).toBe(true);
    expect(evaluateCondition({ type: 'any', of: [no, no] }, ctx())).toBe(false);
    expect(evaluateCondition({ type: 'not', condition: no }, ctx())).toBe(true);
  });
});

// ── Resolución ───────────────────────────────────────────────────────────

describe('resolveSkills', () => {
  it('sin skills, los stats de combate son los de antes del combate', () => {
    const r = resolveSkills(side('red-sword', []), side('blue-lance', []));
    expect(r.attacker.stats).toEqual(STATS);
    expect(r.defender.stats).toEqual(STATS);
    expect(r.attacker.activeSkills).toEqual([]);
  });

  it('Death Blow 3 solo da Atk +6 a quien inicia', () => {
    const db = skill('death-blow-3');
    const asAttacker = resolveSkills(side('red-sword', [db]), side('blue-lance', []));
    expect(asAttacker.attacker.stats.atk).toBe(46);
    expect(asAttacker.attacker.activeSkills).toEqual(['death-blow-3']);
    const asDefender = resolveSkills(side('red-sword', []), side('blue-lance', [db]));
    expect(asDefender.defender.stats.atk).toBe(40);
    expect(asDefender.defender.activeSkills).toEqual([]);
  });

  it('las penalizaciones de combate bajan los stats del rival y se suman con los bonus', () => {
    const boost = custom('test-boost', 'a', [{ when: 'during-combat', then: [{ type: 'stat-boost', stats: { atk: 5 } }] }]);
    const hex = custom('test-hex', 'c', [
      { when: 'during-combat', then: [{ type: 'foe-stat-penalty', stats: { atk: 3, def: 4 } }] },
    ]);
    const r = resolveSkills(side('red-sword', [boost]), side('blue-lance', [hex]));
    expect(r.attacker.stats).toEqual({ atk: 42, spd: 30, def: 16, res: 20 });
  });

  it('los bloques de stats van por orden de ranura, aunque la lista venga desordenada', () => {
    // El arma da Atk +10 (40 → 50); la A pide Atk > Atk del rival (45).
    const weapon = customWeapon('test-weapon', [
      { when: 'during-combat', then: [{ type: 'stat-boost', stats: { atk: 10 } }] },
    ]);
    const a = custom('test-a', 'a', [
      {
        when: 'during-combat',
        if: { type: 'stat-compare', stat: 'atk', op: '>' },
        then: [{ type: 'stat-boost', stats: { spd: 5 } }],
      },
    ]);
    const foe = side('blue-lance', [], { stats: { ...STATS, atk: 45 } });
    const r = resolveSkills(side('green-axe', [a, weapon]), foe);
    expect(r.attacker.stats).toEqual({ atk: 50, spd: 35, def: 20, res: 20 });
  });

  it('los bloques de stats del atacante van antes que los del defensor', () => {
    const boost = custom('test-boost', 'a', [{ when: 'during-combat', then: [{ type: 'stat-boost', stats: { atk: 10 } }] }]);
    const conditional = custom('test-cond', 'a', [
      {
        when: 'during-combat',
        if: { type: 'stat-compare', stat: 'atk', op: '>' },
        then: [{ type: 'stat-boost', stats: { def: 5 } }],
      },
    ]);
    // El defensor (45) compara con el Atk del atacante ya subido (40 + 10).
    const r = resolveSkills(side('red-sword', [boost]), side('blue-lance', [conditional], { stats: { ...STATS, atk: 45 } }));
    expect(r.defender.stats.def).toBe(20);
    expect(r.defender.activeSkills).toEqual([]);
  });

  it('Heavy Blade compara con los stats ya finales (después de los bonus del rival)', () => {
    const hb = skill('heavy-blade-3');
    const foeBoost = custom('test-boost', 'a', [
      { when: 'during-combat', then: [{ type: 'stat-boost', stats: { atk: 10 } }] },
    ]);
    // 49 > 46: se activa. 49 < 46 + 10: no.
    const without = resolveSkills(side('red-sword', [hb], { stats: { ...STATS, atk: 49 } }), side('blue-lance', [], { stats: { ...STATS, atk: 46 } }));
    expect(without.attacker.specialChargeOnAttack).toBe(1);
    const withBoost = resolveSkills(
      side('red-sword', [hb], { stats: { ...STATS, atk: 49 } }),
      side('blue-lance', [foeBoost], { stats: { ...STATS, atk: 46 } }),
    );
    expect(withBoost.attacker.specialChargeOnAttack).toBe(0);
  });

  it('Heavy Blade pide Atk estrictamente mayor', () => {
    const r = resolveSkills(side('red-sword', [skill('heavy-blade-3')]), side('blue-lance', []));
    expect(r.attacker.specialChargeOnAttack).toBe(0);
  });

  it('cargas de Special: los +1 y los −1 se anulan, y un efecto sobre el rival cuenta en sus golpes', () => {
    // Guard ficticio: −1 a la carga del rival en todos los golpes.
    const guard = custom('test-guard', 'b', [
      { when: 'during-combat', then: [{ type: 'special-charge', target: 'foe', amount: -1, on: 'all-attacks' }] },
    ]);
    const plain = resolveSkills(side('red-sword', [guard]), side('blue-lance', []));
    expect(plain.defender.specialChargeOnAttack).toBe(-1);
    expect(plain.defender.specialChargeWhenAttacked).toBe(-1);
    expect(plain.attacker.specialChargeOnAttack).toBe(0);

    const hb = skill('heavy-blade-3');
    const r = resolveSkills(side('red-sword', [guard]), side('blue-lance', [hb], { stats: { ...STATS, atk: 50 } }));
    expect(r.defender.specialChargeOnAttack).toBe(0);
    expect(r.defender.specialChargeWhenAttacked).toBe(-1);
  });

  it('una carga "en los golpes del rival" para la unidad cuenta cuando la golpean', () => {
    const s = custom('test-charge', 'b', [
      { when: 'during-combat', then: [{ type: 'special-charge', target: 'unit', amount: 1, on: 'foe-attacks' }] },
    ]);
    const r = resolveSkills(side('red-sword', [s]), side('blue-lance', []));
    expect(r.attacker.specialChargeWhenAttacked).toBe(1);
    expect(r.attacker.specialChargeOnAttack).toBe(0);
  });

  it('dobles: garantizar e impedir se cuentan por separado para cada unidad', () => {
    const sb = skill('swordbreaker-3');
    const r = resolveSkills(side('red-sword', []), side('blue-lance', [sb]));
    expect(r.defender.guaranteedFollowUps).toBe(1);
    expect(r.attacker.preventedFollowUps).toBe(1);
    expect(r.defender.preventedFollowUps).toBe(0);

    const wf = resolveSkills(side('red-sword', []), side('blue-lance', [skill('wary-fighter-3')]));
    expect(wf.attacker.preventedFollowUps).toBe(1);
    expect(wf.defender.preventedFollowUps).toBe(1);
  });

  it.each([
    ['swordbreaker-3', 'red-sword', true],
    ['swordbreaker-3', 'green-axe', false],
    ['lancebreaker-3', 'blue-lance', true],
    ['lancebreaker-3', 'red-sword', false],
    ['axebreaker-3', 'green-axe', true],
    ['axebreaker-3', 'blue-lance', false],
    ['bowbreaker-3', 'colorless-bow', true],
    ['bowbreaker-3', 'red-bow', false],
    ['daggerbreaker-3', 'colorless-dagger', true],
    ['daggerbreaker-3', 'blue-dagger', false],
    ['r-tomebreaker-3', 'red-tome', true],
    ['r-tomebreaker-3', 'blue-tome', false],
    ['b-tomebreaker-3', 'blue-tome', true],
    ['b-tomebreaker-3', 'green-tome', false],
    ['g-tomebreaker-3', 'green-tome', true],
    ['g-tomebreaker-3', 'colorless-tome', false],
  ] as const)('%s contra %s: %s', (id, foeWeapon, active) => {
    const r = resolveSkills(side(foeWeapon, []), side('colorless-tome', [skill(id)]));
    expect(r.defender.guaranteedFollowUps).toBe(active ? 1 : 0);
    expect(r.attacker.preventedFollowUps).toBe(active ? 1 : 0);
  });

  it('impedir el contraataque propio (Firesweep) y daño extra con el Special (Wo Dao+)', () => {
    const r = resolveSkills(side('red-bow', [skill('firesweep-bow-plus')]), side('red-sword', [skill('wo-dao-plus')]));
    expect(r.attacker.counterPrevented).toBe(true);
    expect(r.defender.counterPrevented).toBe(true);
    expect(r.defender.damage.boosts).toEqual([{ on: 'attacker-special', amount: 1000 }]);
  });

  it('Swordbreaker no se activa contra otras armas ni con menos del 50 % de HP', () => {
    const sb = skill('swordbreaker-3');
    expect(resolveSkills(side('green-axe', []), side('blue-lance', [sb])).defender.guaranteedFollowUps).toBe(0);
    expect(resolveSkills(side('red-sword', []), side('blue-lance', [sb], { hp: 19 })).defender.guaranteedFollowUps).toBe(0);
    expect(resolveSkills(side('red-sword', []), side('blue-lance', [sb], { hp: 20 })).defender.guaranteedFollowUps).toBe(1);
  });

  it('las condiciones de HP leen los HP con que empieza el combate', () => {
    const vantage = skill('vantage-3');
    expect(resolveSkills(side('red-sword', []), side('blue-lance', [vantage], { hp: 30 })).defender.vantage).toBe(true);
    expect(resolveSkills(side('red-sword', []), side('blue-lance', [vantage], { hp: 31 })).defender.vantage).toBe(false);
    // Vantage solo sirve si el rival inicia.
    expect(resolveSkills(side('red-sword', [vantage], { hp: 10 }), side('blue-lance', [])).attacker.vantage).toBe(false);
  });

  it('otros efectos de combate', () => {
    const s = custom('test-misc', 'a', [
      {
        when: 'during-combat',
        then: [
          { type: 'prevent-counter', target: 'foe' },
          { type: 'attacks-twice' },
          { type: 'damage-reduction', percent: 30 },
          { type: 'damage-boost', amount: 7 },
          { type: 'cancel-affinity', level: 2 },
          { type: 'staff-full-damage' },
        ],
      },
    ]);
    const r = resolveSkills(side('red-sword', [s, skill('triangle-adept-3')]), side('blue-lance', []));
    expect(r.defender.counterPrevented).toBe(true);
    expect(r.attacker.attacksTwice).toBe(true);
    expect(r.attacker.damage.percentReductions).toEqual([{ on: 'all', percent: 30 }]);
    expect(r.attacker.damage.boosts).toEqual([{ on: 'all', amount: 700 }]);
    expect(r.attacker.cancelAffinity).toBe(2);
    expect(r.attacker.staffFullDamage).toBe(true);
    expect(r.attacker.triangleAffinity).toBe(20);
  });

  it('los efectos de después del combate se guardan si su condición se cumple al empezar', () => {
    const ps = skill('poison-strike-3');
    const fury = skill('fury-3');
    const r = resolveSkills(side('red-sword', [ps, fury]), side('blue-lance', [ps]));
    expect(r.attacker.afterCombat).toEqual([
      { type: 'damage', target: 'unit', amount: 6 },
      { type: 'damage', target: 'foe', amount: 10 },
    ]);
    // Poison Strike solo si la unidad inicia.
    expect(r.defender.afterCombat).toEqual([]);
  });
});
