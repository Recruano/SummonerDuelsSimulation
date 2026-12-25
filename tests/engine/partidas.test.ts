/**
 * Reglas que se confirmaron o se corrigieron comparando con el juego.
 * Reglas: docs/mecanicas/combate.md y estados.md.
 */
import { describe, expect, it } from 'vitest';
import { canCounterattack, counterRangesAt } from '../../src/engine/combat/order';
import { runBattle } from '../../src/engine/battle';
import { reducedPercent } from '../../src/engine/damage';
import { resolveSkills } from '../../src/engine/skills/resolve';
import { NO_TRIANGLE_SKILLS, triangleEffect } from '../../src/engine/triangle';
import type { NearbyUnit, SkillData, SkillEffectBlock, WeaponSkillData } from '../../src/engine/types';
import { ALFONSE, OPHELIA, TEST_ARCHER, TEST_AXE, TEST_BREATH, TEST_KNIGHT, NOWI, fighter, neutralBuild } from './fixtures';
import { STATS, changes, side, st } from './skill-check';

const custom = (effects: readonly SkillEffectBlock[]): SkillData => ({
  id: 'test-skill', name: 'Test', wikiPage: '(ficticio)', slot: 'b', exclusive: false, effects,
});
const TEST_BOW: WeaponSkillData = {
  ...TEST_AXE, id: 'test-bow', name: 'Test Bow', canUseWeapon: ['colorless-bow'], might: 12, range: 2, statModifiers: { atk: 12 },
};

describe('Ally Support en combate', () => {
  const partner = (extra: Partial<NearbyUnit>): NearbyUnit => ({ distance: 1, partner: true, ...extra });
  const gain = (p: NearbyUnit, noSupport = false, skills: readonly SkillData[] = []) => {
    const build = { ...neutralBuild(ALFONSE), ...(noSupport && { noSupport }) };
    const plain = runBattle(fighter(ALFONSE, ['killing-edge-plus'], { build }), fighter(TEST_KNIGHT, [TEST_AXE]));
    const r = runBattle(fighter(ALFONSE, ['killing-edge-plus', ...skills], { build, situation: { allies: [p] } }), fighter(TEST_KNIGHT, [TEST_AXE]));
    // No está en la ficha: solo cuenta en el combate.
    expect(r.attacker.statsBeforeCombat).toEqual(plain.attacker.statsBeforeCombat);
    return (['atk', 'spd', 'def', 'res'] as const).map((k) => r.attacker.combatStats[k] - plain.attacker.combatStats[k]);
  };

  it('+2 al lado y +1 a dos casillas, en los stats de cada rango', () => {
    expect(gain(partner({ allySupport: 'C' }))).toEqual([0, 0, 0, 2]);
    expect(gain(partner({ allySupport: 'B' }))).toEqual([0, 0, 2, 2]);
    expect(gain(partner({ allySupport: 'A', distance: 2 }))).toEqual([0, 1, 1, 1]);
    expect(gain(partner({ allySupport: 'S' }))).toEqual([2, 2, 2, 2]);
    expect(gain(partner({ allySupport: 'S', distance: 3 }))).toEqual([0, 0, 0, 0]);
  });

  it('S+ da +2 a cualquier distancia, y el ramo otros +2 en sus dos stats', () => {
    expect(gain(partner({ allySupport: 'S+', distance: 6 }))).toEqual([2, 2, 2, 2]);
    expect(gain(partner({ allySupport: 'S+', distance: 6, bouquet: ['atk', 'spd'] }))).toEqual([4, 4, 2, 2]);
  });

  it('un Entwined sin S+: el ramo se suma a 2 casillas o menos, y más lejos no da nada', () => {
    const at = (distance: number, allySupport: 'C' | 'S') => gain(partner({ allySupport, distance, bouquet: ['atk', 'def'] }));
    expect(at(1, 'S')).toEqual([4, 2, 4, 2]);
    expect(at(2, 'S')).toEqual([3, 1, 3, 1]);
    expect(at(2, 'C')).toEqual([2, 0, 2, 1]);
    expect(at(3, 'S')).toEqual([0, 0, 0, 0]);
  });

  it('con "No Support" no da stats, pero la pareja sigue contando para las skills', () => {
    const withPartner = custom([
      { when: 'during-combat', if: { type: 'allies-within', partner: true, op: '>=', count: 1 }, then: [{ type: 'stat-boost', stats: { atk: 5 } }] },
    ]);
    const p = partner({ allySupport: 'S+', bouquet: ['atk', 'spd'] });
    expect(gain(p, true)).toEqual([0, 0, 0, 0]);
    expect(gain(p, true, [withPartner])).toEqual([5, 0, 0, 0]);
  });
});

