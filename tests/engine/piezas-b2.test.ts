/**
 * Piezas del motor que piden skills concretas del catálogo.
 * Formato: docs/mecanicas/skills.md; reglas: docs/mecanicas/combate.md.
 */
import { describe, expect, it } from 'vitest';
import { simulateCombat, type CombatInput, type CombatStats } from '../../src/engine/combat/simulate';
import { runBattle } from '../../src/engine/battle';
import { validateSkills } from '../../src/data/validate';
import { resolveSkills } from '../../src/engine/skills/resolve';
import { triangleDirection } from '../../src/engine/triangle';
import type { CombatEffect, NearbyUnit, SkillCondition, SkillData, SkillEffectBlock, SpecialEffect } from '../../src/engine/types';
import { TEST_AXE, TEST_KNIGHT, fighter } from './fixtures';
import { data, foe, side, type SideOptions } from './skill-check';

let n = 0;
function custom(effects: SkillEffectBlock[]): SkillData {
  const s = { id: `prueba-${++n}`, name: 'Prueba', wikiPage: 'Prueba', slot: 'a', exclusive: false, effects } as SkillData;
  const checked = validateSkills([s], ['a']);
  expect(checked.errors).toEqual([]);
  return s;
}
const block = (then: CombatEffect[], cond?: SkillCondition): SkillEffectBlock => ({
  when: 'during-combat',
  ...(cond ? { if: cond } : {}),
  then,
});
const ATK5: CombatEffect = { type: 'stat-boost', stats: { atk: 5 } };

/** ¿Se cumple la condición para el atacante? (Atk +5 si se cumple.) */
function holds(cond: SkillCondition, unit: SideOptions = {}, rival: SideOptions = {}): boolean {
  const u = side([custom([block([ATK5], cond)])], unit);
  return resolveSkills(u, foe(rival)).attacker.stats.atk === u.stats.atk + 5;
}

/** Atk que suma un valor calculado. */
function amount(term: object, unit: SideOptions = {}, rival: SideOptions = {}): number {
  const u = side([custom([block([{ type: 'stat-boost', stats: { atk: { terms: [term as never] } } }])])], unit);
  return resolveSkills(u, foe(rival)).attacker.stats.atk - u.stats.atk;
}

const allies = (...list: Partial<NearbyUnit>[]) => ({ situation: { allies: list.map((a) => ({ distance: 1, ...a })) } });

describe('condiciones y filtros', () => {
  it('pareja de apoyo y aliado objetivo', () => {
    const near: SkillCondition = { type: 'allies-within', distance: 2, partner: true, op: '>=', count: 1 };
    expect(holds(near, allies({ distance: 2, partner: true }))).toBe(true);
    expect(holds(near, allies({ distance: 3, partner: true }, { distance: 1 }))).toBe(false);
    const target: SkillCondition = { type: 'allies-within', distance: 3, target: true, op: '>=', count: 1 };
    expect(holds(target, allies({ target: true }))).toBe(true);
    expect(holds(target, allies({ partner: true }))).toBe(true);
    expect(holds(target, allies({}))).toBe(false);
  });

  it('aliados por stats: valor fijo o comparado con la unidad', () => {
    const more: SkillCondition = { type: 'allies-within', distance: 2, statIs: { key: 'def', op: '>' }, op: '>=', count: 1 };
    // La unidad de prueba tiene Def 20.
    expect(holds(more, allies({ stats: { def: 21 } }))).toBe(true);
    expect(holds(more, allies({ stats: { def: 20 } }))).toBe(false);
    expect(holds(more, allies({}))).toBe(false);
    const fast: SkillCondition = { type: 'allies-within', statIs: { key: 'spd', op: '>=', value: 40 }, op: '>=', count: 1 };
    expect(holds(fast, allies({ distance: 5, stats: { spd: 40 } }))).toBe(true);
  });

  it('tipo de movimiento de la unidad y del rival', () => {
    expect(holds({ type: 'move-type', who: 'foe', types: ['armored', 'cavalry'] }, {}, { moveType: 'cavalry' })).toBe(true);
    expect(holds({ type: 'move-type', who: 'foe', types: ['armored', 'cavalry'] }, {}, { moveType: 'flying' })).toBe(false);
    expect(holds({ type: 'move-type', types: ['infantry'] }, { moveType: 'infantry' })).toBe(true);
  });

  it('aura solo para la pareja de apoyo de quien la lleva', () => {
    const aura: SkillEffectBlock = { ...block([ATK5], { type: 'owner-relation', is: 'partner' }), aura: { to: 'allies', within: 2 } } as SkillEffectBlock;
    const s = custom([aura]);
    const atk = (ally: Partial<NearbyUnit>) => resolveSkills(side([], allies({ skills: [s], ...ally })), foe()).attacker.stats.atk - 40;
    expect(atk({ partner: true })).toBe(5);
    expect(atk({})).toBe(0);
    expect(atk({ partner: true, distance: 3 })).toBe(0);
  });

  it('puede atacar y hace doble: se miran cuando lo demás ya está decidido', () => {
    const counters: SkillCondition = { type: 'can-attack', who: 'foe' };
    // El rival de prueba es de alcance 1: contraataca a la espada y no al arco.
    expect(holds(counters)).toBe(true);
    const u = side([custom([block([{ type: 'guarantee-follow-up' }], counters), block([{ type: 'prevent-counter', target: 'foe' }])])]);
    expect(resolveSkills(u, foe()).attacker.guaranteedFollowUps).toBe(0);
    // Doble garantizado por otra skill, y reducción solo si el rival hace doble.
    const cut = custom([block([{ type: 'damage-reduction', percent: 50, on: 'first-attack' }], { type: 'makes-follow-up', who: 'foe' })]);
    const reductions = (rival: SkillData[]) => {
      const r = resolveSkills(side([cut]), side(rival, { weapon: 'blue-lance' }));
      return r.attacker.damage.percentReductions.length;
    };
    expect(reductions([])).toBe(0);
    expect(reductions([custom([block([{ type: 'guarantee-follow-up' }])])])).toBe(1);
    expect(reductions([custom([block([{ type: 'follow-up-spd-difference', target: 'unit', amount: -5 }])])])).toBe(1);
  });

  it('efectividad del rival contra un tipo', () => {
    const cond: SkillCondition = { type: 'has-effectiveness', who: 'foe', against: 'breath' };
    const dragonslayer = custom([block([{ type: 'effective-against', targets: ['breath'] }])]);
    expect(holds(cond)).toBe(false);
    const u = side([custom([block([{ type: 'damage-boost', amount: 5 }], cond)])]);
    expect(resolveSkills(side([dragonslayer]), u).defender.damage.boosts).toHaveLength(1);
  });
});

