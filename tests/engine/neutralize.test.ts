/**
 * Neutralizar bonus y penalizaciones, Panic / Null Panic y
 * Null Follow-Up (docs/mecanicas/estados.md §5). Ejemplos de la tabla
 * "Bonuses and penalties" de la página "Skill interaction" de la wiki y de las
 * notas de Panic, Null Panic y Null Follow-Up.
 */
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { runBattle } from '../../src/engine/battle';
import type { CombatStats } from '../../src/engine/combat/simulate';
import { panicOutsideCombat, resolveSkills, type SkillSide } from '../../src/engine/skills/resolve';
import type { StatusData, WeaponTypeId } from '../../src/engine/types';
import { weaponTypeInfo } from '../../src/engine/weapons';
import { ALFONSE, TEST_AXE, TEST_KNIGHT, fighter, skill } from './fixtures';

const { statusesById } = loadGameData();
const status = (id: string): StatusData => {
  const s = statusesById.get(id);
  if (!s) throw new Error(`estado desconocido ${id}`);
  return s;
};

const BASE: CombatStats = { atk: 40, spd: 30, def: 20, res: 20 };

/**
 * Lado con bonus/penalizaciones ya sumados a los stats de antes del combate
 * (como hace runBattle), y con Panic ya aplicado si los estados lo dan.
 */
function side(weaponType: WeaponTypeId, overrides: Partial<SkillSide> = {}): SkillSide {
  const bonuses = overrides.bonuses ?? {};
  const penalties = overrides.penalties ?? {};
  const panic = panicOutsideCombat(overrides.statuses);
  const stat = (k: keyof CombatStats) => BASE[k] + (panic ? -1 : 1) * (bonuses[k] ?? 0) - (penalties[k] ?? 0);
  const stats = { atk: stat('atk'), spd: stat('spd'), def: stat('def'), res: stat('res') };
  return {
    skills: [],
    weapon: weaponTypeInfo(weaponType),
    range: 1,
    hp: 40,
    maxHp: 40,
    stats,
    startStats: stats,
    panicApplied: panic,
    ...overrides,
  };
}

describe('neutralizar bonus (Lull, Neutralize Bonuses)', () => {
  it('Lull Atk/Spd 3: −3 y además se quitan los bonus de Atk/Spd del rival (no los de Def/Res)', () => {
    const foe = side('blue-lance', { bonuses: { atk: 6, spd: 6, def: 4 } });
    const r = resolveSkills(side('red-sword', { skills: [skill('lull-atk-spd-3')] }), foe);
    expect(r.defender.stats).toEqual({ atk: 40 - 3, spd: 30 - 3, def: 24, res: 20 });
    expect(r.defender.neutralizedBonuses).toEqual(['atk', 'spd']);
  });

  it('el estado Neutralize Bonuses quita todos los bonus del rival', () => {
    const r = resolveSkills(
      side('red-sword', { statuses: [status('neutralize-bonuses')] }),
      side('blue-lance', { bonuses: { atk: 6, res: 5 } }),
    );
    expect(r.defender.stats).toEqual(BASE);
  });

  it('no toca los bonus de combate (Death Blow) ni las penalizaciones del rival', () => {
    const r = resolveSkills(
      side('red-sword', { skills: [skill('lull-atk-spd-3')] }),
      side('blue-lance', { skills: [skill('fierce-stance-3')], penalties: { atk: 4 } }),
    );
    // Fierce Stance 3: Atk +6 al ser atacado; −3 de Lull; −4 de la penalización.
    expect(r.defender.stats.atk).toBe(40 + 6 - 3 - 4);
  });

  it('con Panic, la neutralización de bonus no hace nada (wiki: actúa sobre bonus sin invertir)', () => {
    const foe = side('blue-lance', { bonuses: { atk: 6 }, statuses: [status('panic')] });
    expect(foe.stats.atk).toBe(34);
    const r = resolveSkills(side('red-sword', { skills: [skill('lull-atk-spd-3')] }), foe);
    expect(r.defender.stats.atk).toBe(34 - 3);
    expect(r.defender.neutralizedBonuses).toEqual([]);
    expect(r.defender.panic).toBe(true);
  });
});

describe('neutralizar penalizaciones', () => {
  it('el estado Neutralize Penalties devuelve en combate lo que quitan las penalizaciones', () => {
    const r = resolveSkills(
      side('red-sword', { penalties: { spd: 5, def: 3 }, statuses: [status('neutralize-penalties')] }),
      side('blue-lance'),
    );
    expect(r.attacker.stats).toEqual(BASE);
    expect(r.attacker.neutralizedPenalties).toEqual(['atk', 'spd', 'def', 'res']);
  });

  it('devuelve también los bonus invertidos por Panic (Light and Dark II)', () => {
    const r = resolveSkills(
      side('red-sword', { bonuses: { atk: 6 }, penalties: { atk: 2 }, statuses: [status('panic'), status('neutralize-penalties')] }),
      side('blue-lance'),
    );
    expect(r.attacker.stats.atk).toBe(40);
  });
});