describe('lo que ya está en la ficha', () => {
  it('la bendición suma a los stats de la ficha', () => {
    const plain = runBattle(fighter(ALFONSE, ['killing-edge-plus']), fighter(TEST_KNIGHT, [TEST_AXE]));
    const blessed = runBattle(
      fighter(ALFONSE, ['killing-edge-plus'], { build: { ...neutralBuild(ALFONSE), blessingBonus: { hp: 3, spd: 3 } } }),
      fighter(TEST_KNIGHT, [TEST_AXE]),
    );
    const a = plain.attacker.visibleStats;
    expect(blessed.attacker.visibleStats).toEqual({ ...a, hp: a.hp + 3, spd: a.spd + 3 });
  });

  it('el Atk +2 de una bestia transformada no sale como cambio en combate', () => {
    const fang: WeaponSkillData = {
      ...TEST_BREATH,
      id: 'test-fang',
      effects: [{ when: 'during-combat', if: { type: 'flag', flag: 'transformed' }, then: [{ type: 'stat-boost', stats: { atk: 2 } }] }],
    };
    const run = (transformed: boolean) =>
      runBattle(fighter(NOWI, [fang], transformed ? { situation: { flags: ['transformed'] } } : {}), fighter(ALFONSE, ['killing-edge-plus'])).attacker;
    expect(run(true).statsBeforeCombat.atk).toBe(run(false).statsBeforeCombat.atk + 2);
    expect(run(true).combatChanges).toEqual(run(false).combatChanges);
    expect(run(true).combatStats.atk).toBe(run(false).combatStats.atk + 2);
  });
});

describe('Specials de área: Cadenza y Savior', () => {
  const attacker = (flags: ('cadenza')[] = []) =>
    fighter(OPHELIA, ['missiletainn-tome', 'blazing-wind'], { specialCount: 0, situation: { flags } });
  const defender = (flags: ('savior' | 'out-of-area')[] = []) => fighter(ALFONSE, ['killing-edge-plus'], { situation: { flags } });

  it('en Cadenza el Special de área no se activa', () => {
    expect(runBattle(attacker(), defender()).aoeDamage).toBeGreaterThan(0);
    const r = runBattle(attacker(['cadenza']), defender());
    expect(r.aoeDamage).toBeNull();
    expect(r.attacker.specialCountEnd).toBe(0);
  });

  it('quien entra por Savior desde fuera de la zona no recibe el daño de área, pero el Special se gastó', () => {
    const inside = runBattle(attacker(), defender(['savior']));
    const outside = runBattle(attacker(), defender(['savior', 'out-of-area']));
    expect(inside.aoeDamage).toBeGreaterThan(0);
    expect(outside.aoeDamage).toBe(0);
    // Se gastó: el primer golpe ya empieza con el contador en su máximo.
    expect(outside.combat.strikes[0]?.countsBefore.attacker).toBeGreaterThan(0);
    // Llega con más HP: hacen falta más golpes para derrotarlo.
    expect(outside.combat.strikes.length).toBeGreaterThan(inside.combat.strikes.length);
  });
});