describe('valores calculados', () => {
  it('HP y contador al empezar el combate, Dragonflowers y juegos de origen', () => {
    expect(amount({ hp: 'start', who: 'unit', percent: 25 }, { hp: 38, maxHp: 40 })).toBe(9);
    expect(amount({ maxHp: true, who: 'unit' }, { hp: 38, maxHp: 40 })).toBe(40);
    const special = { trigger: 'offensive' as const, maxCooldown: 4, baseCooldown: 4, count: 3 };
    expect(amount({ specialCount: 'start', who: 'unit' }, { special })).toBe(3);
    expect(amount({ specialCount: 'start', who: 'unit' })).toBe(0);
    expect(amount({ dragonflowers: true, percent: 200 }, { dragonflowers: 5 })).toBe(10);
    const team = allies({ titles: ['Awakening'] }, { distance: 3, titles: ['Awakening', 'Fates'] }, { distance: 4, titles: ['Echoes'] });
    expect(amount({ count: 'titles', within: 3 }, team)).toBe(2);
    expect(amount({ count: 'titles' }, team)).toBe(3);
  });
});

// ── Golpe a golpe ────────────────────────────────────────────────────────

type Attacker = CombatInput['attacker'];
type Defender = CombatInput['defender'];
const A: CombatStats = { atk: 50, spd: 30, def: 30, res: 30 };
const D: CombatStats = { atk: 40, spd: 30, def: 30, res: 30 };
/** Atacante 20 de daño por golpe, defensor 10. */
function fight(attacker: Partial<Attacker> = {}, defender: Partial<Defender> = {}) {
  return simulateCombat({
    attacker: { weaponType: 'red-sword', range: 1, maxHp: 99, hp: 99, stats: A, ...attacker },
    defender: { weaponType: 'red-sword', range: 1, maxHp: 99, hp: 99, stats: D, ...defender },
  });
}
const damages = (r: ReturnType<typeof fight>) => r.strikes.map((s) => `${s.side[0]}${s.damage}`);
const special = (effect: SpecialEffect, count: number, maxCooldown = 3) => ({ special: { effect, maxCooldown, count } });
const PLUS10: SpecialEffect = { trigger: 'offensive', damage: { from: 'flat', amount: 10 } };
const HALF: SpecialEffect = { trigger: 'defensive', reducePercent: 50, distance: 1 };

describe('daño', () => {
  it('como mínimo 1 de daño, aunque las reducciones lo dejen en 0', () => {
    const r = fight({ stats: { ...A, atk: 10 }, damage: { damageFloor: 1 } }, { damage: { flatReductions: [{ on: 'all', amount: 900 }] } });
    expect(damages(r)).toEqual(['a1', 'd10']);
    expect(r.strikes[0]?.detail.floored).toBe(1);
  });

  it('sube hasta los HP del rival − 1, antes de las reducciones', () => {
    const bane = { damage: { raiseToFoeHp: ['attacker-special' as const] }, ...special(PLUS10, 0) };
    expect(damages(fight(bane))).toEqual(['a98', 'd10']);
    expect(damages(fight(bane, { damage: { percentReductions: [{ on: 'all', percent: 50 }] } }))).toEqual(['a49', 'd10']);
    // Con más daño que eso, no cambia nada.
    expect(damages(fight(bane, { hp: 20 }))).toEqual(['a30']);
    const first = { damage: { raiseToFoeHp: ['first-attack' as const] }, stats: { ...A, spd: 35 } };
    expect(damages(fight(first))).toEqual(['a98', 'd10', 'a20']);
  });

  it('sus golpes se calculan al 80 %', () => {
    expect(damages(fight({ damage: { damageScales: [80] } }))).toEqual(['a16', 'd10']);
  });

  it('"el daño se calcula al X %" va después de las reducciones, como Potent Follow', () => {
    // 20 − 10 % = 18; menos 6 = 12; la mitad, 6. Con la mitad antes daría 3.
    const cuts = { damage: { percentReductions: [{ on: 'all' as const, percent: 10 }], flatReductions: [{ on: 'all' as const, amount: 600 }] } };
    const hit = fight({ damage: { damageScales: [50] } }, cuts).strikes[0]!;
    expect([hit.damage, hit.detail.beforeReductions, hit.detail.scaled]).toEqual([6, 20, -6]);
  });

  it('daño extra por los HP que le faltan en ese momento, con tope', () => {
    const boost = { damage: { missingHpBoosts: [{ percent: 100, max: 30, on: 'all' as const }] } };
    // Empieza con 5 HP menos; el contraataque le quita 10 antes de su doble.
    expect(damages(fight({ ...boost, hp: 94, stats: { ...A, spd: 35 } }))).toEqual(['a25', 'd10', 'a35']);
    expect(damages(fight({ ...boost, hp: 50 }))).toEqual(['a50', 'd10']);
  });

  it('reduce el daño del rival en el daño que le ha hecho, entre un mínimo y un máximo', () => {
    const cut = (min: number, max: number) => ({ damage: { dealtReductions: [{ min, max, on: 'all' as const }] } });
    const rival = { stats: { ...D, atk: 65 } };
    expect(damages(fight(cut(0, 99), rival))).toEqual(['a20', 'd15']);
    expect(damages(fight(cut(10, 12), rival))).toEqual(['a20', 'd23']);
  });
});

