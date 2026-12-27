/**
 * Combate completo: HP, Specials y carga de cooldown. Los números son casos
 * construidos a mano siguiendo docs/mecanicas/combate.md; las cuentas de cada
 * golpe están en los comentarios. Los resultados reales del juego (tests/golden)
 * mandan sobre estos casos.
 */
import { describe, expect, it } from 'vitest';
import { simulateCombat, type CombatInput, type CombatantInput } from '../../src/engine/combat/simulate';
import { maxCooldown, netSpecialCharge } from '../../src/engine/combat/specials';
import type { SpecialEffect } from '../../src/engine/types';

type Attacker = CombatInput['attacker'];
type Defender = CombatInput['defender'];

const BASE: CombatantInput & Attacker = {
  weaponType: 'red-sword',
  range: 1,
  maxHp: 40,
  hp: 40,
  stats: { atk: 50, spd: 30, def: 30, res: 30 },
};

function fight(attacker: Partial<Attacker> = {}, defender: Partial<Defender> = {}) {
  return simulateCombat({
    attacker: { ...BASE, ...attacker },
    defender: { ...BASE, hp: 60, maxHp: 60, stats: { atk: 40, spd: 30, def: 30, res: 30 }, ...defender },
  });
}

const special = (effect: SpecialEffect, maxCd: number, count = maxCd) => ({ effect, maxCooldown: maxCd, count });

const GLIMMER: SpecialEffect = { trigger: 'offensive', damage: { from: 'base-damage', percent: 50 } };
const LUNA: SpecialEffect = { trigger: 'offensive', damage: { from: 'foe-mitigation', percent: 50 } };
const BONFIRE: SpecialEffect = { trigger: 'offensive', damage: { from: 'unit-stat', stat: 'def', percent: 50 } };
const VENGEANCE: SpecialEffect = { trigger: 'offensive', damage: { from: 'missing-hp', percent: 50 } };
const SOL: SpecialEffect = { trigger: 'offensive', healPercent: 50 };
const AETHER: SpecialEffect = { trigger: 'offensive', damage: { from: 'foe-mitigation', percent: 50 }, healPercent: 50 };
const PAVISE: SpecialEffect = { trigger: 'defensive', reducePercent: 50, distance: 1 };
const AEGIS: SpecialEffect = { trigger: 'defensive', reducePercent: 50, distance: 2 };
const MIRACLE: SpecialEffect = { trigger: 'miracle' };
const BLAZING: SpecialEffect = { trigger: 'before-combat', multiplierPercent: 150, area: ['t'] };

describe('HP y fin del combate', () => {
  it('atacante y contraataque: 50 − 30 = 20 y 40 − 30 = 10', () => {
    const r = fight({}, { hp: 45, maxHp: 45 });
    expect(r.strikes.map((s) => s.damage)).toEqual([20, 10]);
    expect(r.defender.hpAfter).toBe(25);
    expect(r.attacker.hpAfter).toBe(30);
  });

  it('el combate se corta cuando una unidad llega a 0', () => {
    const r = fight({ stats: { ...BASE.stats, spd: 35 } }, { hp: 15, maxHp: 60 });
    expect(r.strikes).toHaveLength(1);
    expect(r.defender.hpAfter).toBe(0);
    expect(r.plan.attackerFollowUp).toBe(true); // el doble estaba previsto, pero no llega a darse
  });

  it('el triángulo sale de los colores de las armas', () => {
    // Espada roja contra hacha verde: ⌊50 × 1,2⌋ − 30 = 30; ⌈40 × 0,8⌉ − 30 = 2.
    const r = fight({}, { weaponType: 'green-axe' });
    expect(r.strikes.map((s) => s.damage)).toEqual([30, 2]);
  });

  it('los bastones hacen la mitad de daño, salvo que algo lo anule', () => {
    // ⌊(50 − 30) / 2⌋ = 10. El bastón ataca a distancia; la espada no contraataca.
    const staff = { weaponType: 'colorless-staff', range: 2 } as const;
    expect(fight(staff).strikes.map((s) => s.damage)).toEqual([10]);
    expect(fight({ ...staff, ignoreStaffPenalty: true }).strikes.map((s) => s.damage)).toEqual([20]);
  });

  it('rechaza datos imposibles', () => {
    expect(() => fight({ hp: 0 })).toThrow();
    expect(() => fight({ hp: 41 })).toThrow();
    expect(() => fight({ special: special(GLIMMER, 2, 3) })).toThrow();
  });
});

