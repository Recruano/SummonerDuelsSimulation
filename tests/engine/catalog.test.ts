/**
 * Skills populares, probadas con runBattle y los datos de data/.
 * Los números salen de aplicar a mano las reglas de docs/mecanicas/ (no son
 * resultados del juego: esos van en tests/golden/).
 *
 * Stats visibles (neutros, +0) de las unidades de prueba:
 * - Alfonse + Silver Sword+:      HP 43, Atk 50, Spd 25, Def 32, Res 22 (espada roja)
 * - Alfonse + Killing Edge+:      HP 43, Atk 46, Spd 25, Def 32, Res 22
 * - Alfonse + Wo Dao+:            Atk 48;  + Armorslayer+ / Ruby Sword+: Atk 47
 * - Ophelia + Missiletainn:       HP 38, Atk 51, Spd 33, Def 20, Res 23 (tomo azul)
 * - Nowi + Test Breath:           HP 45, Atk 48, Spd 27, Def 30, Res 27 (aliento azul)
 * - Test Knight + Test Axe:       HP 46, Atk 49, Spd 16, Def 41, Res 16 (hacha verde, acorazado)
 * - Test Archer + Brave Bow+:     HP 39, Atk 38, Spd 27, Def 22, Res 20 (arco incoloro)
 * - Test Archer + Firesweep Bow+: HP 39, Atk 42, Spd 32, Def 22, Res 20
 * - Test Flier + Silver Lance+:   HP 39, Atk 43, Spd 34, Def 22, Res 32 (lanza azul, voladora)
 */
import { describe, expect, it } from 'vitest';
import { asSacredSeal, equipSkills, runBattle, skillUsageProblems, type BattleResult } from '../../src/engine/battle';
import type { CombatStatKey, UnitData } from '../../src/engine/types';
import {
  ALFONSE,
  NOWI,
  OPHELIA,
  TEST_ARCHER,
  TEST_AXE,
  TEST_BREATH,
  TEST_FLIER,
  TEST_KNIGHT,
  fighter,
  neutralBuild,
  skill,
} from './fixtures';

const sides = (r: BattleResult) => r.combat.strikes.map((s) => s.side);
const damages = (r: BattleResult) => r.combat.strikes.map((s) => s.damage);
const knight = (skills: string[] = [], extra = {}) => fighter(TEST_KNIGHT, [TEST_AXE, ...skills.map(skill)], extra);

/** Bonus de combate que dieron las skills (stats en combate − stats de antes). */
function combatBonus(r: BattleResult['attacker']): Partial<Record<CombatStatKey, number>> {
  const out: Partial<Record<CombatStatKey, number>> = {};
  for (const k of ['atk', 'spd', 'def', 'res'] as const) {
    const d = r.combatStats[k] - r.statsBeforeCombat[k];
    if (d !== 0) out[k] = d;
  }
  return out;
}