describe('Specials', () => {
  it('el rival no puede activar Specials en combate', () => {
    expect(damages(fight({}, { ...special(PLUS10, 0), specialPrevented: true }))).toEqual(['a20', 'd10']);
    expect(damages(fight({}, { ...special(HALF, 0), specialPrevented: true }))).toEqual(['a20', 'd10']);
    const miracle = { ...special({ trigger: 'miracle' }, 0), hp: 15 };
    expect(fight({}, miracle).defender.hpAfter).toBe(1);
    expect(fight({}, { ...miracle, specialPrevented: true }).defender.hpAfter).toBe(0);
  });

  it('su Special impide los que activaría ese golpe', () => {
    const first = { preventsFoeSpecialOn: ['unit-special' as const] };
    expect(damages(fight({ ...first, ...special(PLUS10, 0) }, special(HALF, 0)))).toEqual(['a30', 'd10']);
    expect(damages(fight({ ...first, ...special(PLUS10, 3) }, special(HALF, 0)))).toEqual(['a10', 'd10']);
    // Solo en el doble.
    const double = { preventsFoeSpecialOn: ['unit-special-follow-up' as const] };
    expect(damages(fight({ ...double, ...special(PLUS10, 0) }, special(HALF, 0)))).toEqual(['a15', 'd10']);
  });

  it('el siguiente golpe después de su Special defensivo', () => {
    const mirror = {
      ...special(HALF, 0),
      damage: {
        boosts: [{ on: 'after-defensive-special' as const, amount: 800 }],
        damageFromReduction: [{ from: 'unit-special' as const, min: 12 }],
        neutralizeFoeReductionsOn: ['after-defensive-special' as const],
      },
    };
    const guard = { damage: { percentReductions: [{ on: 'all' as const, percent: 50 }] } };
    // Recibe 10 de 20 (−10, mínimo 12): 10 + 8 + 12, sin la reducción del atacante. Su doble, ya normal.
    expect(damages(fight(guard, { ...mirror, stats: { ...D, spd: 35 } }))).toEqual(['a10', 'd30', 'd5']);
  });

  it('contador −1 antes de cada golpe o de cada golpe del doble', () => {
    const count = (which: 'every-hit' | 'every-follow-up') =>
      fight({
        ...special(PLUS10, 3, 5),
        stats: { ...A, spd: 35 },
        attacksTwice: true,
        specialCountChanges: [{ striker: 'self', which, change: -1 }],
      }).strikes.map((s) => (s.side === 'attacker' ? s.countsBefore.attacker : null));
    // Cada golpe, además, lo carga 1 (también el que recibe).
    expect(count('every-hit')).toEqual([2, 0, null, 3, 1]);
    expect(count('every-follow-up')).toEqual([3, 2, null, 0, 4]);
  });

  it('Potent Follow al 100 % si el Special está listo cuando llega', () => {
    const potent = { potent: [{ percent: 80 }], potentRaiseIfReady: 100 };
    expect(damages(fight({ ...potent, ...special(PLUS10, 3) }))).toEqual(['a20', 'd10', 'a16']);
    expect(damages(fight({ ...potent, ...special(PLUS10, 2) }))).toEqual(['a20', 'd10', 'a30']);
  });
});

describe('después del combate y de principio a fin', () => {
  const run = (effects: SkillEffectBlock[], o: { specialCount?: number; hp?: number } = {}) =>
    runBattle(fighter(TEST_KNIGHT, [TEST_AXE, custom(effects)], o), fighter(TEST_KNIGHT, [TEST_AXE]));

  it('cura una cantidad calculada', () => {
    const r = run([{ when: 'after-combat', then: [{ type: 'heal', target: 'unit', amount: { terms: [{ hp: 'start', who: 'unit', percent: 50 }] } }] }], { hp: 10 });
    expect(r.attacker.hpFinal - r.attacker.hpAfterCombat).toBe(r.attacker.hpAfterCombat > 0 ? 5 : 0);
  });

  it('el rival que impide los Specials de área', () => {
    const s = custom([block([{ type: 'prevent-special', target: 'foe', aoe: true }])]);
    const area = { trigger: 'before-combat' as const, maxCooldown: 3, baseCooldown: 3 };
    const r = resolveSkills(side([], { special: area }), side([s]));
    expect(r.attacker.specialPrevented).toBe(true);
    expect(r.defender.specialPrevented).toBe(false);
  });

  it('el rival le anula el daño de bastón como el de otras armas', () => {
    const staff = custom([block([{ type: 'staff-full-damage' }])]);
    const off = custom([block([{ type: 'neutralize-staff-full-damage' }])]);
    expect(resolveSkills(side([staff]), side([])).attacker.staffFullDamage).toBe(true);
    expect(resolveSkills(side([staff]), side([off])).attacker.staffFullDamage).toBe(false);
  });
});

// ── Lo que cambia golpe a golpe y demás piezas de la segunda tanda ───────

