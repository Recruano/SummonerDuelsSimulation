/**
 * Dobles modernos (Potent Follow, diferencia de Spd, Hardy
 * Bearing), Special moderno (Tempo, cambios fijos del contador, fórmulas
 * nuevas, "Special listo") y curación / después del combate (curar por
 * golpe, Deep Wounds, daño y curación al empezar, sobrevivir con 1 HP,
 * estados que se dejan). Reglas: docs/mecanicas/combate.md §7–§9.
 */
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { validateSkills } from '../../src/data/validate';
import { runBattle } from '../../src/engine/battle';
import { simulateCombat, type CombatInput, type CombatStats } from '../../src/engine/combat/simulate';
import { specialDamage } from '../../src/engine/combat/specials';
import type { SkillData, SpecialEffect, StatusData } from '../../src/engine/types';
import { ALFONSE, NOWI, TEST_AXE, TEST_KNIGHT, fighter, skill } from './fixtures';

const { statusesById } = loadGameData();
const status = (id: string) => statusesById.get(id) as StatusData;

type Attacker = CombatInput['attacker'];
type Defender = CombatInput['defender'];

const A_STATS: CombatStats = { atk: 50, spd: 30, def: 30, res: 30 };
const D_STATS: CombatStats = { atk: 40, spd: 30, def: 30, res: 30 };

/** Atacante 20 de daño por golpe, defensor 10 (espadas, sin triángulo). */
function fight(attacker: Partial<Attacker> = {}, defender: Partial<Defender> = {}) {
  return simulateCombat({
    attacker: { weaponType: 'red-sword', range: 1, maxHp: 99, hp: 99, stats: A_STATS, ...attacker },
    defender: { weaponType: 'red-sword', range: 1, maxHp: 99, hp: 99, stats: D_STATS, ...defender },
  });
}
const damages = (r: ReturnType<typeof fight>) => r.strikes.map((s) => `${s.side[0]}${s.damage}`);

const POTENT = { percent: 40, percentNoFollowUp: 80, spdMargin: 25 };
const MOONBOW: SpecialEffect = { trigger: 'offensive', damage: { from: 'foe-mitigation', percent: 30 } };
const moonbow = (count: number, maxCooldown = 2) => ({ special: { effect: MOONBOW, maxCooldown, count } });

// ── A6: dobles modernos ──────────────────────────────────────────────────