describe('armas', () => {
  it('Silver Sword+ / Lance+ / Axe+: solo poder', () => {
    const r = runBattle(fighter(ALFONSE, ['silver-sword-plus']), knight());
    expect(r.attacker.visibleStats.atk).toBe(50);
    expect(r.attacker.skills.activeSkills).toEqual([]);
  });

  it('Brave Lance+ y Brave Axe+ atacan dos veces al iniciar', () => {
    const axe = runBattle(fighter(TEST_KNIGHT, ['brave-axe-plus']), fighter(ALFONSE, ['killing-edge-plus']));
    expect(axe.attacker.skills.attacksTwice).toBe(true);
    expect(sides(axe).slice(0, 2)).toEqual(['attacker', 'attacker']);
    const lance = runBattle(fighter(TEST_FLIER, ['brave-lance-plus']), knight());
    expect(lance.attacker.skills.attacksTwice).toBe(true);
  });

  it('Armorslayer+ es efectiva contra acorazados', () => {
    const r = runBattle(fighter(ALFONSE, ['armorslayer-plus']), knight());
    // floor(47 × 1,5) = 70; floor(70 × 1,2) = 84; 84 − 41 = 43.
    expect(damages(r)).toEqual([43, 8, 43]);
    expect(r.defender.hpFinal).toBe(0);
    // Contra una unidad no acorazada, no.
    const nowi = runBattle(fighter(ALFONSE, ['armorslayer-plus']), fighter(NOWI, [TEST_BREATH]));
    expect(damages(nowi)[0]).toBe(8); // ceil(47 × 0,8) − 30
  });

  it('Brave Bow+: efectivo contra voladores y dos golpes por ataque', () => {
    const r = runBattle(fighter(TEST_ARCHER, ['brave-bow-plus']), fighter(TEST_FLIER, ['silver-lance-plus']));
    // floor(38 × 1,5) − 22 = 35; la voladora no puede contraatacar a distancia 2.
    expect(sides(r)).toEqual(['attacker', 'attacker']);
    expect(damages(r)).toEqual([35, 35]);
    expect(r.defender.hpFinal).toBe(0);
  });

  it('Ruby Sword+ funciona como Triangle Adept 3 y no se suma con él', () => {
    const ruby = runBattle(fighter(ALFONSE, ['ruby-sword-plus']), knight());
    // floor(47 × 1,4) − 41 = 24; ceil(49 × 0,6) − 32 < 0 → 0.
    expect(damages(ruby)).toEqual([24, 0, 24]);
    const both = runBattle(fighter(ALFONSE, ['ruby-sword-plus', 'triangle-adept-3']), knight());
    expect(damages(both)).toEqual([24, 0, 24]);
  });

  it('Wo Dao+: +10 de daño solo en el golpe en que se activa el Special', () => {
    const alfonse = fighter(ALFONSE, ['wo-dao-plus', 'glimmer'], { specialCount: 0 });
    const r = runBattle(alfonse, knight());
    // Base: floor(48 × 1,2) − 41 = 16. Glimmer: 16 + floor(16 × 0,5) = 24, + 10 = 34.
    // El doble (sin Special) hace 16.
    expect(damages(r)).toEqual([34, 8, 16]);
    expect(r.combat.strikes[0]!.offensiveSpecial).toBe(true);
  });

  it('Wo Dao+: su daño se suma después de acotar a 0', () => {
    const alfonse = fighter(ALFONSE, ['wo-dao-plus', 'glimmer'], { specialCount: 0 });
    // Def 41 + 30 = 71: 57 − 71 < 0 → 0, y luego + 10.
    const r = runBattle(alfonse, knight([], { bonuses: { def: 30 } }));
    expect(damages(r)[0]).toBe(10);
  });

  it('Firesweep Bow+: ni la unidad ni el rival contraatacan', () => {
    const archer = fighter(TEST_ARCHER, ['firesweep-bow-plus']);
    // Ni con Distant Counter.
    const attacking = runBattle(archer, fighter(ALFONSE, ['killing-edge-plus', 'distant-counter']));
    expect(attacking.combat.plan.defenderCounterattacks).toBe(false);
    expect(sides(attacking)).toEqual(['attacker', 'attacker']);
    // Al defender contra un tomo (misma distancia), tampoco contraataca.
    const defending = runBattle(fighter(OPHELIA, ['missiletainn-tome']), archer);
    expect(defending.combat.plan.defenderCounterattacks).toBe(false);
    expect(sides(defending)).toEqual(['attacker']);
  });
});