describe('partes que cambian golpe a golpe', () => {
  const cut = (step: object, percent = 40) => ({ damage: { percentReductions: [{ on: 'all' as const, percent, step: step as never }] } });
  const fast = { stats: { ...A, spd: 35 } };

  it('según el contador de Special de ese momento (40 − 10 × contador)', () => {
    const step = { by: 'special-count', amount: -10 };
    // El rival haría 100: con el contador en 2 (ya bajó 1 al atacar) reduce un 20 %; en 1, un 30 %.
    const r = fight({ ...special(PLUS10, 3), ...cut(step) }, { stats: { ...D, atk: 130, spd: 35 } });
    expect(damages(r)).toEqual(['a20', 'd80', 'd70']);
    // Nunca aumenta el daño: con el contador en 5, 40 − 50 cuenta como 0.
    expect(damages(fight({ ...special(PLUS10, 5, 5), ...cut(step) }, { stats: { ...D, atk: 80 } }))).toEqual(['a20', 'd50']);
  });

  it('deja de contar cuando su Special ya se activó (Aether’s Path)', () => {
    const own = { ...special(PLUS10, 0), ...cut({ by: 'special-count', amount: -10, untilSpecial: true }, 50) };
    // Activa el Special al atacar: el contador vuelve a 3, pero la reducción es ya del 50 %.
    expect(damages(fight(own, { stats: { ...D, atk: 80 } }))).toEqual(['a30', 'd25']);
  });

  it('según los golpes que ya dio la unidad', () => {
    const boosts = [{ on: 'all' as const, amount: 500, step: { by: 'unit-attacks' as const, amount: 500 } }];
    expect(damages(fight({ ...fast, damage: { boosts } }))).toEqual(['a25', 'd10', 'a30']);
    expect(damages(fight({ ...fast, attacksTwice: true, damage: { boosts } }))).toEqual(['a25', 'a30', 'd10', 'a35', 'a40']);
  });

  it('el Special suma según los golpes del rival o las veces que se activó', () => {
    const byFoe: SpecialEffect = { trigger: 'offensive', damage: { from: 'unit-stat', stat: 'atk', percent: 40, step: { by: 'foe-attacks', amount: 10 } } };
    // 40 % de 50 = 20 de primeras; tras un golpe del rival, 50 % = 25.
    expect(damages(fight({ ...fast, ...special(byFoe, 0, 1) }))).toEqual(['a40', 'd10', 'a45']);
    const bySpecial: SpecialEffect = { trigger: 'offensive', damage: { from: 'flat', amount: 10, step: { by: 'special-triggers', amount: 25, max: 1 } } };
    expect(damages(fight({ ...fast, ...special(bySpecial, 0, 1) }))).toEqual(['a30', 'd10', 'a55']);
  });

  it('una fórmula que solo cuenta con cierto HP al activarse (Flare)', () => {
    const flare: SpecialEffect = { trigger: 'offensive', damage: [{ from: 'flat', amount: 10 }, { from: 'flat', amount: 5, hpAtLeast: 70 }] };
    const healOnHit = [{ on: 'special' as const, fixed: 30, percentOfDamage: 0, hpBelow: 70 }];
    const at = (hp: number) => fight({ ...special(flare, 0), maxHp: 100, hp, healOnHit }).strikes[0];
    expect([at(70)?.damage, at(70)?.heal]).toEqual([35, 0]);
    expect([at(69)?.damage, at(69)?.heal]).toEqual([30, 30]);
  });
});

describe('alcances nuevos', () => {
  const fast = { stats: { ...A, spd: 35 } };

  it('el siguiente golpe de cada uno tras su Special ofensivo (Divine Pulse)', () => {
    const pulse = {
      ...fast,
      ...special(PLUS10, 0),
      damage: {
        boosts: [{ on: 'attacker-after-special' as const, amount: 700 }],
        percentReductions: [{ on: 'defender-after-special' as const, percent: 50 }],
      },
    };
    expect(damages(fight(pulse))).toEqual(['a30', 'd5', 'a27']);
    // Sin Special listo, nada.
    expect(damages(fight({ ...pulse, ...special(PLUS10, 3) }))).toEqual(['a20', 'd10', 'a20']);
  });

  it('solo el golpe de Potent Follow, y el segundo golpe del rival', () => {
    const potent = { potent: [{ percent: 100 }], damage: { boosts: [{ on: 'potent' as const, amount: 500 }] } };
    expect(damages(fight(potent))).toEqual(['a20', 'd10', 'a25']);
    const second = { damage: { flatReductions: [{ on: 'second-hit' as const, amount: 400 }] } };
    expect(damages(fight({}, { ...second, stats: { ...D, atk: 0 } }))).toEqual(['a20', 'd0']);
    expect(damages(fight({ ...fast, attacksTwice: true }, second))).toEqual(['a20', 'a16', 'd10', 'a20', 'a20']);
  });

  it('una reducción para los ataques seguidos y otra para los demás', () => {
    const percentReductions = [
      { on: 'non-consecutive' as const, percent: 40 },
      { on: 'consecutive' as const, percent: 70 },
    ];
    expect(damages(fight({ ...fast, attacksTwice: true }, { damage: { percentReductions } }))).toEqual(['a12', 'a6', 'd10', 'a12', 'a6']);
  });

  it('daño de 1 como máximo, una vez por combate', () => {
    const caps = [{ on: 'defender-special-ready' as const, max: 1, times: 1 }];
    expect(damages(fight(fast, { ...special(PLUS10, 0), damage: { caps } }))).toEqual(['a1', 'd20', 'a20']);
    expect(damages(fight(fast, { ...special(PLUS10, 3), damage: { caps } }))).toEqual(['a20', 'd10', 'a20']);
  });

  it('rebaja las reducciones del rival solo con su Special listo o ya usado', () => {
    const guard = { damage: { percentReductions: [{ on: 'all' as const, percent: 40 }] } };
    const readyReducers = { damage: { readyReducers: [50] } };
    expect(damages(fight({ ...readyReducers, ...special(PLUS10, 1) }, guard))).toEqual(['a12', 'd10']);
    expect(damages(fight({ ...readyReducers, ...fast, ...special({ trigger: 'offensive', damage: { from: 'flat', amount: 0 } } as never, 0) }, guard))).toEqual(['a16', 'd10', 'a16']);
  });

  it('usa la menor entre Def y Res, u otro stat en lugar de su Atk, solo al activar su Special', () => {
    const soft = { stats: { ...D, res: 20 } };
    expect(damages(fight({ ...fast, ...special(PLUS10, 0), damage: { lowerDefenseOnSpecial: true } }, soft))).toEqual(['a40', 'd10', 'a20']);
    const swap = { damage: { specialAttackStat: { stat: 'def' as const, percent: 150 } }, stats: { ...A, spd: 35, def: 41 } };
    // 150 % de 41 = 61 en lugar de 50: 31 + 10.
    expect(damages(fight({ ...swap, ...special(PLUS10, 0) }))).toEqual(['a41', 'd0', 'a20']);
  });

  it('un Special defensivo sin distancia vale contra cualquiera', () => {
    const any: SpecialEffect = { trigger: 'defensive', reducePercent: 50 };
    const bow = { weaponType: 'colorless-bow' as const, range: 2 as const };
    expect(damages(fight(bow, special(any, 0)))).toEqual(['a10']);
    expect(damages(fight(bow, special(HALF, 0)))).toEqual(['a20']);
  });
});