describe('Potent Follow', () => {
  it('sin doble: un golpe extra del 80 % donde iría el doble', () => {
    expect(damages(fight({ potent: [POTENT] }))).toEqual(['a20', 'd10', 'a16']);
  });

  it('con doble: 40 % justo después del doble', () => {
    const r = fight({ potent: [POTENT], stats: { ...A_STATS, spd: 35 } });
    expect(damages(r)).toEqual(['a20', 'd10', 'a20', 'a8']);
    expect(r.plan.attackerPotent).toBe(40);
    expect(r.strikes[3]).toMatchObject({ followUp: true, potent: 40 });
  });

  it('necesita estar a 25 de Spd o menos de poder doblar', () => {
    // 30 < 60 + 5 − 25 = 40: no hay golpe extra.
    expect(damages(fight({ potent: [POTENT] }, { stats: { ...D_STATS, spd: 60 } }))).toEqual(['a20', 'd10', 'd10']);
    // 40 ≥ 40: sí. Va donde iría su doble: antes que el doble del rival.
    expect(damages(fight({ potent: [POTENT], stats: { ...A_STATS, spd: 40 } }, { stats: { ...D_STATS, spd: 60 } }))).toEqual([
      'a20',
      'd10',
      'a16',
      'd10',
    ]);
  });

  it('impedir el doble no impide el golpe extra (y como no dobla, es del 80 %)', () => {
    const r = fight({ potent: [POTENT], stats: { ...A_STATS, spd: 35 }, followUpModifiers: { prevented: 1 } });
    expect(damages(r)).toEqual(['a20', 'd10', 'a16']);
  });

  it('"ataca dos veces" no lo duplica y baja el % al 40', () => {
    expect(damages(fight({ potent: [POTENT], attacksTwice: true }))).toEqual(['a20', 'a20', 'd10', 'a8']);
  });

  it('con Desperation va justo después del doble inmediato', () => {
    const r = fight({ potent: [POTENT], stats: { ...A_STATS, spd: 35 }, desperation: true });
    expect(damages(r)).toEqual(['a20', 'a20', 'a8', 'd10']);
  });

  it('con doble, va siempre pegado a él: nada se mete en medio', () => {
    const fast = { ...A_STATS, spd: 35 };
    // Los dos doblan: el doble del rival va después del golpe extra.
    expect(damages(fight({ potent: [POTENT], stats: fast }, { followUpModifiers: { guaranteed: 1 } }))).toEqual([
      'a20',
      'd10',
      'a20',
      'a8',
      'd10',
    ]);
    // Con Vantage del rival y los dos doblando.
    expect(damages(fight({ potent: [POTENT], stats: fast }, { vantage: true, followUpModifiers: { guaranteed: 1 } }))).toEqual([
      'd10',
      'a20',
      'd10',
      'a20',
      'a8',
    ]);
    // Brave con doble: los dos golpes del doble y después el golpe extra.
    expect(damages(fight({ potent: [POTENT], stats: fast, attacksTwice: true }))).toEqual(['a20', 'a20', 'd10', 'a20', 'a20', 'a8']);
    // El defensor con Potent: su doble y su golpe extra, juntos al final.
    expect(damages(fight({ stats: fast }, { potent: [POTENT], followUpModifiers: { guaranteed: 1 } }))).toEqual([
      'a20',
      'd10',
      'a20',
      'd10',
      'd4',
    ]);
  });

  it('el % va después de las reducciones, fijas o %, y antes del tope', () => {
    // 20 − 5 = 15 → ⌊15 × 0,8⌋ = 12 (al revés serían 11).
    const flat = fight({ potent: [POTENT] }, { damage: { flatReductions: [{ on: 'all', amount: 500 }] } });
    expect(damages(flat)).toEqual(['a15', 'd10', 'a12']);
    expect(flat.strikes[2]!.detail).toMatchObject({ potent: -3, beforeReductions: 20, flatReduced: 5 });
    // ⌈20 × 0,7⌉ = 14 → ⌊14 × 0,4⌋ = 5 (al revés serían 6).
    const pct = fight({ potent: [POTENT], stats: { ...A_STATS, spd: 35 } }, { damage: { percentReductions: [{ on: 'all', percent: 30 }] } });
    expect(damages(pct)).toEqual(['a14', 'd10', 'a14', 'a5']);
    const capped = fight({ potent: [POTENT] }, { damage: { caps: [{ on: 'all', max: 1 }] } });
    expect(damages(capped)).toEqual(['a1', 'd10', 'a1']);
  });

  it('Deflect: sin doble normal no cuenta como ataque seguido; tras un doble normal, sí', () => {
    const deflect = { damage: { percentReductions: [{ on: 'consecutive' as const, percent: 80 }] } };
    // Desperation sin doble: el golpe extra va pegado al primero, pero hace de doble: 16 sin reducir.
    expect(damages(fight({ potent: [POTENT], desperation: true }, deflect))).toEqual(['a20', 'a16', 'd10']);
    // Con doble normal inmediato: el doble ⌈20 × 0,2⌉ = 4 y el extra ⌊4 × 0,4⌋ = 1.
    expect(damages(fight({ potent: [POTENT], desperation: true, stats: { ...A_STATS, spd: 35 } }, deflect))).toEqual([
      'a20',
      'a4',
      'a1',
      'd10',
    ]);
    // Brave con Desperation y sin doble: el 2.º golpe se reduce; el extra (40 %) no.
    expect(damages(fight({ potent: [POTENT], desperation: true, attacksTwice: true }, deflect))).toEqual(['a20', 'a4', 'a8', 'd10']);
  });

  it('con Desperation y sin doble va justo después de su primer ataque (80 %)', () => {
    expect(damages(fight({ potent: [POTENT], desperation: true }))).toEqual(['a20', 'a16', 'd10']);
  });

  it('activa el Special como un doble normal', () => {
    // Moonbow con contador 2: baja a 1 al golpear y a 0 al recibir; el golpe extra lo activa.
    const r = fight({ potent: [POTENT], ...moonbow(2) });
    expect(r.strikes[2]).toMatchObject({ potent: 80, offensiveSpecial: true });
    // (20 + 9 de Moonbow) × 80 % = 23.
    expect(r.strikes[2]!.damage).toBe(23);
  });

  it('el defensor solo lo hace si contraataca', () => {
    expect(damages(fight({}, { potent: [POTENT] }))).toEqual(['a20', 'd10', 'd8']);
    expect(damages(fight({}, { potent: [POTENT], counterPrevented: true }))).toEqual(['a20']);
  });

  it('solo vale el mayor % y cuenta como ataque doble para las reducciones', () => {
    const r = fight(
      { potent: [POTENT, { percent: 50, percentNoFollowUp: 100, spdMargin: 25 }] },
      { damage: { percentReductions: [{ on: 'follow-up', percent: 50 }] } },
    );
    // 20 × 0,5 = 10 → × 100 % = 10.
    expect(damages(r)).toEqual(['a20', 'd10', 'a10']);
  });
});

