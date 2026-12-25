/**
 * Batallas completas con runBattle y skills de data/. Los números salen de
 * aplicar a mano las reglas de docs/mecanicas/ (no son resultados del juego:
 * esos van en tests/golden/).
 *
 * Stats visibles (neutros, +0) de las unidades de prueba:
 * - Alfonse + Brave Sword+:   HP 43, Atk 43, Spd 20, Def 32, Res 22 (espada roja)
 * - Alfonse + Killing Edge+:  HP 43, Atk 46, Spd 25, Def 32, Res 22
 * - Ophelia + Missiletainn:   HP 38, Atk 51, Spd 33, Def 20, Res 23 (tomo azul, alcance 2)
 * - Nowi + Test Breath:       HP 45, Atk 48, Spd 27, Def 30, Res 27 (aliento azul, mágico)
 * - Test Knight + Test Axe:   HP 46, Atk 49, Spd 16, Def 41, Res 16 (hacha verde, acorazado)
 */
import { describe, expect, it } from 'vitest';
import { equipSkills, runBattle, skillUsageProblems, type BattleResult } from '../../src/engine/battle';
import type { SkillData } from '../../src/engine/types';
import { ALFONSE, NOWI, OPHELIA, TEST_AXE, TEST_BREATH, TEST_KNIGHT, fighter, neutralBuild, skill } from './fixtures';

const sides = (r: BattleResult) => r.combat.strikes.map((s) => s.side);
const damages = (r: BattleResult) => r.combat.strikes.map((s) => s.damage);

describe('runBattle: sin skills que se activen', () => {
  it('usa los stats visibles de la build y el arma', () => {
    const r = runBattle(fighter(ALFONSE, ['killing-edge-plus']), fighter(TEST_KNIGHT, [TEST_AXE]));
    expect(r.attacker.visibleStats).toEqual({ hp: 43, atk: 46, spd: 25, def: 32, res: 22 });
    expect(r.attacker.combatStats).toEqual({ atk: 46, spd: 25, def: 32, res: 22 });
    // Rojo contra verde: floor(46 × 1,2) − 41 = 14; ceil(49 × 0,8) − 32 = 8.
    expect(sides(r)).toEqual(['attacker', 'defender', 'attacker']);
    expect(damages(r)).toEqual([14, 8, 14]);
    expect(r.attacker.hpFinal).toBe(35);
    expect(r.defender.hpFinal).toBe(18);
    expect(r.aoeDamage).toBeNull();
  });

  it('los bonus y penalizaciones visibles cambian los stats de antes del combate', () => {
    const r = runBattle(
      fighter(ALFONSE, ['killing-edge-plus'], { bonuses: { atk: 6 }, penalties: { spd: 4 } }),
      fighter(TEST_KNIGHT, [TEST_AXE]),
    );
    expect(r.attacker.statsBeforeCombat).toEqual({ atk: 52, spd: 21, def: 32, res: 22 });
    // Spd 21 contra 16: hace doble justo con 5 de diferencia.
    expect(sides(r)).toEqual(['attacker', 'defender', 'attacker']);
    expect(damages(r)[0]).toBe(21); // floor(52 × 1,2) − 41
  });

  it('respeta los HP iniciales', () => {
    const r = runBattle(fighter(ALFONSE, ['killing-edge-plus']), fighter(TEST_KNIGHT, [TEST_AXE], { hp: 10 }));
    expect(r.defender.hpStart).toBe(10);
    expect(r.defender.hpFinal).toBe(0);
    expect(sides(r)).toEqual(['attacker']);
  });
});