describe('contador, HP y sobrevivir', () => {
  it('el contador baja tras la primera activación (Supreme Astra, Great Aether)', () => {
    const counts = (change: object) =>
      fight({ ...special(PLUS10, 0, 5), specialCountChanges: [{ striker: 'self', which: 'after-first-special', change: -1, ...change }], stats: { ...A, spd: 35 } }).attacker.specialCount;
    // 5 − 1 = 4; el golpe del rival y el doble quitan 2.
    expect(counts({})).toBe(2);
    expect(counts({ step: { by: 'foe-attacks', amount: -1 } })).toBe(2);
    const second = fight({ stats: { ...A, spd: 25 } }, { ...special(PLUS10, 0, 5), specialCountChanges: [{ striker: 'self', which: 'after-first-special', change: -1, step: { by: 'foe-attacks', amount: -1 } }] });
    // El rival ya le dio un golpe: baja 1 + 1.
    expect(second.defender.specialCount).toBeLessThan(4);
  });

  it('sobrevive solo si algún Special está listo', () => {
    const weak = { hp: 15, surviveIfReady: 'either' as const };
    expect(fight({}, weak).defender).toMatchObject({ hpAfter: 0, survived: false });
    expect(fight({}, { ...weak, ...special(PLUS10, 0) }).defender).toMatchObject({ hpAfter: 1, survived: true });
    expect(fight(special(PLUS10, 0), weak).defender.survived).toBe(true);
    expect(fight(special(PLUS10, 0), { ...weak, surviveIfReady: 'unit' }).defender.survived).toBe(false);
  });

  it('la curación al empezar tiene un tope que sube con el daño recibido al empezar', () => {
    const heal = (extra: object) => fight({ hp: 20, combatBeginsHealCapped: [{ heal: 60, cap: 40 }], ...extra }).attacker.combatBeginsHeal;
    expect(heal({})).toBe(40);
    expect(heal({ combatBeginsDamage: 7 })).toBe(47);
  });
});