describe('carga del cooldown', () => {
  it('cada golpe dado o recibido baja el contador; al activarse vuelve al máximo', () => {
    // A (Glimmer, 2) dobla a D (Bonfire, 3).
    // 1) A golpea: 20. A 2→1, D 3→2.   2) D golpea: 10. D 2→1, A 1→0.
    // 3) A golpea con Glimmer: 20 + ⌊20 × 50 %⌋ = 30. A vuelve a 2, D 1→0.
    const r = fight(
      { stats: { ...BASE.stats, spd: 35 }, special: special(GLIMMER, 2) },
      { special: special(BONFIRE, 3) },
    );
    expect(r.strikes.map((s) => s.damage)).toEqual([20, 10, 30]);
    expect(r.strikes.map((s) => s.offensiveSpecial)).toEqual([false, false, true]);
    expect(r.attacker.specialCount).toBe(2);
    expect(r.defender.specialCount).toBe(0);
    expect(r.defender.hpAfter).toBe(10);
  });

  it('con el contador en 0, un Special ofensivo espera al siguiente golpe propio', () => {
    // A tiene Glimmer listo pero recibe primero (Vantage del defensor): sigue en 0 y se activa al atacar.
    const r = fight({ special: special(GLIMMER, 2, 0) }, { vantage: true });
    expect(r.strikes.map((s) => s.side)).toEqual(['defender', 'attacker']);
    expect(r.strikes[1]?.offensiveSpecial).toBe(true);
  });

  it('"ataca dos veces": el segundo golpe puede activar el Special', () => {
    const r = fight({ attacksTwice: true, special: special(GLIMMER, 2, 1) }, { counterPrevented: true });
    expect(r.strikes.map((s) => s.damage)).toEqual([20, 30]);
  });

  it('carga extra +1 en los golpes que da (tipo Heavy Blade)', () => {
    // A (Glimmer, 3): ataca 3→1, recibe 1→0, su doble activa el Special.
    const r = fight({
      stats: { ...BASE.stats, spd: 35 },
      special: special(GLIMMER, 3),
      specialChargeOnAttack: 1,
    });
    expect(r.strikes.map((s) => s.offensiveSpecial)).toEqual([false, false, true]);
  });

  it('carga −1 en los golpes que recibe: el contador no baja al recibir', () => {
    // A (Glimmer, 3): ataca 3→2, recibe 2→2, su doble 2→1.
    const r = fight({
      stats: { ...BASE.stats, spd: 35 },
      special: special(GLIMMER, 3),
      specialChargeWhenAttacked: -1,
    });
    expect(r.attacker.specialCount).toBe(1);
  });

  it('maxCooldown: acelerar y ralentizar, nunca por debajo de 1', () => {
    expect(maxCooldown(3)).toBe(3);
    expect(maxCooldown(3, -1)).toBe(2);
    expect(maxCooldown(3, 1)).toBe(4);
    expect(maxCooldown(1, -1)).toBe(1);
  });

  it('netSpecialCharge: +1 y −1 se anulan; no se acumulan', () => {
    expect(netSpecialCharge(true, false)).toBe(1);
    expect(netSpecialCharge(false, true)).toBe(-1);
    expect(netSpecialCharge(true, true)).toBe(0);
    expect(netSpecialCharge(false, false)).toBe(0);
  });
});