describe('runBattle: armas', () => {
  it('Brave Sword+ da dos golpes por ataque solo al iniciar; Death Blow suma Atk +6', () => {
    const alfonse = fighter(ALFONSE, ['brave-sword-plus', 'death-blow-3']);
    const nowi = fighter(NOWI, [TEST_BREATH]);
    const r = runBattle(alfonse, nowi);
    expect(r.attacker.combatStats.atk).toBe(49);
    // ceil(49 × 0,8) − 30 = 10 por golpe; Nowi: floor(48 × 1,2) − 22 = 35 y dobla (27 ≥ 20 + 5).
    expect(sides(r)).toEqual(['attacker', 'attacker', 'defender', 'defender']);
    expect(damages(r)).toEqual([10, 10, 35, 35]);
    expect(r.attacker.hpFinal).toBe(0);
    expect(r.defender.hpFinal).toBe(25);

    const back = runBattle(nowi, alfonse);
    expect(back.defender.combatStats.atk).toBe(43);
    expect(back.defender.skills.attacksTwice).toBe(false);
    expect(sides(back)).toEqual(['attacker', 'defender', 'attacker']);
  });

  it('Killing Edge+ y Missiletainn aceleran el Special (cooldown −1)', () => {
    const ke = runBattle(fighter(ALFONSE, ['killing-edge-plus', 'luna']), fighter(TEST_KNIGHT, [TEST_AXE]));
    expect(ke.attacker.specialMaxCooldown).toBe(2);
    expect(ke.attacker.specialCountStart).toBe(2);
    const brave = runBattle(fighter(ALFONSE, ['brave-sword-plus', 'luna']), fighter(TEST_KNIGHT, [TEST_AXE]));
    expect(brave.attacker.specialMaxCooldown).toBe(3);
    const ophelia = runBattle(fighter(OPHELIA, ['missiletainn-tome', 'moonbow']), fighter(TEST_KNIGHT, [TEST_AXE]));
    expect(ophelia.attacker.specialMaxCooldown).toBe(1);
  });
});

describe('runBattle: skills A', () => {
  it('Distant Counter: contraataca a distancia 2', () => {
    const ophelia = fighter(OPHELIA, ['missiletainn-tome']);
    const without = runBattle(ophelia, fighter(ALFONSE, ['killing-edge-plus']));
    expect(without.combat.plan.defenderCounterattacks).toBe(false);
    expect(sides(without)).toEqual(['attacker', 'attacker']);

    const r = runBattle(ophelia, fighter(ALFONSE, ['killing-edge-plus', 'distant-counter']));
    expect(r.combat.plan.defenderCounterattacks).toBe(true);
    // Ophelia: floor(51 × 1,2) − 22 = 39; Alfonse: ceil(46 × 0,8) − 20 = 17.
    expect(sides(r)).toEqual(['attacker', 'defender', 'attacker']);
    expect(damages(r)).toEqual([39, 17, 39]);
  });

  it('Close Counter: un tomo contraataca a distancia 1', () => {
    const alfonse = fighter(ALFONSE, ['killing-edge-plus']);
    expect(sides(runBattle(alfonse, fighter(OPHELIA, ['missiletainn-tome'])))).toEqual(['attacker']);
    const r = runBattle(alfonse, fighter(OPHELIA, ['missiletainn-tome', 'close-counter']));
    expect(sides(r)).toEqual(['attacker', 'defender', 'defender']);
  });

  it('Triangle Adept 3: el triángulo pesa ±40 % en los dos sentidos', () => {
    const r = runBattle(fighter(ALFONSE, ['killing-edge-plus', 'triangle-adept-3']), fighter(TEST_KNIGHT, [TEST_AXE]));
    // floor(46 × 1,4) − 41 = 23; ceil(49 × 0,6) − 32 = −2 → 0.
    expect(damages(r)).toEqual([23, 0, 23]);
    expect(r.defender.hpFinal).toBe(0);
    expect(r.attacker.hpFinal).toBe(43);
  });

  it('Heavy Blade 3: con más Atk, cada golpe suyo carga 2', () => {
    // Wary Fighter deja el combate en un golpe por lado.
    const knight = (skills: string[]) => fighter(TEST_KNIGHT, [TEST_AXE, ...skills.map(skill), skill('wary-fighter-3')]);
    const alfonse = fighter(ALFONSE, ['killing-edge-plus']);
    // Luna 3: golpe del caballero 3 → 1, golpe de Alfonse 1 → 0.
    const withHb = runBattle(knight(['luna', 'heavy-blade-3']), alfonse);
    expect(sides(withHb)).toEqual(['attacker', 'defender']);
    expect(withHb.attacker.specialCountEnd).toBe(0);
    // Sin Heavy Blade: 3 → 2 → 1.
    const without = runBattle(knight(['luna']), alfonse);
    expect(without.attacker.specialCountEnd).toBe(1);
  });

  it('Fury 3: +3 a todo y 6 de daño después del combate, aunque no haya atacado', () => {
    const r = runBattle(fighter(ALFONSE, ['killing-edge-plus', 'fury-3']), fighter(OPHELIA, ['missiletainn-tome']));
    expect(r.attacker.visibleStats).toEqual({ hp: 43, atk: 49, spd: 28, def: 35, res: 25 });
    expect(damages(r)).toEqual([20]); // ceil(49 × 0,8) − 20
    expect(r.attacker.hpAfterCombat).toBe(43);
    expect(r.attacker.hpFinal).toBe(37);

    // Ophelia no puede contraatacar a distancia 1, pero Fury actúa igual.
    const defending = runBattle(fighter(ALFONSE, ['killing-edge-plus']), fighter(OPHELIA, ['missiletainn-tome', 'fury-3']));
    expect(defending.defender.hpAfterCombat).toBe(24); // 38 − (37 − 23)
    expect(defending.defender.hpFinal).toBe(18);
  });

  it('el daño de después del combate nunca deja en 0 HP', () => {
    const r = runBattle(fighter(ALFONSE, ['killing-edge-plus']), fighter(OPHELIA, ['missiletainn-tome', 'fury-3'], { hp: 15 }));
    expect(r.defender.hpAfterCombat).toBe(1);
    expect(r.defender.hpFinal).toBe(1);
  });
});