describe('Panic y Null Panic', () => {
  it('Panic: los stats de antes del combate son visible − bonus − penalización (las dos a la vez)', () => {
    const r = runBattle(
      fighter(ALFONSE, ['killing-edge-plus'], { bonuses: { atk: 6 }, penalties: { atk: 3 }, statuses: [status('panic')] }),
      fighter(TEST_KNIGHT, [TEST_AXE]),
    );
    expect(r.attacker.visibleStats.atk).toBe(46);
    expect(r.attacker.statsBeforeCombat.atk).toBe(46 - 6 - 3);
    expect(r.attacker.combatStats.atk).toBe(37);
    expect(r.attacker.skills.panic).toBe(true);
  });

  it('Null Panic: Panic no invierte nada, pero el estado sigue contando como efecto Penalty', () => {
    const statuses = [status('panic'), status('null-panic')];
    expect(panicOutsideCombat(statuses)).toBe(false);
    const r = resolveSkills(
      side('red-sword', {
        bonuses: { atk: 6 },
        statuses: [...statuses, status('atk-shackle')],
      }),
      side('blue-lance'),
    );
    // Bonus +6 sin invertir; Atk Shackle cuenta Panic y el propio Shackle: −(4 + 2).
    expect(r.attacker.stats.atk).toBe(40 + 6 - 6);
    expect(r.attacker.panic).toBe(false);
  });

  it('una skill que neutraliza Panic en combate devuelve el bonus (de −6 a +6)', () => {
    const nullPanicSkill = {
      id: 'test-null-panic',
      name: 'test',
      wikiPage: '(ficticio)',
      slot: 'b' as const,
      exclusive: false,
      effects: [{ when: 'during-combat' as const, then: [{ type: 'neutralize-status' as const, status: 'panic' as const }] }],
    };
    const r = resolveSkills(
      side('red-sword', { bonuses: { atk: 6 }, statuses: [status('panic')], skills: [nullPanicSkill] }),
      side('blue-lance'),
    );
    expect(r.attacker.stats.atk).toBe(46);
  });
});

describe('valores calculados con bonus neutralizados (Bonus Doubler)', () => {
  it('Bonus Doubler 3 suma otra vez cada bonus', () => {
    const r = resolveSkills(side('red-sword', { skills: [skill('bonus-doubler-3')], bonuses: { atk: 6, spd: 4 } }), side('blue-lance'));
    expect(r.attacker.stats).toEqual({ atk: 40 + 12, spd: 30 + 8, def: 20, res: 20 });
  });

  it('contra Lull Atk/Spd, Bonus Doubler no ve los bonus neutralizados (wiki: Dull Close contra Bonus Doubler)', () => {
    const r = resolveSkills(
      side('red-sword', { skills: [skill('bonus-doubler-3')], bonuses: { atk: 6, def: 4 } }),
      side('blue-lance', { skills: [skill('lull-atk-spd-3')] }),
    );
    expect(r.attacker.stats).toEqual({ atk: 40 - 3, spd: 30 - 3, def: 20 + 8, res: 20 });
  });

  it('con Panic, Bonus Doubler no da nada', () => {
    const r = resolveSkills(
      side('red-sword', { statuses: [status('panic'), status('bonus-doubler')], bonuses: { atk: 6 } }),
      side('blue-lance'),
    );
    expect(r.attacker.stats.atk).toBe(34);
  });
});

describe('Null Follow-Up', () => {
  it('Null Follow-Up 3 contra Swordbreaker: se anulan el doble garantizado del rival y lo que impide el propio', () => {
    const r = resolveSkills(
      side('red-sword', { skills: [skill('null-follow-up-3')] }),
      side('blue-lance', { skills: [skill('swordbreaker-3')] }),
    );
    expect(r.defender.guaranteedFollowUps).toBe(0);
    expect(r.attacker.preventedFollowUps).toBe(0);
    expect(r.attacker.followUpNeutralized).toEqual({ guarantee: false, prevent: true });
    expect(r.defender.followUpNeutralized).toEqual({ guarantee: true, prevent: false });
  });

  it('también anula lo que la propia unidad se impide (Windsweep, según la nota de la wiki)', () => {
    const r = resolveSkills(side('red-sword', { skills: [skill('windsweep-3'), skill('null-follow-up-3')] }), side('blue-lance'));
    expect(r.attacker.preventedFollowUps).toBe(0);
  });

  it('no anula lo que garantiza el doble propio ni lo que impide el del rival', () => {
    const r = resolveSkills(
      side('red-sword', { skills: [skill('null-follow-up-3'), skill('lancebreaker-3')] }),
      side('blue-lance'),
    );
    expect(r.attacker.guaranteedFollowUps).toBe(1);
    expect(r.defender.preventedFollowUps).toBe(1);
  });

  it('el estado Null Follow-Up solo actúa si la Spd en combate es mayor que la del rival', () => {
    const run = (spd: number) =>
      resolveSkills(
        side('red-sword', { statuses: [status('null-follow-up')], stats: { ...BASE, spd } }),
        side('blue-lance', { skills: [skill('swordbreaker-3')] }),
      );
    expect(run(31).defender.guaranteedFollowUps).toBe(0);
    expect(run(30).defender.guaranteedFollowUps).toBe(1);
  });
});

describe('los stats no bajan de 0', () => {
  it('ni por penalizaciones visibles ni por penalizaciones de combate', () => {
    const r = runBattle(fighter(ALFONSE, ['killing-edge-plus'], { penalties: { res: 30 } }), fighter(TEST_KNIGHT, [TEST_AXE]));
    expect(r.attacker.statsBeforeCombat.res).toBe(0);
    const r2 = resolveSkills(side('red-sword', { stats: { ...BASE, spd: 2 } }), side('blue-lance', { skills: [skill('lull-atk-spd-3')] }));
    expect(r2.attacker.stats.spd).toBe(0);
  });
});