describe('de los datos al combate', () => {
  const boostOf = (e: CombatEffect, o: SideOptions = {}, rival: SideOptions = {}) => resolveSkills(side([custom([block([e])])], o), foe(rival)).attacker;

  it('la parte variable de una reducción se calcula con los stats del combate', () => {
    const diff = (percent: number) => ({ terms: [{ diff: 'res' as const, moment: 'current' as const, percent }] });
    const r = boostOf({ type: 'damage-reduction', percent: diff(400), step: { by: 'special-count', amount: diff(-100) } }, { stats: { atk: 40, spd: 30, def: 20, res: 25 } });
    expect(r.damage.percentReductions).toEqual([{ on: 'all', percent: 20, step: { by: 'special-count', amount: -5 } }]);
  });

  it('el rival hace su doble antes, y se anula', () => {
    const push = custom([block([{ type: 'desperation', target: 'foe' }])]);
    const no = custom([block([{ type: 'neutralize-desperation' }])]);
    const own = custom([block([{ type: 'desperation' }])]);
    expect(resolveSkills(side([push]), side([])).defender.desperation).toBe(true);
    expect(resolveSkills(side([own]), side([no])).attacker.desperation).toBe(false);
    // Neutraliza lo del rival, no lo propio.
    expect(resolveSkills(side([own, no]), side([own])).attacker.desperation).toBe(true);
  });

  it('desactiva solo los cambios de orden de sus propias skills (Hardy Bearing 1)', () => {
    const off = (of: 'unit' | 'foe') => custom([block([{ type: 'disable-priority-changes', of }])]);
    const v = custom([block([{ type: 'vantage' }])]);
    const giveFoe = custom([block([{ type: 'vantage', target: 'foe' }])]);
    expect(resolveSkills(side([]), side([v, off('unit')])).defender.vantage).toBe(false);
    expect(resolveSkills(side([]), side([v, off('foe')])).defender.vantage).toBe(true);
    expect(resolveSkills(side([off('foe')]), side([v])).defender.vantage).toBe(false);
    // La ventaja que le da el atacante es de una skill del atacante.
    expect(resolveSkills(side([giveFoe]), side([off('unit')])).defender.vantage).toBe(true);
    expect(resolveSkills(side([giveFoe]), side([off('foe')])).defender.vantage).toBe(false);
  });

  it('aliados con cierto HP, con bonus o dentro de N filas y M columnas', () => {
    const near = (f: object): SkillCondition => ({ type: 'allies-within', ...f, op: '>=', count: 1 }) as SkillCondition;
    expect(holds(near({ hpAtLeast: 50 }), allies({ hpPercent: 50 }))).toBe(true);
    expect(holds(near({ hpAtLeast: 50 }), allies({ hpPercent: 49.9 }))).toBe(false);
    expect(holds(near({ hasBonus: true }), allies({ bonusEffects: 1 }))).toBe(true);
    expect(holds(near({ hasBonus: true }), allies({ bonuses: { atk: 3 } }))).toBe(true);
    expect(holds(near({ hasBonus: true }), allies({}))).toBe(false);
    expect(holds(near({ bonusTotalAtLeast: 10 }), allies({ bonuses: { atk: 6, spd: 4 } }))).toBe(true);
    expect(holds(near({ bonusTotalAtLeast: 10 }), allies({ bonuses: { atk: 6 } }))).toBe(false);
    // 5 filas y 3 columnas: hasta 2 casillas en vertical y 1 en horizontal.
    const area = near({ area: [5, 3] });
    expect(holds(area, allies({ distance: 3, position: [2, 1] }))).toBe(true);
    expect(holds(area, allies({ distance: 3, position: [1, 2] }))).toBe(false);
    expect(holds(area, allies({ distance: 4, position: [2, 2] }))).toBe(false);
  });

  it('efectos Bonus y Penalty también de los de cerca, y los 3 aliados con más bonus', () => {
    const statuses = [data.statusesById.get('null-panic')!];
    const team = { statuses, ...allies({ distance: 2, bonusEffects: 2 }, { distance: 3, bonusEffects: 5 }) };
    expect(amount({ count: 'bonus-effects', who: 'unit' }, team)).toBe(1);
    expect(amount({ count: 'bonus-effects', who: 'unit', among: { within: 2 } }, team)).toBe(3);
    const b = (atk: number, distance = 1) => ({ distance, bonuses: { atk } });
    const helped = allies(b(6), b(5), b(4), b(3), b(6, 4));
    expect(amount({ topAllyBonuses: 3 }, helped)).toBe(17);
    expect(amount({ topAllyBonuses: 3, among: { within: 2 } }, helped)).toBe(15);
  });

  it('% del % de HP del rival, hacia abajo (75 % → 37 %)', () => {
    expect(amount({ hpPercent: 'start', who: 'foe', percent: 50 }, {}, { hp: 30, maxHp: 40 })).toBe(37);
  });

  it('sabe si algo neutraliza las penalizaciones de un stat del rival (Seal Atk 4)', () => {
    const cond: SkillCondition = { type: 'penalty-neutralized', who: 'foe', stat: 'atk' };
    const guarded = side([custom([block([{ type: 'neutralize-penalties', stats: ['atk'] }])])]);
    const u = side([custom([block([ATK5], cond)])]);
    expect(resolveSkills(u, side([])).attacker.stats.atk - u.stats.atk).toBe(0);
    expect(resolveSkills(u, guarded).attacker.stats.atk - u.stats.atk).toBe(5);
  });

  it('el Special defensivo cambia según el alcance del rival (Frostbite Mirror)', () => {
    const effect: SpecialEffect = { trigger: 'defensive', reducePercent: 30, againstRange: { range: 1, reducePercent: 10 } };
    const s = { ...custom([]), id: 'prueba-special', slot: 'special', cooldown: 2, special: effect } as unknown as SkillData;
    const u = side([s], { special: { trigger: 'defensive', maxCooldown: 2, baseCooldown: 2 } });
    const percent = (range: 1 | 2) => {
      const e = resolveSkills(side([], { range }), u).defender.special;
      return e?.trigger === 'defensive' ? e.reducePercent : null;
    };
    expect(percent(1)).toBe(10);
    expect(percent(2)).toBe(30);
  });

  it('si sobrevivió con 1 HP, se cura después del combate', () => {
    const effects: SkillEffectBlock[] = [
      block([{ type: 'survive-lethal' }]),
      { when: 'after-combat', if: { type: 'survived' }, then: [{ type: 'heal', target: 'unit', amount: 99, ignoresDeepWounds: true }] },
    ];
    const wounds = custom([block([{ type: 'prevent-healing', target: 'foe', when: 'both' }, { type: 'stat-boost', stats: { atk: 50 } }])]);
    const run = (hp: number, foeSkills: SkillData[]) =>
      runBattle(fighter(TEST_KNIGHT, [TEST_AXE, ...foeSkills]), fighter(TEST_KNIGHT, [TEST_AXE, custom(effects)], { hp })).defender;
    const max = run(5, [wounds]).hpFinal;
    expect(max).toBeGreaterThan(5);
    expect(run(5, [wounds]).hpAfterCombat).toBe(1);
  });
});