describe('diferencia de Spd para el doble', () => {
  it('"+10 para el rival" impide un doble de 5 de diferencia', () => {
    const atk = (statuses: StatusData[]) =>
      runBattle(fighter(ALFONSE, ['silver-sword-plus'], { bonuses: { spd: 12 } }), fighter(ALFONSE, ['silver-sword-plus'], { statuses }));
    expect(atk([]).combat.plan.attackerFollowUp).toBe(true);
    expect(atk([status('spd-difference-foe-follow-up-plus-10')]).combat.plan.attackerFollowUp).toBe(false);
  });

  it('Frozen: la unidad necesita X más y el rival X menos (X = 10 + diferencia de Def × 2)', () => {
    const frozen = (extra = {}) =>
      runBattle(fighter(ALFONSE, ['silver-sword-plus'], { statuses: [status('frozen')], ...extra }), fighter(ALFONSE, ['silver-sword-plus']));
    // Def iguales: X = 10. Misma Spd: el rival necesita 5 − 10 = −5 y dobla.
    const even = frozen();
    expect(even.attacker.skills.followUpSpdDifference).toBe(10);
    expect(even.defender.skills.followUpSpdDifference).toBe(-10);
    expect(even.combat.plan.defenderFollowUp).toBe(true);
    // Def del rival 6 mayor: X = 10 + 12 = 22.
    const weak = frozen({ penalties: { def: 6 } });
    expect(weak.attacker.skills.followUpSpdDifference).toBe(22);
    expect(weak.defender.skills.followUpSpdDifference).toBe(-22);
  });
});

describe('Hardy Bearing', () => {
  it('anula Vantage del rival', () => {
    const vantage = fighter(ALFONSE, ['silver-sword-plus', 'vantage-3'], { hp: 10 });
    const plain = runBattle(fighter(ALFONSE, ['silver-sword-plus']), vantage);
    expect(plain.combat.strikes[0]!.side).toBe('defender');
    const hardy = runBattle(fighter(ALFONSE, ['silver-sword-plus', 'hardy-bearing-3']), vantage);
    expect(hardy.combat.strikes[0]!.side).toBe('attacker');
  });
});

// ── A7: Special moderno ──────────────────────────────────────────────────