describe('contraataque cuando la distancia no es la del arma', () => {
  it('Style de alcance 2: contraatacan los de rango 2 y los acorazados de rango 1', () => {
    const ranges = (defenderArmored: boolean) => counterRangesAt({ attackerRange: 1, distance: 2, cadenza: false, defenderArmored });
    expect(canCounterattack({ attackerRange: 1, defenderRange: 2, counterRanges: ranges(false) })).toBe(true);
    expect(canCounterattack({ attackerRange: 1, defenderRange: 1, counterRanges: ranges(false) })).toBe(false);
    expect(canCounterattack({ attackerRange: 1, defenderRange: 1, counterRanges: ranges(true) })).toBe(true);
    expect(canCounterattack({ attackerRange: 1, defenderRange: 2, counterRanges: ranges(false), counterPrevented: true })).toBe(false);
    // Un Style que alarga un arma de alcance 2: el acorazado de alcance 2 sí contraataca.
    const longer = counterRangesAt({ attackerRange: 2, distance: 3, cadenza: false, defenderArmored: true });
    expect(canCounterattack({ attackerRange: 2, defenderRange: 2, counterRanges: longer })).toBe(true);
    expect(canCounterattack({ attackerRange: 2, defenderRange: 1, counterRanges: longer })).toBe(false);
  });

  it('Cadenza: contraataca quien tiene el alcance del atacante o el de la distancia', () => {
    const counterRanges = counterRangesAt({ attackerRange: 1, distance: 2, cadenza: true, defenderArmored: false });
    expect(canCounterattack({ attackerRange: 1, defenderRange: 1, counterRanges })).toBe(true);
    expect(canCounterattack({ attackerRange: 1, defenderRange: 2, counterRanges })).toBe(true);
    const far = counterRangesAt({ attackerRange: 1, distance: 4, cadenza: true, defenderArmored: false });
    expect(canCounterattack({ attackerRange: 1, defenderRange: 1, counterRanges: far })).toBe(true);
    expect(canCounterattack({ attackerRange: 1, defenderRange: 2, counterRanges: far })).toBe(false);
  });

  it('runBattle lo usa con la distancia del combate', () => {
    const run = (distance?: number) =>
      runBattle(fighter(ALFONSE, ['killing-edge-plus']), fighter(TEST_ARCHER, [TEST_BOW]), distance === undefined ? {} : { distance });
    expect(run().combat.plan.defenderCounterattacks).toBe(false);
    expect(run(2).combat.plan.defenderCounterattacks).toBe(true);
  });
});

describe('triángulo y reducciones', () => {
  it('la ventaja de los tomos raven también vale contra incoloros', () => {
    expect(triangleEffect('red', 'colorless')).toMatchObject({ direction: 0 });
    expect(triangleEffect('red', 'colorless', { ...NO_TRIANGLE_SKILLS, advantage: true })).toEqual({ direction: 1, percent: 20 });
    expect(triangleEffect('colorless', 'blue', NO_TRIANGLE_SKILLS, { ...NO_TRIANGLE_SKILLS, advantage: true }).direction).toBe(-1);
  });

  it('una reducción rebajada varias veces se redondea solo al final', () => {
    expect(reducedPercent(45, [50])).toBe(23);
    // 15 % rebajado un 30 % y a la mitad: 5,25 → 6 (15 → 11 → 6 por pasos).
    expect(reducedPercent(15, [30, 50])).toBe(6);
    // Aquí se nota: 37 % rebajado un 10 % dos veces es 29,97 → 30; por pasos saldría 34 → 31.
    expect(reducedPercent(37, [10, 10])).toBe(30);
  });
});

describe('Panic: los bonus invertidos cuentan como penalización', () => {
  it('Sabotage usa la penalización total de un aliado con Panic', () => {
    const ally: NearbyUnit = { distance: 1, bonuses: { atk: 6 }, penalties: { atk: 7 }, statuses: ['panic'] };
    const r = resolveSkills(side([], { statuses: st('sabotage'), allies: [ally] }), side([]));
    expect(changes(r.attacker, STATS).stats).toEqual([-13, 0, 0, 0]);
  });

  it('un bonus invertido no cuenta como bonus del rival', () => {
    const steal = custom([{ when: 'during-combat', then: [{ type: 'stat-boost', stats: { atk: { terms: [{ bonus: 'atk', who: 'foe' }] } } }] }]);
    const gain = (panic: boolean) =>
      resolveSkills(side([steal]), side([], { bonuses: { atk: 6 }, statuses: panic ? st('panic') : [] })).attacker.stats.atk - STATS.atk;
    expect(gain(false)).toBe(6);
    expect(gain(true)).toBe(0);
  });
});