describe('skills A: bonus de combate', () => {
  it.each([
    ['death-blow-3', { atk: 6 }, {}],
    ['sturdy-blow-2', { atk: 4, def: 4 }, {}],
    ['swift-sparrow-2', { atk: 4, spd: 4 }, {}],
    ['darting-blow-3', { spd: 6 }, {}],
    ['armored-blow-3', { def: 6 }, {}],
    ['warding-blow-3', { res: 6 }, {}],
    ['fierce-stance-3', {}, { atk: 6 }],
    ['steady-stance-3', {}, { def: 6 }],
    ['warding-stance-3', {}, { res: 6 }],
    ['mirror-stance-2', {}, { atk: 4, res: 4 }],
  ])('%s: al iniciar %o, al defender %o', (id, whenAttacking, whenDefending) => {
    const alfonse = fighter(ALFONSE, ['silver-sword-plus', id]);
    expect(combatBonus(runBattle(alfonse, knight()).attacker)).toEqual(whenAttacking);
    expect(combatBonus(runBattle(knight(), alfonse).defender)).toEqual(whenDefending);
  });

  it('Close Def 3: Def/Res +6 solo si lo atacan de cerca', () => {
    const alfonse = fighter(ALFONSE, ['silver-sword-plus', 'close-def-3']);
    expect(combatBonus(runBattle(knight(), alfonse).defender)).toEqual({ def: 6, res: 6 });
    expect(combatBonus(runBattle(fighter(OPHELIA, ['missiletainn-tome']), alfonse).defender)).toEqual({});
    expect(combatBonus(runBattle(alfonse, knight()).attacker)).toEqual({});
  });

  it('Distant Def 3: Def/Res +6 solo si lo atacan con arco, daga, tomo o bastón', () => {
    const alfonse = fighter(ALFONSE, ['silver-sword-plus', 'distant-def-3']);
    expect(combatBonus(runBattle(fighter(OPHELIA, ['missiletainn-tome']), alfonse).defender)).toEqual({ def: 6, res: 6 });
    expect(combatBonus(runBattle(knight(), alfonse).defender)).toEqual({});
  });

  it('Brazen Atk/Spd 3: con 80 % de HP o menos (80 % de 43 = 34,4)', () => {
    const alfonse = (hp: number) => fighter(ALFONSE, ['silver-sword-plus', 'brazen-atk-spd-3'], { hp });
    expect(combatBonus(runBattle(alfonse(34), knight()).attacker)).toEqual({ atk: 7, spd: 7 });
    expect(combatBonus(runBattle(alfonse(35), knight()).attacker)).toEqual({});
  });

  it('Fire Boost 3: con al menos 3 HP más que el rival', () => {
    const alfonse = fighter(ALFONSE, ['silver-sword-plus', 'fire-boost-3']);
    expect(combatBonus(runBattle(alfonse, knight([], { hp: 40 })).attacker)).toEqual({ atk: 6 });
    expect(combatBonus(runBattle(alfonse, knight([], { hp: 41 })).attacker)).toEqual({});
  });

  it('Fire Boost 3 compara los HP de después del Special de área', () => {
    const ophelia = (specialCount: number) =>
      fighter(OPHELIA, ['missiletainn-tome', 'rising-light', 'fire-boost-3'], { specialCount });
    // Rising Light: 51 − 16 = 35 → el caballero queda con 11 HP; 38 ≥ 11 + 3.
    const r = runBattle(ophelia(0), knight());
    expect(r.aoeDamage).toBe(35);
    expect(r.attacker.combatStats.atk).toBe(57);
    // Sin el área: 38 < 46 + 3.
    expect(runBattle(ophelia(3), knight()).attacker.combatStats.atk).toBe(51);
  });

  it('Water Boost 3: Res +6 con al menos 3 HP más que el rival', () => {
    const alfonse = fighter(ALFONSE, ['silver-sword-plus', 'water-boost-3']);
    expect(combatBonus(runBattle(alfonse, knight([], { hp: 40 })).attacker)).toEqual({ res: 6 });
  });

  it('Flashing Blade 3: con más Spd, cada golpe suyo carga 2', () => {
    const alfonse = (skills: string[]) => fighter(ALFONSE, ['silver-sword-plus', 'luna', ...skills]);
    // Luna 3: golpe 3 → 1, golpe del caballero 1 → 0, el doble activa Luna.
    // Luna: 19 + floor(41 × 0,5) = 39.
    const r = runBattle(alfonse(['flashing-blade-3']), knight());
    expect(damages(r)).toEqual([19, 8, 39]);
    expect(r.attacker.specialCountEnd).toBe(3);
    const without = runBattle(alfonse([]), knight());
    expect(damages(without)).toEqual([19, 8, 19]);
    expect(without.attacker.specialCountEnd).toBe(0);
  });

  it('Flashing Blade 3 solo la pueden llevar infantería y acorazados', () => {
    expect(skillUsageProblems(TEST_FLIER, [skill('flashing-blade-3')])).toHaveLength(1);
    expect(skillUsageProblems(TEST_KNIGHT, [skill('flashing-blade-3')])).toEqual([]);
  });

  it('bonus fijos: Life and Death 3, Fortress Def 3, HP +5', () => {
    const lad = runBattle(fighter(ALFONSE, ['silver-sword-plus', 'life-and-death-3']), knight());
    expect(lad.attacker.visibleStats).toEqual({ hp: 43, atk: 55, spd: 30, def: 27, res: 17 });
    const fort = runBattle(fighter(ALFONSE, ['silver-sword-plus', 'fortress-def-3']), knight());
    expect(fort.attacker.visibleStats).toEqual({ hp: 43, atk: 47, spd: 25, def: 37, res: 22 });
    const hp = runBattle(fighter(ALFONSE, ['silver-sword-plus', 'hp-plus-5']), knight());
    expect(hp.attacker.visibleStats.hp).toBe(48);
    expect(hp.attacker.hpStart).toBe(48);
  });
});