describe('cambios fijos del contador de Special', () => {
  it('"contador −2 antes de su primer ataque" lo deja listo para ese golpe', () => {
    const r = fight({ ...moonbow(2), specialCountChanges: [{ striker: 'self', which: 'first-attack', change: -2 }] });
    expect(r.strikes[0]!.offensiveSpecial).toBe(true);
    // 20 + 30 % de 30 = 9.
    expect(r.strikes[0]!.damage).toBe(29);
  });

  it('antes del primer ataque del rival (Counter Fighter) y antes del primer doble (Pulse Follow)', () => {
    const r = fight(
      { ...moonbow(3, 3), stats: { ...A_STATS, spd: 35 }, specialCountChanges: [{ striker: 'self', which: 'first-follow-up', change: -2 }] },
      { ...moonbow(3, 3), specialCountChanges: [{ striker: 'foe', which: 'first-attack', change: -2 }] },
    );
    // Defensor: 3 − 2 = 1 antes del primer golpe del atacante → 0 al recibir: se activa al contraatacar.
    // Atacante: 3 → 2 (golpea) → 1 (recibe) → −2 = 0 antes del doble: se activa.
    expect(r.strikes.map((s) => s.offensiveSpecial)).toEqual([false, true, true]);
    expect(r.strikes[0]!.countsBefore.defender).toBe(1);
  });

  it('no pasa del máximo ni baja de 0, y la carga no lo cambia', () => {
    const r = fight({ ...moonbow(2), specialCountChanges: [{ striker: 'self', which: 'first-attack', change: 3 }] });
    expect(r.strikes[0]!.countsBefore.attacker).toBe(2);
    const low = fight({ ...moonbow(1), specialChargeOnAttack: -1, specialCountChanges: [{ striker: 'self', which: 'first-attack', change: -5 }] });
    expect(low.strikes[0]!.countsBefore.attacker).toBe(0);
  });

  it('Twofold Pulse (data/): Atk/Spd + cooldown máximo + 2 y contador −1 / −2', () => {
    // Moonbow 2: −1 antes del primer ataque → 1; al golpear, 0; −2 antes del doble (sigue en 0) → se activa.
    const r = runBattle(
      fighter(ALFONSE, ['silver-sword-plus', 'moonbow', 'twofold-pulse'], { bonuses: { spd: 12 } }),
      fighter(ALFONSE, ['silver-sword-plus']),
    );
    expect(r.attacker.combatStats.atk - r.attacker.statsBeforeCombat.atk).toBe(2 + 2);
    expect(r.combat.strikes.map((s) => s.countsBefore.attacker)).toEqual([1, 0, 0]);
    expect(r.combat.strikes.map((s) => s.offensiveSpecial)).toEqual([false, false, true]);
  });

  it('Atk/Spd Scowl 4 (data/): contador del rival +1 antes de su primer ataque si la Res lo permite', () => {
    const scowl = (res: number) =>
      runBattle(
        fighter(ALFONSE, ['silver-sword-plus', 'moonbow']),
        fighter(NOWI, [{ ...skill('silver-sword-plus'), canUseWeapon: ['blue-breath'] } as never, 'atk-spd-scowl-4'], {
          bonuses: { res: res },
          specialCount: 0,
        }),
      );
    // Sin Res suficiente: el rival (Alfonse) no tiene Special listo para cambiar; lo que cambia es el suyo.
    const r = scowl(30);
    expect(r.defender.skills.specialCountChanges).toEqual([]);
    expect(r.attacker.skills.specialCountChanges).toEqual([{ striker: 'self', which: 'first-attack', change: 1 }]);
    expect(scowl(0).attacker.skills.specialCountChanges.length).toBeLessThanOrEqual(1);
  });
});

describe('Tempo: anular la carga ±1', () => {
  const alfonse = (skills: string[], extra = {}) => fighter(ALFONSE, ['silver-sword-plus', ...skills], extra);

  it('neutraliza el +1 del rival y el −1 propio; lo demás se compensa como siempre', () => {
    // Atacante: Heavy Blade 3 (+1) y Guard (−1) = 0.
    const attacker = alfonse(['heavy-blade-3'], { statuses: [status('guard')], bonuses: { atk: 6 } });
    expect(runBattle(attacker, alfonse([])).attacker.skills.specialChargeOnAttack).toBe(0);
    // El rival con Tempo anula el +1 → queda −1.
    expect(runBattle(attacker, alfonse(['atk-def-tempo-3'])).attacker.skills.specialChargeOnAttack).toBe(-1);
  });

  it('con Tempo propio, Guard no le quita carga', () => {
    const r = runBattle(fighter(ALFONSE, ['silver-sword-plus', 'atk-def-tempo-3'], { statuses: [status('guard')] }), alfonse([]));
    expect(r.attacker.skills.specialChargeOnAttack).toBe(0);
    expect(r.attacker.skills.specialChargeWhenAttacked).toBe(0);
  });
});