describe('estados completados', () => {
  const of = (statuses: string[], o: Parameters<typeof side>[1] = {}, foe: Parameters<typeof side>[1] = {}, defends = false) => {
    const unit = side([], { ...o, statuses: st(...statuses) });
    const r = defends ? resolveSkills(side([], foe), unit).defender : resolveSkills(unit, side([], foe)).attacker;
    return changes(r, STATS);
  };

  it('Time Dilation, Dosage, Drain Cancel e Inevitable Death', () => {
    expect(of(['time-dilation'])).toEqual({ stats: [5, 5, 5, 5], daño: ['all 10'], después: ['cadenza'] });
    expect(of(['dosage']).stats).toEqual([5, 5, 5, 5]);
    expect(of(['drain-cancel'])).toEqual({ stats: [4, 4, 4, 4] });
    expect(of(['inevitable-death'])).toEqual({ stats: [-5, -5, -5, -5] });
  });

  it('Paranoia: Vantage con el mismo alcance o 3 Penalty del rival, y no con Savior', () => {
    const hurt = { hp: 39 };
    expect(of(['paranoia'], {}, {}, true)).toEqual({});
    expect(of(['paranoia'], hurt, {}, true)).toEqual({ stats: [5, 0, 0, 0], vantage: true });
    expect(of(['paranoia'], { ...hurt, flags: ['savior'] }, {}, true)).toEqual({ stats: [5, 0, 0, 0] });
    const far = { weapon: 'red-tome', range: 2 } as const;
    expect(of(['paranoia'], hurt, far, true)).toEqual({ stats: [5, 0, 0, 0] });
    expect(of(['paranoia'], hurt, { ...far, statuses: st('panic', 'exposure', 'discord') }, true).vantage).toBe(true);
    expect(of(['paranoia'], hurt)).toEqual({ stats: [5, 0, 0, 0], desperation: true });
  });

  it('Essence Drain cura 10 HP solo si derrota al rival', () => {
    const run = (foeHp: number) =>
      runBattle(
        fighter(ALFONSE, ['killing-edge-plus'], { hp: 20, statuses: st('essence-drain') }),
        fighter(TEST_KNIGHT, [TEST_AXE], { hp: foeHp }),
      );
    expect(run(1).attacker.hpFinal).toBe(30);
    const alive = run(40);
    expect(alive.defender.hpAfterCombat).toBeGreaterThan(0);
    expect(alive.attacker.hpFinal).toBe(alive.attacker.hpAfterCombat);
  });

  it('Divine Vein: afecta a quien está en la casilla y no es un efecto Bonus ni Penalty', () => {
    expect(of(['divine-vein-vert'])).toEqual({ stats: [-5, -5, 0, 0], carga: [-1, -1] });
    expect(of(['divine-vein-haze'])).toEqual({ stats: [-5, -5, -5, -5] });
    expect(of(['divine-vein-stone']).stats).toEqual([0, 0, 6, 6]);
    expect(of(['divine-vein-flame'])).toEqual({ dañoInicial: 7 });
    const perPenalty = custom([
      { when: 'during-combat', then: [{ type: 'stat-boost', stats: { atk: { terms: [{ count: 'penalty-effects', who: 'foe' }] } } }] },
    ]);
    const atk = (ids: string[]) => resolveSkills(side([perPenalty]), side([], { statuses: st(...ids) })).attacker.stats.atk - STATS.atk;
    expect(atk(['panic'])).toBe(1);
    expect(atk(['divine-vein-haze'])).toBe(0);
  });
});