describe('skills B', () => {
  it('Guard 3: con 80 % de HP o más, el Special del rival no carga (80 % de 46 = 36,8)', () => {
    const alfonse = fighter(ALFONSE, ['killing-edge-plus', 'luna']); // Luna 3 − 1 = 2
    // Sin Guard: 2 → 1 → 0 y Luna se activa en el doble: 14 + floor(41 × 0,5) = 34.
    expect(damages(runBattle(alfonse, knight()))).toEqual([14, 8, 34]);
    // Con Guard, cada golpe carga 1 − 1 = 0: el contador se queda en 2.
    const guarded = runBattle(alfonse, knight(['guard-3'], { hp: 37 }));
    expect(damages(guarded)).toEqual([14, 8, 14]);
    expect(guarded.attacker.specialCountEnd).toBe(2);
    expect(damages(runBattle(alfonse, knight(['guard-3'], { hp: 36 })))).toEqual([14, 8, 34]);
  });

  it('Bold Fighter 3: al iniciar, doble garantizado y carga 2 por golpe propio', () => {
    const r = runBattle(knight(['luna', 'bold-fighter-3']), fighter(ALFONSE, ['killing-edge-plus']));
    // Caballero: 8 por golpe; su doble activa Luna (3 → 1 → 0): 8 + floor(32 × 0,5) = 24.
    expect(sides(r)).toEqual(['attacker', 'defender', 'attacker', 'defender']);
    expect(damages(r)).toEqual([8, 14, 24, 14]);
    // Al defender no hace nada.
    const back = runBattle(fighter(ALFONSE, ['killing-edge-plus']), knight(['bold-fighter-3']));
    expect(back.defender.skills.activeSkills).toEqual([]);
  });

  it('Vengeful Fighter 3: al defender con 50 % de HP o más, doble garantizado', () => {
    const alfonse = fighter(ALFONSE, ['killing-edge-plus']);
    expect(sides(runBattle(alfonse, knight(['vengeful-fighter-3'])))).toEqual(['attacker', 'defender', 'attacker', 'defender']);
    expect(sides(runBattle(alfonse, knight(['vengeful-fighter-3'], { hp: 22 })))).toEqual(['attacker', 'defender', 'attacker']);
  });

  it('Special Fighter 3: +1 a su carga y −1 a la del rival, en todos los golpes', () => {
    const r = runBattle(fighter(ALFONSE, ['killing-edge-plus']), knight(['special-fighter-3']));
    expect(r.defender.skills.specialChargeOnAttack).toBe(1);
    expect(r.defender.skills.specialChargeWhenAttacked).toBe(1);
    expect(r.attacker.skills.specialChargeOnAttack).toBe(-1);
    expect(r.attacker.skills.specialChargeWhenAttacked).toBe(-1);
  });

  it('Windsweep 3: sin doble propio; con más Spd, un arma física no contraataca', () => {
    const alfonse = (extra = {}) => fighter(ALFONSE, ['silver-sword-plus', 'windsweep-3'], extra);
    expect(sides(runBattle(alfonse(), knight()))).toEqual(['attacker']);
    // Con la misma Spd (25 = 25) sí contraataca.
    expect(sides(runBattle(alfonse(), knight([], { bonuses: { spd: 9 } })))).toEqual(['attacker', 'defender']);
    // Contra un arma mágica no impide el contraataque.
    expect(sides(runBattle(alfonse({ bonuses: { spd: 3 } }), fighter(NOWI, [TEST_BREATH])))).toEqual(['attacker', 'defender']);
  });

  it('Watersweep 3: con más Spd, un arma mágica no contraataca', () => {
    const alfonse = (extra = {}) => fighter(ALFONSE, ['silver-sword-plus', 'watersweep-3'], extra);
    const nowi = fighter(NOWI, [TEST_BREATH]);
    expect(sides(runBattle(alfonse({ bonuses: { spd: 3 } }), nowi))).toEqual(['attacker']); // 28 > 27
    expect(sides(runBattle(alfonse(), nowi))).toEqual(['attacker', 'defender']); // 25 < 27
    expect(sides(runBattle(alfonse(), knight()))).toEqual(['attacker', 'defender']);
  });

  it('Cancel Affinity 3 llega al combate', () => {
    const r = runBattle(fighter(ALFONSE, ['silver-sword-plus', 'cancel-affinity-3']), fighter(NOWI, [TEST_BREATH]));
    expect(r.attacker.skills.cancelAffinity).toBe(3);
  });
});