describe('fórmulas nuevas de Special', () => {
  const ctx = {
    baseDamage: 20,
    unitStats: { atk: 50, spd: 40, def: 30, res: 30 },
    foeMitigation: 30,
    unitMaxHp: 40,
    unitHp: 40,
    foeStats: { atk: 45, spd: 30, def: 30, res: 30 },
  };

  it('stat del rival, con otro % contra dragones y bestias (Ruptured Sky)', () => {
    const f = { from: 'foe-stat', stat: 'atk', percent: 20, against: { families: ['breath', 'beast'], percent: 40 } } as const;
    expect(specialDamage(f, { ...ctx, foeFamily: 'sword' })).toBe(900);
    expect(specialDamage(f, { ...ctx, foeFamily: 'breath' })).toBe(1800);
  });

  it('varias fórmulas se suman (Lunar Flash II) y la fija', () => {
    const list = [
      { from: 'foe-mitigation', percent: 20 },
      { from: 'unit-stat', stat: 'spd', percent: 20 },
    ] as const;
    expect(specialDamage(list, ctx)).toBe(600 + 800);
    expect(specialDamage({ from: 'flat', amount: 10 }, ctx)).toBe(1000);
  });

  it('Lunar Flash II anula las reducciones % del rival solo al activarse', () => {
    const reduction = { damage: { percentReductions: [{ on: 'all' as const, percent: 50 }] } };
    const special: SpecialEffect = { trigger: 'offensive', damage: { from: 'flat', amount: 0 } };
    const r = fight(
      { special: { effect: special, maxCooldown: 2, count: 0 }, damage: { neutralizeFoeReductionsOn: ['attacker-special'] }, stats: { ...A_STATS, spd: 35 } },
      reduction,
    );
    // Con Special: 20 sin reducir; doble sin Special: 10.
    expect(damages(r)).toEqual(['a20', 'd10', 'a10']);
  });
});

describe('"Special listo o ya activado"', () => {
  it('daño extra (Potent Finish) mientras el Special está listo o tras activarse', () => {
    const r = fight({
      ...moonbow(1),
      stats: { ...A_STATS, spd: 35 },
      damage: { boosts: [{ on: 'attacker-special-ready', amount: 1500 }] },
    });
    // 1.º: contador 1, nada. 2.º (doble): listo → Moonbow + 15.
    expect(damages(r)).toEqual(['a20', 'd10', 'a44']);
  });

  it('Armored Beacon: −40 % al siguiente ataque del rival, una vez, sin que la anulen', () => {
    const r = fight(
      { stats: { ...A_STATS, spd: 35 }, range: 2, weaponType: 'red-tome' },
      {
        ...moonbow(0),
        counterAnyRange: true,
        damage: {
          percentReductions: [{ on: 'either-special-ready', percent: 40, times: 1, fromSpecial: true }],
          reductionsNeutralized: true,
        },
      },
    );
    // Contra tomo: Res 30. 1.º golpe: 20 × 0,6 = 12; el doble ya no.
    expect(damages(r)).toEqual(['a12', 'd19', 'a20']);
  });
});

// ── A8: curación y después del combate ───────────────────────────────────