describe('runBattle: skills B', () => {
  it('Vantage 3: con 75 % de HP o menos, contraataca primero', () => {
    const knight = fighter(TEST_KNIGHT, [TEST_AXE]);
    const alfonse = (hp: number) => fighter(ALFONSE, ['killing-edge-plus', 'vantage-3'], { hp });
    // 75 % de 43 = 32,25.
    expect(sides(runBattle(knight, alfonse(32)))).toEqual(['defender', 'attacker', 'defender']);
    expect(sides(runBattle(knight, alfonse(33)))).toEqual(['attacker', 'defender', 'defender']);
  });

  it('Desperation 3: con 75 % de HP o menos, el doble va justo después del primer ataque', () => {
    const knight = fighter(TEST_KNIGHT, [TEST_AXE]);
    const alfonse = (hp: number) => fighter(ALFONSE, ['killing-edge-plus', 'desperation-3'], { hp });
    expect(sides(runBattle(alfonse(32), knight))).toEqual(['attacker', 'attacker', 'defender']);
    expect(sides(runBattle(alfonse(33), knight))).toEqual(['attacker', 'defender', 'attacker']);
  });

  it('Quick Riposte 3: con 70 % de HP o más, dobla al defender', () => {
    const alfonse = fighter(ALFONSE, ['killing-edge-plus']);
    const knight = (hp: number) => fighter(TEST_KNIGHT, [TEST_AXE, skill('quick-riposte-3')], { hp });
    // 70 % de 46 = 32,2.
    expect(sides(runBattle(alfonse, knight(46)))).toEqual(['attacker', 'defender', 'attacker', 'defender']);
    expect(sides(runBattle(alfonse, knight(33)))).toEqual(['attacker', 'defender', 'attacker', 'defender']);
    expect(sides(runBattle(alfonse, knight(32)))).toEqual(['attacker', 'defender', 'attacker']);
  });

  it('Swordbreaker 3: contra espadas, dobla seguro y el rival no dobla', () => {
    const alfonse = fighter(ALFONSE, ['killing-edge-plus']);
    expect(sides(runBattle(alfonse, fighter(NOWI, [TEST_BREATH])))).toEqual(['attacker', 'defender']);
    const r = runBattle(alfonse, fighter(NOWI, [TEST_BREATH, skill('swordbreaker-3')]));
    expect(r.combat.plan.defenderFollowUp).toBe(true);
    expect(r.combat.plan.attackerFollowUp).toBe(false);
    // Alfonse: ceil(46 × 0,8) − 30 = 7; Nowi: floor(48 × 1,2) − 22 = 35.
    expect(damages(r)).toEqual([7, 35, 35]);
    expect(r.attacker.hpFinal).toBe(0);
  });

  it('Wary Fighter 3: con 50 % de HP o más, nadie dobla', () => {
    const alfonse = fighter(ALFONSE, ['killing-edge-plus']);
    const knight = (hp: number) => fighter(TEST_KNIGHT, [TEST_AXE, skill('wary-fighter-3')], { hp });
    expect(sides(runBattle(alfonse, knight(46)))).toEqual(['attacker', 'defender']);
    expect(sides(runBattle(alfonse, knight(23)))).toEqual(['attacker', 'defender']);
    expect(sides(runBattle(alfonse, knight(22)))).toEqual(['attacker', 'defender', 'attacker']);
  });

  it('Poison Strike 3: 10 de daño al rival si la unidad inicia y sobrevive', () => {
    const ophelia = (hp?: number) => fighter(OPHELIA, ['missiletainn-tome'], hp === undefined ? {} : { hp });
    const alfonse = fighter(ALFONSE, ['killing-edge-plus', 'poison-strike-3']);
    const r = runBattle(alfonse, ophelia());
    expect(r.defender.hpAfterCombat).toBe(21); // 38 − 17
    expect(r.defender.hpFinal).toBe(11);
    // No deja en 0.
    expect(runBattle(alfonse, ophelia(20)).defender.hpFinal).toBe(1);
    // Al defender no se activa.
    const back = runBattle(ophelia(), alfonse);
    expect(back.defender.skills.afterCombat).toEqual([]);
  });

  it('los efectos de después del combate de una unidad derrotada no actúan', () => {
    const r = runBattle(fighter(ALFONSE, ['brave-sword-plus', 'poison-strike-3']), fighter(NOWI, [TEST_BREATH]));
    // ceil(43 × 0,8) − 30 = 5, dos golpes; Nowi derrota a Alfonse con su doble.
    expect(damages(r)).toEqual([5, 5, 35, 35]);
    expect(r.attacker.hpFinal).toBe(0);
    expect(r.defender.hpFinal).toBe(35);
  });

  it('el daño y la curación de después del combate se suman antes de aplicarse', () => {
    const heal: SkillData = {
      id: 'test-heal',
      name: 'Test Heal',
      wikiPage: '(ficticio)',
      slot: 'c',
      exclusive: false,
      effects: [{ when: 'after-combat', then: [{ type: 'heal', target: 'unit', amount: 7 }] }],
    };
    const ophelia = fighter(OPHELIA, ['missiletainn-tome']);
    const hurt = runBattle(fighter(ALFONSE, ['killing-edge-plus', 'fury-3', heal], { hp: 30 }), ophelia);
    expect(hurt.attacker.hpFinal).toBe(31); // 30 + 7 − 6
    // Con los HP al máximo, el neto (+1) no pasa del máximo.
    const full = runBattle(fighter(ALFONSE, ['killing-edge-plus', 'fury-3', heal]), ophelia);
    expect(full.attacker.hpFinal).toBe(43);
  });
});