describe('piezas que pedían las armas', () => {
  const ON = (then: CombatEffect[], cond?: SkillCondition) => custom([block(then, cond)]);
  const MIRROR = (a: SkillData[], d: SkillData[], ao: object = {}, dofs: object = {}, rules = {}) =>
    runBattle(fighter(TEST_KNIGHT, [TEST_AXE, ...a], ao), fighter(TEST_KNIGHT, [TEST_AXE, ...d], dofs), rules);
  const ADV: SkillCondition = { type: 'weapon-triangle', is: 'advantage' };
  const DIS: SkillCondition = { type: 'weapon-triangle', is: 'disadvantage' };

  it('el color de un Style solo cuenta para el triángulo, y los escalones se restan', () => {
    expect(triangleDirection('red', 'blue')).toBe(-1);
    expect(triangleDirection('red', 'blue', { color: 'green' })).toBe(1);
    expect(triangleDirection('red', 'blue', { stages: 1 })).toBe(0);
    expect(triangleDirection('green', 'blue', { stages: 1 })).toBe(1);
    expect(triangleDirection('red', 'red', { stages: 1 }, { stages: 1 })).toBe(0);
    // La condición "tiene ventaja" lo ve; la que mira el color del arma, no.
    const style: CombatEffect = { type: 'triangle-color', color: 'green' };
    const lance = { weapon: 'blue-lance' } as const;
    const run = (then: CombatEffect[], cond: SkillCondition) => {
      const u = side([custom([block(then), block([ATK5], cond)])]);
      return resolveSkills(u, foe(lance)).attacker.stats.atk - u.stats.atk;
    };
    expect(run([style], ADV)).toBe(5);
    expect(run([style], { type: 'unit-weapon', colors: ['green'] })).toBe(0);
    expect(run([{ type: 'triangle-stage' }], DIS)).toBe(0);
    // En el daño: mismo color (0) → verde contra verde pasa a rojo contra verde.
    const plain = MIRROR([], []);
    const red = MIRROR([ON([{ type: 'triangle-color', color: 'red' }])], []);
    expect(red.combat.strikes[0]!.damage).toBeGreaterThan(plain.combat.strikes[0]!.damage);
    expect(red.combat.strikes[1]!.damage).toBeLessThan(plain.combat.strikes[1]!.damage);
  });

  it('HP al terminar los golpes, solo después del combate', () => {
    const s = custom([{ when: 'after-combat', if: { type: 'hp-after-combat', op: '<=', percent: 90 }, then: [{ type: 'heal', target: 'unit', amount: 5 }] }]);
    const hurt = MIRROR([s], []).attacker;
    expect(hurt.hpFinal).toBe(hurt.hpAfterCombat + 5);
    const safe = MIRROR([s], [ON([{ type: 'scale-damage', percent: 0 }])]).attacker;
    expect(safe.hpFinal).toBe(safe.hpAfterCombat);
    expect(validateSkills([{ ...s, effects: [block([ATK5], { type: 'hp-after-combat', op: '<=', percent: 90 })] }], ['a']).errors).not.toEqual([]);
  });

  it('la unidad es débil a los golpes del rival, siempre o si es efectivo contra dragones', () => {
    const first = (a: SkillData[], d: SkillData[]) => MIRROR(a, d).combat.strikes[0]!.damage;
    const base = first([], []);
    expect(first([], [ON([{ type: 'vulnerable' }])])).toBeGreaterThan(base);
    const asDragon = ON([{ type: 'vulnerable', as: 'breath' }]);
    expect(first([], [asDragon])).toBe(base);
    const falchion = ON([{ type: 'effective-against', targets: ['breath'] }]);
    expect(first([falchion], [])).toBe(base);
    expect(first([falchion], [asDragon])).toBeGreaterThan(base);
    expect(first([falchion], [asDragon, { ...ON([{ type: 'neutralize-effectiveness', targets: ['breath'] }]), slot: 'b' } as SkillData])).toBe(base);
  });

  it('calcular siempre con la Res del rival: no es "la menor", y no se anula como tal', () => {
    const use = ON([{ type: 'use-defense', stat: 'res' }]);
    const def = MIRROR([], []).defender.combatStats;
    const extra = MIRROR([use], []).combat.strikes[0]!.damage - MIRROR([], []).combat.strikes[0]!.damage;
    expect(extra).toBe(def.def - def.res);
    expect(MIRROR([use], [ON([{ type: 'disable-lower-defense' }])]).combat.strikes[0]!.damage).toBe(MIRROR([use], []).combat.strikes[0]!.damage);
  });

  it('tope de daño a lo que hace la unidad, y daño de más del 100 %', () => {
    const strikes = MIRROR([ON([{ type: 'damage-cap', max: 1, on: 'first-attack', of: 'foe' }])], []).combat.strikes;
    expect(strikes[0]!.damage).toBe(1);
    expect(strikes[1]!.damage).toBeGreaterThan(1);
    const base = MIRROR([], []).combat.strikes[0]!.damage;
    expect(MIRROR([ON([{ type: 'scale-damage', percent: 150 }])], []).combat.strikes[0]!.damage).toBe(Math.floor(base * 1.5));
  });

  it('las casillas defensivas dejan de contar para los dos', () => {
    const terrain = { defensiveTerrain: true };
    const base = MIRROR([], []).combat.strikes[0]!.damage;
    expect(MIRROR([], [], {}, terrain).combat.strikes[0]!.damage).toBeLessThan(base);
    expect(MIRROR([ON([{ type: 'disable-terrain' }])], [], {}, terrain).combat.strikes[0]!.damage).toBe(base);
    expect(MIRROR([], [ON([{ type: 'disable-terrain' }])], {}, terrain).combat.strikes[0]!.damage).toBe(base);
  });

  it('rebajar las reducciones del rival solo en el golpe que activa el Special', () => {
    const cut = ON([{ type: 'damage-reduction', percent: 50 }]);
    const half = ON([{ type: 'reduce-damage-reduction', percent: 100, of: 'foe', on: 'special' }]);
    const glow = data.skillsById.get('glimmer')!;
    const run = (extra: SkillData[]) => MIRROR([glow, ...extra], [cut], { specialCount: 0 }).combat.strikes.map((s) => s.damage);
    const [plain] = run([]);
    const [boosted] = run([half]);
    expect(boosted).toBeGreaterThan(plain!);
    // Sin Special, no cambia nada.
    const none = (extra: SkillData[]) => MIRROR(extra, [cut]).combat.strikes.map((s) => s.damage);
    expect(none([half])).toEqual(none([]));
  });

  it('curar solo en los ataques dobles, y daño del Special con cierto HP o más', () => {
    const heal = ON([{ type: 'heal-on-hit', amount: 5, on: 'follow-up' }, { type: 'guarantee-follow-up' }]);
    const healed = MIRROR([heal], [], { hp: 40 }).combat.strikes.filter((s) => s.heal > 0);
    expect(healed.map((s) => s.followUp)).toEqual([true]);
    const glow = data.skillsById.get('glimmer')!;
    const boost = ON([{ type: 'damage-boost', amount: 9, on: 'special', hpAtLeast: 70 }]);
    const hit = (hp: number, extra: SkillData[]) => MIRROR([glow, ...extra], [], { specialCount: 0, hp }).combat.strikes[0]!.damage;
    expect(hit(40, [boost]) - hit(40, [])).toBe(9);
    expect(hit(10, [boost])).toBe(hit(10, []));
  });

  it('el Special que lleva, por su id', () => {
    const cond: SkillCondition = { type: 'has-special', ids: ['glimmer', 'luna'] };
    const glow = data.skillsById.get('glimmer')!;
    const atk = (skills: SkillData[]) => MIRROR([...skills, ON([ATK5], cond)], []).attacker.combatStats.atk;
    expect(atk([glow]) - atk([])).toBe(5);
    expect(atk([data.skillsById.get('astra')!])).toBe(atk([]));
  });

  it('HP y stats de los aliados', () => {
    const team = allies({ hp: 40 }, { hp: 12, distance: 3 }, { hp: 25 }, {});
    expect(amount({ allyHp: 2, percent: 40 }, team)).toBe(10);
    expect(amount({ allyHp: 4 }, team)).toBe(0);
    const strong = allies({ stats: { atk: 60 }, distance: 3 }, { stats: { atk: 50 }, distance: 2 }, { distance: 1 });
    expect(amount({ allyStat: 'atk', among: { within: 3 }, lessOwn: true }, strong)).toBe(20);
    expect(amount({ allyStat: 'atk', among: { within: 2 }, lessOwn: true }, strong)).toBe(10);
    expect(amount({ allyStat: 'atk', among: { within: 4 }, nearest: true, percent: 10 }, strong)).toBe(5);
    expect(amount({ allyStat: 'atk', among: { within: 3 }, lessOwn: true }, allies({}))).toBe(0);
    const near = (plus: number): SkillCondition => ({ type: 'allies-within', distance: 3, op: '>=', count: 1, statIs: { key: 'atk', op: '>', plus } });
    expect(holds(near(-4), allies({ stats: { atk: 37 } }))).toBe(true);
    expect(holds(near(-4), allies({ stats: { atk: 36 } }))).toBe(false);
    const marked: SkillCondition = { type: 'allies-within', distance: 3, op: '>=', count: 1, marked: true };
    expect(holds(marked, allies({ marked: true }))).toBe(true);
    expect(holds(marked, allies({}))).toBe(false);
  });

  it('un aura puede usar los HP de quien la lleva y no contarlo a él', () => {
    const aura = (terms: object[]): SkillData =>
      custom([{ when: 'during-combat', aura: { to: 'allies', within: 2 }, then: [{ type: 'stat-boost', stats: { atk: { terms: terms as never } } }] }]);
    const run = (s: SkillData, owner: Partial<NearbyUnit>) => {
      const u = side([], allies({ skills: [s], ...owner }, { distance: 2 }));
      return resolveSkills(u, foe()).attacker.stats.atk - u.stats.atk;
    };
    expect(run(aura([{ hp: 'start', who: 'owner', percent: 50 }]), { hp: 30 })).toBe(15);
    expect(run(aura([{ hp: 'start', who: 'owner' }]), {})).toBe(0);
    expect(run(aura([{ count: 'allies', percent: 300 }]), {})).toBe(6);
    expect(run(aura([{ count: 'allies', percent: 300, notOwner: true }]), {})).toBe(3);
  });

  it('tras activar Miracle, los golpes siguientes hacen 0', () => {
    const miracle = data.skillsById.get('miracle')!;
    const end = ON([{ type: 'nullify-damage-after-miracle' }]);
    const strong = ON([{ type: 'stat-boost', stats: { atk: 60 } }, { type: 'guarantee-follow-up' }]);
    const run = (d: SkillData[]) => MIRROR([strong], [miracle, ...d], {}, { specialCount: 0 }).defender.hpFinal;
    expect(run([])).toBe(0);
    expect(run([end])).toBe(1);
  });
});