describe('Sacred Seals', () => {
  const lookup = (id: string) => {
    try {
      return skill(id);
    } catch {
      return undefined;
    }
  };

  it('una skill A/B/C marcada como sello se puede equipar en la ranura de sello', () => {
    const build = { ...neutralBuild(ALFONSE), skills: { weapon: 'silver-sword-plus', a: 'death-blow-3', seal: 'heavy-blade-3' } };
    const equipped = equipSkills(build, lookup);
    expect(equipped.map((s) => [s.id, s.slot])).toEqual([
      ['silver-sword-plus', 'weapon'],
      ['death-blow-3', 'a'],
      ['heavy-blade-3', 'seal'],
    ]);
  });

  it('rechaza como sello una skill que no existe como Sacred Seal', () => {
    const build = { ...neutralBuild(ALFONSE), skills: { seal: 'distant-counter' } };
    expect(() => equipSkills(build, lookup)).toThrow('Sacred Seal');
    expect(() => equipSkills({ ...neutralBuild(ALFONSE), skills: { seal: 'luna' } }, lookup)).toThrow('Sacred Seal');
  });

  it('la misma skill como A y como sello suma sus efectos', () => {
    const r = runBattle(fighter(ALFONSE, ['silver-sword-plus', 'death-blow-3', asSacredSeal(skill('death-blow-3'))]), knight());
    expect(combatBonus(r.attacker)).toEqual({ atk: 12 });
  });

  it('Fury 3 como A y como sello: +6 a todo y 12 de daño después del combate', () => {
    const alfonse = fighter(ALFONSE, ['silver-sword-plus', 'fury-3', asSacredSeal(skill('fury-3'))]);
    const r = runBattle(alfonse, fighter(OPHELIA, ['missiletainn-tome']));
    expect(r.attacker.visibleStats).toEqual({ hp: 43, atk: 56, spd: 31, def: 38, res: 28 });
    expect(r.attacker.hpFinal).toBe(31);
  });
});

describe('restricciones de armas', () => {
  const staff: UnitData = { ...TEST_KNIGHT, id: 'test-cleric', weaponType: 'colorless-staff', moveType: 'infantry' };

  it('Death Blow, Sturdy Blow, Fury, Heavy Blade y Poison Strike no son para bastones', () => {
    for (const id of ['death-blow-3', 'sturdy-blow-2', 'fury-3', 'heavy-blade-3', 'poison-strike-3']) {
      expect(skillUsageProblems(staff, [skill(id)])).toHaveLength(1);
    }
  });

  it('Vantage, Desperation, Quick Riposte, Guard y las Stance de Def/Res sí', () => {
    for (const id of ['vantage-3', 'desperation-3', 'quick-riposte-3', 'guard-3', 'steady-stance-3', 'warding-stance-3']) {
      expect(skillUsageProblems(staff, [skill(id)])).toEqual([]);
    }
  });
});