describe('runBattle: Specials de área', () => {
  it('Blazing Light usa el Atk de antes del combate; Sturdy Blow solo cuenta en el combate', () => {
    // Atk visible de esta build: 58.
    const ophelia = {
      ...fighter(OPHELIA, ['missiletainn-tome', 'blazing-light', 'sturdy-blow-2'], { specialCount: 0 }),
      build: { ...neutralBuild(OPHELIA), asset: 'atk' as const, flaw: 'hp' as const, merges: 3, resplendent: true },
    };
    const r = runBattle(ophelia, fighter(TEST_KNIGHT, [TEST_AXE]));
    expect(r.attacker.statsBeforeCombat.atk).toBe(58);
    expect(r.attacker.combatStats.atk).toBe(62);
    // floor((58 − 16) × 1,5) = 63 ≥ 46: el área deja al caballero en 1 HP.
    expect(r.aoeDamage).toBe(63);
    expect(r.defender.hpStart).toBe(46);
    expect(r.combat.defender.hpBefore).toBe(1);
    expect(r.defender.hpFinal).toBe(0);
    // Cooldown 4 − 1 (Missiletainn) = 3; el golpe de Ophelia lo baja a 2.
    expect(r.attacker.specialMaxCooldown).toBe(3);
    expect(r.attacker.specialCountEnd).toBe(2);
  });

  it('las condiciones de HP ven los HP de después del área', () => {
    // Caballero con Wary Fighter: 46 HP, el área lo deja por debajo del 50 %.
    const ophelia = fighter(OPHELIA, ['missiletainn-tome', 'rising-light'], { specialCount: 0 });
    // floor(51 − 16) = 35 → 11 HP: Wary Fighter ya no se activa.
    const r = runBattle(ophelia, fighter(TEST_KNIGHT, [TEST_AXE, skill('wary-fighter-3')]));
    expect(r.aoeDamage).toBe(35);
    expect(r.defender.skills.activeSkills).toEqual([]);
  });
});