describe('Specials ofensivos', () => {
  it('Luna: 20 + ⌊30 × 50 %⌋ = 35', () => {
    // Contador de A: 0 → se activa → 3; luego recibe el contraataque → 2.
    const r = fight({ special: special(LUNA, 3, 0) });
    expect(r.strikes[0]?.damage).toBe(35);
    expect(r.attacker.specialCount).toBe(2);
  });

  it('Luna sobre casilla defensiva: Def ⌊30 × 1,3⌋ = 39 → 11 + ⌊30 × 50 %⌋ = 26 (el 50 % no cuenta la casilla)', () => {
    const r = fight({ special: special(LUNA, 3, 0) }, { defensiveTerrain: true });
    expect(r.strikes[0]?.damage).toBe(26);
  });

  it('Bonfire: 20 + ⌊31 × 50 %⌋ = 35', () => {
    const r = fight({ stats: { ...BASE.stats, def: 31 }, special: special(BONFIRE, 3, 0) });
    expect(r.strikes[0]?.damage).toBe(35);
  });

  it('Vengeance: 20 + 50 % de los 20 HP que le faltan = 30', () => {
    const r = fight({ hp: 20, special: special(VENGEANCE, 3, 0) });
    expect(r.strikes[0]?.damage).toBe(30);
  });

  it('Sol: cura el 50 % del daño hecho', () => {
    const r = fight({ hp: 20, special: special(SOL, 3, 0) });
    expect(r.strikes[0]?.damage).toBe(20);
    expect(r.strikes[0]?.heal).toBe(10);
    expect(r.strikes[0]?.attackerHp).toBe(30);
  });

  it('Sol: la curación no pasa de los HP máximos', () => {
    const r = fight({ hp: 35, special: special(SOL, 3, 0) });
    expect(r.strikes[0]?.heal).toBe(5);
    expect(r.strikes[0]?.attackerHp).toBe(40);
  });

  it('Sol: cura según el daño final aunque sobre daño (TODO verificar)', () => {
    const r = fight({ hp: 20, special: special(SOL, 3, 0) }, { hp: 5 });
    expect(r.strikes[0]?.heal).toBe(10);
  });

  it('Aether: Luna + cura el 50 % → 35 de daño y ⌊17,5⌋ = 17 de curación', () => {
    const r = fight({ hp: 10, special: special(AETHER, 5, 0) });
    expect(r.strikes[0]?.damage).toBe(35);
    expect(r.strikes[0]?.heal).toBe(17);
  });
});

describe('Specials defensivos', () => {
  it('Pavise contra un golpe a distancia 1: ⌈20 × 50 %⌉ = 10, y vuelve al máximo', () => {
    // D: Pavise 0 → se activa → 3; luego contraataca → 2.
    const r = fight({}, { special: special(PAVISE, 3, 0) });
    expect(r.strikes[0]?.damage).toBe(10);
    expect(r.strikes[0]?.defensiveSpecial).toBe(true);
    expect(r.defender.specialCount).toBe(2);
  });

  it('Pavise no se activa contra un ataque a distancia 2 y sigue listo', () => {
    const tome = { weaponType: 'blue-tome', range: 2 } as const;
    const r = fight(tome, { ...tome, special: special(PAVISE, 3, 0) });
    expect(r.strikes[0]?.damage).toBe(20);
    expect(r.strikes[0]?.defensiveSpecial).toBe(false);
    expect(r.defender.specialCount).toBe(0);
  });

  it('Aegis no se activa contra un contraataque a distancia 1 (Close Counter)', () => {
    // A (espada, Aegis listo) ataca a un arco con Close Counter: la distancia del combate es 1.
    const r = fight(
      { special: special(AEGIS, 3, 0) },
      { weaponType: 'colorless-bow', range: 2, counterAnyRange: true },
    );
    expect(r.strikes[1]?.side).toBe('defender');
    expect(r.strikes[1]?.defensiveSpecial).toBe(false);
    expect(r.strikes[1]?.damage).toBe(10);
  });

  it('Luna contra Pavise en el mismo golpe: ⌈35 × 50 %⌉ = 18', () => {
    const r = fight({ special: special(LUNA, 3, 0) }, { special: special(PAVISE, 3, 0) });
    expect(r.strikes[0]?.damage).toBe(18);
    expect(r.strikes[0]?.offensiveSpecial).toBe(true);
    expect(r.strikes[0]?.defensiveSpecial).toBe(true);
  });
});