describe('curación en combate y Deep Wounds', () => {
  it('"cura 7 al hacer daño"; con Deep Wounds, nada; reducido al 50 %, la mitad hacia arriba', () => {
    const heal = [{ on: 'all' as const, fixed: 7, percentOfDamage: 0 }];
    expect(fight({ hp: 50, healOnHit: heal }).strikes[0]!.heal).toBe(7);
    expect(fight({ hp: 50, healOnHit: heal, healingPrevented: true }).strikes[0]!.heal).toBe(0);
    expect(fight({ hp: 50, healOnHit: heal, healingPrevented: true, healingReduction: 50 }).strikes[0]!.heal).toBe(4);
  });

  it('% del daño solo con Special (Special Fighter 4)', () => {
    const r = fight({ hp: 50, ...moonbow(0), healOnHit: [{ on: 'special', fixed: 0, percentOfDamage: 30 }] });
    // Moonbow: 29 de daño → 8.
    expect(r.strikes[0]!.heal).toBe(8);
    expect(r.strikes[1]!.heal).toBe(0);
  });

  it('un golpe que hace 0 de daño también cura', () => {
    const r = fight({ hp: 50, stats: { ...A_STATS, atk: 20 }, healOnHit: [{ on: 'all', fixed: 7, percentOfDamage: 0 }] });
    expect(r.strikes[0]!.damage).toBe(0);
    expect(r.strikes[0]!.heal).toBe(7);
  });
});

describe('daño y curación al empezar el combate', () => {
  it('daño sin reducciones que no baja de 1 HP; la curación va después', () => {
    const r = fight({}, { hp: 5, combatBeginsDamage: 7, combatBeginsHeal: 3 });
    expect(r.defender.combatBeginsDamage).toBe(4);
    expect(r.defender.combatBeginsHeal).toBe(3);
    expect(r.strikes[0]!.defenderHp).toBe(0);
  });

  it("Assassin's Strike hace 7 al empezar; Imbue cura después, a la mitad con Deep Wounds", () => {
    const run = (statuses: StatusData[]) =>
      runBattle(fighter(ALFONSE, ['silver-sword-plus', 'assassins-strike']), fighter(ALFONSE, ['silver-sword-plus'], { hp: 20, statuses }));
    const plain = run([status('imbue')]);
    const heal = Math.floor((plain.defender.maxHp * 40) / 100);
    expect(plain.combat.defender.combatBeginsDamage).toBe(7);
    expect(plain.combat.defender.combatBeginsHeal).toBe(heal);
    // Con Deep Wounds, Imbue reduce su efecto a la mitad: cura ⌈heal / 2⌉.
    expect(run([status('imbue'), status('deep-wounds')]).combat.defender.combatBeginsHeal).toBe(Math.ceil(heal / 2));
    // Sin Imbue, Deep Wounds no deja curar nada (aquí no hay curación).
    expect(run([status('deep-wounds')]).combat.defender.combatBeginsHeal).toBe(0);
  });
});

describe('sobrevivir con 1 HP sin Special', () => {
  it('una vez por combate, antes que Miracle y sin gastar su contador', () => {
    const miracle: SpecialEffect = { trigger: 'miracle' };
    const r = fight(
      { stats: { ...A_STATS, atk: 80, spd: 35 } },
      { hp: 40, survive: true, special: { effect: miracle, maxCooldown: 5, count: 0 } },
    );
    // Los dos podían activarse: va el que no es Special y Miracle sigue listo.
    expect(r.strikes[0]).toMatchObject({ survived: true, miracle: false, defenderHp: 1 });
    expect(r.strikes[1]!.countsBefore.defender).toBe(0);
    // Con 1 HP ya no se puede sobrevivir (los dos piden más de 1 HP).
    expect(r.strikes[2]).toMatchObject({ survived: false, miracle: false, defenderHp: 0 });
  });

  it('si ya lo usó, el siguiente golpe letal puede activar Miracle', () => {
    const miracle: SpecialEffect = { trigger: 'miracle' };
    const lethal = fight(
      { stats: { ...A_STATS, atk: 80, spd: 35 } },
      { hp: 40, survive: true, special: { effect: miracle, maxCooldown: 5, count: 0 }, healOnHit: [{ on: 'all', fixed: 30, percentOfDamage: 0 }] },
    );
    // 50 de daño: survive → 1; cura 30 → 31; el doble (50) es letal → Miracle.
    expect(lethal.strikes.map((s) => [s.survived, s.miracle])).toEqual([
      [true, false],
      [false, false],
      [false, true],
    ]);
  });

  it('Fatal Smoke 4 lo anula', () => {
    const wild = fighter(ALFONSE, ['silver-sword-plus', 'wild-at-heart']);
    expect(runBattle(fighter(ALFONSE, ['silver-sword-plus']), wild).defender.skills.survive).toBe(true);
    expect(runBattle(fighter(ALFONSE, ['silver-sword-plus', 'fatal-smoke-4']), wild).defender.skills.survive).toBe(false);
  });
});