describe('equipSkills y skillUsageProblems', () => {
  const lookup = (id: string) => {
    try {
      return skill(id);
    } catch {
      return undefined;
    }
  };

  it('busca las skills de la build en orden de ranura', () => {
    const build = { ...neutralBuild(ALFONSE), skills: { b: 'vantage-3', weapon: 'brave-sword-plus', a: 'death-blow-3' } };
    expect(equipSkills(build, lookup).map((s) => s.id)).toEqual(['brave-sword-plus', 'death-blow-3', 'vantage-3']);
  });

  it('rechaza ids desconocidos y skills en otra ranura', () => {
    expect(() => equipSkills({ ...neutralBuild(ALFONSE), skills: { a: 'no-existe' } }, lookup)).toThrow('no-existe');
    expect(() => equipSkills({ ...neutralBuild(ALFONSE), skills: { a: 'vantage-3' } }, lookup)).toThrow('ranura');
  });

  it('detecta armas y movimientos no permitidos', () => {
    expect(skillUsageProblems(ALFONSE, [skill('close-counter')])).toHaveLength(1);
    expect(skillUsageProblems(ALFONSE, [skill('wary-fighter-3')])).toHaveLength(1);
    expect(skillUsageProblems(TEST_KNIGHT, [skill('swordbreaker-3')])).toHaveLength(1);
    expect(skillUsageProblems(TEST_KNIGHT, [skill('wary-fighter-3')])).toEqual([]);
    expect(skillUsageProblems(ALFONSE, [skill('death-blow-3'), skill('fury-3')])).toEqual(['hay dos skills en la ranura a']);
  });

  it('runBattle se niega a usar builds no válidas o un atacante sin arma', () => {
    const knight = fighter(TEST_KNIGHT, [TEST_AXE]);
    expect(() => runBattle(fighter(ALFONSE, ['killing-edge-plus', 'close-counter']), knight)).toThrow('Close Counter');
    expect(() => runBattle(fighter(ALFONSE, []), knight)).toThrow('arma');
  });
});

describe('runBattle: bonus de rango 1 de Summoner Duels', () => {
  const SD = { summonerDuels: true };

  it('la unidad de rango 1 atacada por una de rango 2 tiene Def/Res +7 en combate', () => {
    const ophelia = fighter(OPHELIA, ['missiletainn-tome']);
    const alfonse = fighter(ALFONSE, ['killing-edge-plus']);
    const r = runBattle(ophelia, alfonse, SD);
    expect(r.defender.statsBeforeCombat).toEqual({ atk: 46, spd: 25, def: 32, res: 22 });
    expect(r.defender.combatStats).toEqual({ atk: 46, spd: 25, def: 39, res: 29 });
    expect(r.attacker.combatStats).toEqual(r.attacker.statsBeforeCombat);
    // Azul contra rojo: floor(51 × 1,2) − (22 + 7) = 32, y dobla (33 ≥ 25 + 5).
    expect(damages(r)).toEqual([32, 32]);
    // Sin la regla: 61 − 22 = 39.
    expect(damages(runBattle(ophelia, alfonse))).toEqual([39, 39]);
  });

  it('también al iniciar el combate la unidad de rango 1', () => {
    const r = runBattle(fighter(ALFONSE, ['killing-edge-plus']), fighter(OPHELIA, ['missiletainn-tome']), SD);
    expect(r.attacker.combatStats).toEqual({ atk: 46, spd: 25, def: 39, res: 29 });
    expect(r.defender.combatStats).toEqual(r.defender.statsBeforeCombat);
  });

  it('no se aplica entre unidades del mismo rango', () => {
    const r = runBattle(fighter(ALFONSE, ['killing-edge-plus']), fighter(TEST_KNIGHT, [TEST_AXE]), SD);
    expect(r.attacker.combatStats).toEqual(r.attacker.statsBeforeCombat);
    expect(r.defender.combatStats).toEqual(r.defender.statsBeforeCombat);
  });

  it('no se aplica si combate por Savior', () => {
    const alfonse = fighter(ALFONSE, ['killing-edge-plus'], { situation: { flags: ['savior'] } });
    const r = runBattle(fighter(OPHELIA, ['missiletainn-tome']), alfonse, SD);
    expect(r.defender.combatStats).toEqual(r.defender.statsBeforeCombat);
  });

  it('cuenta contra el Special de área', () => {
    const ophelia = fighter(OPHELIA, ['missiletainn-tome', 'growing-light'], { specialCount: 0 });
    const withRule = runBattle(ophelia, fighter(ALFONSE, ['killing-edge-plus']), SD);
    const withBuff = runBattle(ophelia, fighter(ALFONSE, ['killing-edge-plus'], { bonuses: { def: 7, res: 7 } }));
    expect(withRule.aoeDamage).not.toBeNull();
    expect(withRule.aoeDamage).toBe(withBuff.aoeDamage);
    expect(withRule.aoeDamage).toBeLessThan(runBattle(ophelia, fighter(ALFONSE, ['killing-edge-plus'])).aoeDamage!);
  });
});