describe('validación de las piezas nuevas', () => {
  const errors = (effects: unknown[]) => validateSkills([{ ...custom([]), effects }], ['a']).errors;

  it('no acepta alcances, momentos ni partes variables que no existen', () => {
    const bad: unknown[] = [
      { type: 'damage-boost', amount: 5, on: 'inventado' },
      { type: 'damage-reduction', percent: 40, on: 'inventado' },
      { type: 'damage-boost', amount: 5, step: { by: 'inventado', amount: 5 } },
      { type: 'damage-reduction', percent: 40, applies: 'aoe', step: { by: 'unit-attacks', amount: 5 } },
      { type: 'special-count', target: 'foe', change: -1, before: 'after-first-special' },
      { type: 'survive-lethal', ifSpecialReady: 'foe' },
      { type: 'desperation', target: 'todos' },
    ];
    for (const e of bad) expect(errors([{ when: 'during-combat', then: [e] }]), JSON.stringify(e)).not.toEqual([]);
  });

  it('"sobrevivió" solo vale después del combate', () => {
    expect(errors([{ when: 'during-combat', if: { type: 'survived' }, then: [ATK5] }])).not.toEqual([]);
  });

  it('un área son dos números impares', () => {
    const aura = (to: string, area: unknown) => errors([{ when: 'during-combat', aura: { to, area }, then: [ATK5] }]);
    expect(aura('allies', [7, 7])).toEqual([]);
    expect(aura('allies', [4, 7])).not.toEqual([]);
    expect(aura('foes', [19, 3])).toEqual([]);
    expect(aura('foes', [19, 4])).not.toEqual([]);
  });
});