describe('después del combate', () => {
  it('Special Spiral 4: contador −2 solo si su Special se activó', () => {
    const spiral = (count: number) =>
      runBattle(
        fighter(ALFONSE, ['silver-sword-plus', 'moonbow', 'special-spiral-4'], { specialCount: count }),
        fighter(TEST_KNIGHT, [TEST_AXE], { statuses: [status('counterattacks-disrupted')] }),
      );
    const used = spiral(0);
    expect(used.combat.attacker.specialTriggered).toBe(true);
    expect(used.attacker.specialCountEnd).toBe(Math.max(0, (used.combat.attacker.specialCount ?? 0) - 2));
    const unused = spiral(2);
    expect(unused.combat.attacker.specialTriggered).toBe(false);
    expect(unused.attacker.specialCountEnd).toBe(unused.combat.attacker.specialCount);
  });

  it('Fatal Smoke 4 deja Deep Wounds y la anulación de "sobrevivir"', () => {
    const r = runBattle(fighter(ALFONSE, ['silver-sword-plus', 'fatal-smoke-4']), fighter(ALFONSE, ['silver-sword-plus']));
    expect(r.defender.statusesAfterCombat).toEqual(['deep-wounds', 'neutralize-survive-1-hp']);
    expect(r.attacker.statusesAfterCombat).toEqual([]);
  });

  it("Prof's Guidance Skill: contador −1 después del combate, sin pasar de 0", () => {
    const r = runBattle(
      fighter(ALFONSE, ['silver-sword-plus', 'moonbow'], { statuses: [status('profs-guidance-skill')] }),
      fighter(TEST_KNIGHT, [TEST_AXE]),
    );
    expect(r.attacker.specialCountEnd).toBe(Math.max(0, (r.combat.attacker.specialCount ?? 0) - 1));
  });

  it('"Si la unidad atacó" (attacked): no actúa si no llegó a dar ningún golpe', () => {
    // Skill ficticia: si atacó, después del combate deja Gravity y recibe 4.
    const AFTER: SkillData = {
      id: 'test-attacked',
      name: 'Test Attacked',
      wikiPage: '(ficticio)',
      slot: 'c',
      exclusive: false,
      effects: [
        {
          when: 'after-combat',
          if: { type: 'attacked' },
          then: [
            { type: 'inflict-status', target: 'foe', status: 'gravity' },
            { type: 'damage', target: 'unit', amount: 4 },
          ],
        },
      ],
    };
    // El defensor contraataca, o no si tiene "Counterattacks disrupted".
    const run = (disrupted: boolean) =>
      runBattle(
        fighter(ALFONSE, ['silver-sword-plus']),
        fighter(ALFONSE, ['silver-sword-plus', AFTER], disrupted ? { statuses: [status('counterattacks-disrupted')] } : {}),
      );
    const hit = run(false);
    expect(hit.attacker.statusesAfterCombat).toEqual(['gravity']);
    expect(hit.defender.hpFinal).toBe(hit.defender.hpAfterCombat - 4);
    const quiet = run(true);
    expect(quiet.attacker.statusesAfterCombat).toEqual([]);
    expect(quiet.defender.hpFinal).toBe(quiet.defender.hpAfterCombat);
  });

  it('Deep Wounds bloquea la curación de después; En Garde, el daño', () => {
    // Skill ficticia: después del combate cura 7 a la unidad y hace 7 al rival.
    const AFTER: SkillData = {
      id: 'test-after',
      name: 'Test After',
      wikiPage: '(ficticio)',
      slot: 'c',
      exclusive: false,
      effects: [
        {
          when: 'after-combat',
          then: [
            { type: 'heal', target: 'unit', amount: 7 },
            { type: 'damage', target: 'foe', amount: 7 },
          ],
        },
      ],
    };
    const run = (mine: StatusData[], theirs: StatusData[]) =>
      runBattle(fighter(ALFONSE, ['silver-sword-plus', AFTER], { hp: 30, statuses: mine }), fighter(ALFONSE, ['silver-sword-plus'], { statuses: theirs }));
    const plain = run([], []);
    expect(plain.attacker.hpFinal).toBe(plain.attacker.hpAfterCombat + 7);
    expect(plain.defender.hpFinal).toBe(plain.defender.hpAfterCombat - 7);
    const wounded = run([status('deep-wounds')], [status('en-garde')]);
    expect(wounded.attacker.hpFinal).toBe(wounded.attacker.hpAfterCombat);
    expect(wounded.defender.hpFinal).toBe(wounded.defender.hpAfterCombat);
  });
});