describe('Miracle', () => {
  it('sobrevive con 1 HP a un golpe letal, pero no a un segundo golpe', () => {
    const r = fight({ stats: { ...BASE.stats, spd: 35 } }, { hp: 10, special: special(MIRACLE, 5, 0) });
    expect(r.strikes.map((s) => s.miracle)).toEqual([true, false, false]);
    expect(r.strikes[0]?.defenderHp).toBe(1);
    expect(r.defender.hpAfter).toBe(0);
  });

  it('con exactamente 1 HP no se activa', () => {
    const r = fight({}, { hp: 1, special: special(MIRACLE, 5, 0) });
    expect(r.strikes[0]?.miracle).toBe(false);
    expect(r.defender.hpAfter).toBe(0);
  });

  it('un golpe que no es letal no lo gasta', () => {
    const r = fight({}, { hp: 40, special: special(MIRACLE, 5, 0) });
    expect(r.strikes[0]?.miracle).toBe(false);
    expect(r.defender.specialCount).toBe(0);
  });
});

describe('Specials de área (antes del combate)', () => {
  const tome = { weaponType: 'blue-tome', range: 2 } as const;

  it('⌊1,5 × (50 − 30)⌋ = 30 con los stats de fuera del combate; no deja en 0 HP', () => {
    // Fuera de combate A tiene 50 de Atk; en combate, 55. D tiene 25 HP → queda en 1.
    // Después, A golpea: 55 − 30 = 25 → D a 0. Contador de A: 0 → 4 (área) → 3 (su golpe).
    const r = fight(
      {
        ...tome,
        stats: { ...BASE.stats, atk: 55 },
        statsBeforeCombat: { ...BASE.stats, atk: 50 },
        special: special(BLAZING, 4, 0),
      },
      { ...tome, hp: 25 },
    );
    expect(r.aoeDamage).toBe(30);
    expect(r.strikes).toHaveLength(1);
    expect(r.strikes[0]?.damage).toBe(25);
    expect(r.defender.hpAfter).toBe(0);
    expect(r.attacker.specialCount).toBe(3);
  });

  it('con HP de sobra, resta el daño de área antes del primer golpe', () => {
    const r = fight({ ...tome, special: special(BLAZING, 4, 0) }, { ...tome, hp: 60 });
    expect(r.aoeDamage).toBe(30);
    expect(r.strikes[0]?.defenderHp).toBe(60 - 30 - 20);
  });

  it('no se activa si el contador no está en 0', () => {
    const r = fight({ ...tome, special: special(BLAZING, 4, 1) }, tome);
    expect(r.aoeDamage).toBeNull();
  });

  it('no le afecta el triángulo de armas', () => {
    // Tomo azul contra espada roja: en combate hay ventaja, en el área no.
    const r = fight({ ...tome, special: special(BLAZING, 4, 0) }, { weaponType: 'red-sword' });
    expect(r.aoeDamage).toBe(30);
    expect(r.strikes[0]?.damage).toBe(Math.floor(50 * 1.2) - 30);
  });

  it('si el Atk no supera la Def/Res, hace 0 (TODO verificar)', () => {
    const r = fight({ ...tome, special: special(BLAZING, 4, 0) }, { ...tome, stats: { ...BASE.stats, res: 60 } });
    expect(r.aoeDamage).toBe(0);
  });
});