// ── Validación ───────────────────────────────────────────────────────────

describe('validación de estos efectos', () => {
  const base = { id: 'x', name: 'X', wikiPage: 'X', slot: 'b', exclusive: false };
  const check = (effects: unknown[]) => validateSkills([{ ...base, effects }]);
  const during = (then: unknown[], cond?: unknown) => ({ when: 'during-combat', ...(cond ? { if: cond } : {}), then });

  it('acepta los efectos nuevos bien formados', () => {
    const r = check([
      during(
        [
          { type: 'vantage', target: 'foe' },
          { type: 'disable-priority-changes' },
          { type: 'follow-up-spd-difference', target: 'foe', amount: 10 },
          { type: 'potent-follow', percent: 40, percentNoFollowUp: 80, spdMargin: 25 },
          { type: 'neutralize-special-charge', what: 'bonus', of: 'foe' },
          { type: 'special-count', target: 'unit', change: -1, before: 'unit-first-attack' },
          { type: 'heal-on-hit', percentOfDamage: 30, on: 'special' },
          { type: 'prevent-healing', target: 'foe', when: 'both' },
          { type: 'reduce-healing-prevention', percent: 50 },
          { type: 'combat-begins-damage', target: 'foe', amount: 7 },
          { type: 'combat-begins-heal', percentOfMaxHp: 40 },
          { type: 'survive-lethal' },
          { type: 'neutralize-survive', of: 'foe' },
          { type: 'nullify-out-of-combat-damage' },
          { type: 'damage-reduction', percent: 40, on: 'either-special-ready', once: true },
          { type: 'damage-boost', amount: 15, on: 'special-ready' },
          { type: 'neutralize-damage-reduction', of: 'foe', on: 'special' },
        ],
        { type: 'all', of: [{ type: 'special-trigger', trigger: 'offensive' }, { type: 'special-accelerated' }, { type: 'attacks-twice' }] },
      ),
      {
        when: 'after-combat',
        if: { type: 'special-triggered' },
        then: [
          { type: 'special-count', target: 'unit', change: -2 },
          { type: 'inflict-status', target: 'foe', status: 'deep-wounds' },
        ],
      },
    ]);
    expect(r.errors).toEqual([]);
  });

  it('rechaza special-triggered en combate y efectos mal formados', () => {
    expect(check([during([{ type: 'survive-lethal' }], { type: 'special-triggered' })]).errors.join()).toContain('after-combat');
    expect(check([during([{ type: 'survive-lethal' }], { type: 'attacked' })]).errors.join()).toContain('after-combat');
    expect(check([during([{ type: 'special-count', target: 'unit', change: 0, before: 'unit-first-attack' }])]).ok).toBe(false);
    expect(check([during([{ type: 'heal-on-hit' }])]).ok).toBe(false);
    expect(check([during([{ type: 'neutralize-damage-reduction', of: 'unit', on: 'special' }])]).ok).toBe(false);
  });
});
