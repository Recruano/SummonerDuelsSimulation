/**
 * Daño extra y reducciones (docs/mecanicas/combate.md §3 y
 * §8). Las cuentas de cada caso van en los comentarios; las reglas salen de
 * las páginas "Damage calculation", "Damage reduction" y "Skill interaction"
 * de la wiki. Los resultados reales del juego (tests/golden) mandan.
 */
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { validateSkills } from '../../src/data/validate';
import { runBattle } from '../../src/engine/battle';
import { applyAreaModifiers } from '../../src/engine/combat/modifiers';
import { simulateCombat, type CombatInput, type CombatStats } from '../../src/engine/combat/simulate';
import { applyPercentReductions, computeHit, reducedPercent } from '../../src/engine/damage';
import { resolveAreaModifiers, resolveSkills, type SkillSide } from '../../src/engine/skills/resolve';
import type { SpecialEffect, StatusData, WeaponTypeId } from '../../src/engine/types';
import { weaponTypeInfo } from '../../src/engine/weapons';
import { ALFONSE, TEST_AXE, TEST_KNIGHT, fighter, skill } from './fixtures';

const { statusesById } = loadGameData();
const status = (id: string): StatusData => {
  const s = statusesById.get(id);
  if (!s) throw new Error(`estado desconocido ${id}`);
  return s;
};

// ── Fórmula de un golpe ──────────────────────────────────────────────────

describe('reducciones % y su rebaja (applyPercentReductions)', () => {
  it('varias reducciones se multiplican y se redondea hacia arriba al final', () => {
    // 19 × 0,2 = 3,8 → 4; 19 × 0,2 × 0,2 = 0,76 → 1.
    expect(applyPercentReductions(19, [80])).toBe(4);
    expect(applyPercentReductions(19, [80, 80])).toBe(1);
  });

  it('rebajar una reducción: Dodge 40 % rebajado a la mitad dos veces queda en 10 %', () => {
    // Ejemplo de la wiki ("Halves non-Special damage reduction"): 40 % × 0,5 × 0,5 = 10 %.
    expect(applyPercentReductions(100, [{ percent: 40, reducedBy: [50, 50] }])).toBe(90);
  });

  it('cada reducción se rebaja por separado: 50 % y 40 % a la mitad dejan un 60 %', () => {
    // (1 − 0,25) × (1 − 0,2) = 0,6.
    expect(applyPercentReductions(100, [50, 40].map((percent) => ({ percent, reducedBy: [50] })))).toBe(60);
  });

  it('el % rebajado se redondea hacia arriba: 45 % a la mitad = 23 % (descripción oficial)', () => {
    // Ejemplo de Mag. Null Follow / Spd/Res Tempo 4: 100 × 0,77 = 77 (no 77,5 → 78).
    expect(reducedPercent(45, [50])).toBe(23);
    expect(reducedPercent(40, [50, 50])).toBe(10);
    expect(reducedPercent(35, [50])).toBe(18);
    expect(applyPercentReductions(100, [{ percent: 45, reducedBy: [50] }])).toBe(77);
  });

  it('las cuentas son exactas (sin errores de coma flotante)', () => {
    // 30 × 0,7 = 21 exacto: no debe dar 22 por 21,000000000000004.
    expect(applyPercentReductions(30, [30])).toBe(21);
  });
});

describe('computeHit: daño extra, reducciones y tope', () => {
  it('el daño extra se suma después de acotar a 0 y las reducciones fijas al final', () => {
    // max(0, 50 − 60) = 0; + 7 → 7; × 0,5 → 3,5 → 4; − 2 → 2.
    const r = computeHit({ atk: 50, defense: 60, fixedDamage: [700], percentReductions: [50], fixedReduction: [200] });
    expect(r.damage).toBe(2);
    expect(r.extraDamage).toBe(7);
    expect(r.beforeReductions).toBe(7);
    expect(r.percentReduced).toBe(3);
    expect(r.flatReduced).toBe(2);
  });

  it('suma todos los efectos, que le llegan ya redondeados uno a uno', () => {
    const r = computeHit({ atk: 40, defense: 30, fixedDamage: [800, 300], fixedReduction: [300, 300] });
    expect(r.damage).toBe(10 + 11 - 6);
  });

  it('"como máximo N de daño" se aplica lo último, después de las reducciones fijas', () => {
    // 20 → tope 1: 19 de reducción.
    expect(computeHit({ atk: 50, defense: 30, damageCap: 1 }).damage).toBe(1);
    // 20 × 0,5 = 10 → tope 1.
    expect(computeHit({ atk: 50, defense: 30, percentReductions: [50], damageCap: 1 }).damage).toBe(1);
    // 20 − 15 = 5 → tope 1 (si el tope fuera antes, 1 − 15 = 0).
    expect(computeHit({ atk: 50, defense: 30, fixedReduction: [1500], damageCap: 1 }).damage).toBe(1);
    // Un tope no sube el daño.
    expect(computeHit({ atk: 30, defense: 30, damageCap: 1 }).damage).toBe(0);
  });
});

// ── Combate: alcance de cada modificador ─────────────────────────────────

type Attacker = CombatInput['attacker'];
type Defender = CombatInput['defender'];
const STATS: CombatStats = { atk: 50, spd: 30, def: 30, res: 30 };

/** Espada contra espada (sin triángulo): el atacante hace 20 y el defensor 10. */
function fight(attacker: Partial<Attacker> = {}, defender: Partial<Defender> = {}) {
  return simulateCombat({
    attacker: { weaponType: 'red-sword', range: 1, maxHp: 99, hp: 99, stats: STATS, ...attacker },
    defender: {
      weaponType: 'red-sword',
      range: 1,
      maxHp: 99,
      hp: 99,
      stats: { atk: 40, spd: 30, def: 30, res: 30 },
      ...defender,
    },
  });
}
const damages = (r: ReturnType<typeof fight>) => r.strikes.map((s) => `${s.side[0]}${s.damage}`);
const FAST = { ...STATS, spd: 35 };

describe('combate: alcance de los modificadores', () => {
  it('"primer ataque" son los dos golpes del primer ataque con "ataca dos veces"', () => {
    const r = fight(
      { attacksTwice: true, stats: FAST },
      { damage: { percentReductions: [{ on: 'first-attack', percent: 50 }] } },
    );
    expect(damages(r)).toEqual(['a10', 'a10', 'd10', 'a20', 'a20']);
  });

  it('daño extra solo en el ataque doble', () => {
    const r = fight({ stats: FAST, damage: { boosts: [{ on: 'follow-up', amount: 500 }] } });
    expect(damages(r)).toEqual(['a20', 'd10', 'a25']);
  });

  it('ataques seguidos: desde el segundo golpe seguido; el contraataque corta la racha', () => {
    const consecutive = { damage: { percentReductions: [{ on: 'consecutive' as const, percent: 80 }] } };
    // 20 × 0,2 = 4.
    expect(damages(fight({ attacksTwice: true, stats: FAST }, consecutive))).toEqual(['a20', 'a4', 'd10', 'a20', 'a4']);
    expect(damages(fight({ attacksTwice: true, stats: FAST }, { ...consecutive, counterPrevented: true }))).toEqual([
      'a20',
      'a4',
      'a4',
      'a4',
    ]);
  });

  it('"cuando se activa el Special": el del rival y el propio', () => {
    const glimmer: SpecialEffect = { trigger: 'offensive', damage: { from: 'base-damage', percent: 50 } };
    const pavise: SpecialEffect = { trigger: 'defensive', reducePercent: 50, distance: 1 };
    // Glimmer: 20 + 10 = 30; −5 solo en ese golpe.
    const a = fight(
      { special: { effect: glimmer, maxCooldown: 2, count: 0 } },
      { damage: { flatReductions: [{ on: 'attacker-special', amount: 500 }] } },
    );
    expect(a.strikes[0]!.damage).toBe(25);
    // Pavise: 20 × 0,5 = 10; −5 (Shield Pulse) → 5.
    const d = fight(
      {},
      {
        special: { effect: pavise, maxCooldown: 3, count: 0 },
        damage: { flatReductions: [{ on: 'defender-special', amount: 500 }] },
      },
    );
    expect(d.strikes[0]!.damage).toBe(5);
  });

  it('tope de daño en el primer ataque (Collapsed Star)', () => {
    const r = fight({ stats: FAST }, { damage: { caps: [{ on: 'first-attack', max: 1 }] } });
    expect(damages(r)).toEqual(['a1', 'd10', 'a20']);
  });

  it('rebajar y anular reducciones; la del Special defensivo no se toca', () => {
    const pavise: SpecialEffect = { trigger: 'defensive', reducePercent: 50, distance: 1 };
    const dodge = { on: 'all' as const, percent: 40 };
    // 40 % rebajado dos veces a la mitad = 10 %: 20 × 0,9 = 18.
    expect(fight({}, { damage: { percentReductions: [dodge], reductionReducers: [50, 50] } }).strikes[0]!.damage).toBe(18);
    // Anulada (Share Spoils): 20.
    expect(fight({}, { damage: { percentReductions: [dodge], reductionsNeutralized: true } }).strikes[0]!.damage).toBe(20);
    // Pavise sigue: 10.
    const withPavise = fight(
      {},
      {
        special: { effect: pavise, maxCooldown: 3, count: 0 },
        damage: { percentReductions: [dodge], reductionsNeutralized: true, reductionReducers: [50] },
      },
    );
    expect(withPavise.strikes[0]!.damage).toBe(10);
  });

  it('Hexblade: usa la menor entre Def y Res', () => {
    const r = fight({ damage: { lowerDefense: true } }, { stats: { atk: 40, spd: 30, def: 30, res: 10 } });
    expect(r.strikes[0]!.damage).toBe(40);
  });

  it('el daño reducido se suma al siguiente ataque de la unidad, y solo a ese', () => {
    // Reflex: 20 − 7 = 13; el contraataque hace 10 + 7 = 17; el segundo, 10.
    const r = fight(
      {},
      {
        stats: { atk: 40, spd: 35, def: 30, res: 30 },
        damage: {
          flatReductions: [{ on: 'first-attack', amount: 700 }],
          damageFromReduction: [{ from: 'first-attack' }],
        },
      },
    );
    expect(damages(r)).toEqual(['a13', 'd17', 'd10']);
    expect(r.strikes[1]!.detail.extra).toBe(7);
  });

  it('variante "un % del daño de antes de reducir"', () => {
    // ⌊20 × 40 %⌋ = 8 → contraataque 10 + 8 = 18.
    const r = fight(
      {},
      {
        damage: {
          percentReductions: [{ on: 'all', percent: 50 }],
          damageFromReduction: [{ from: 'all', percent: 40 }],
        },
      },
    );
    expect(damages(r)).toEqual(['a10', 'd18']);
  });
});

describe('Special de área con modificadores (applyAreaModifiers)', () => {
  it('área + daño extra, luego % (hacia arriba) y luego fijas, sin bajar de 0', () => {
    // 20 + 10 = 30; × 0,5 = 15; − 3 = 12.
    expect(applyAreaModifiers(20, { boosts: [1000], percentReductions: [50], flatReductions: [300] }).damage).toBe(12);
    expect(applyAreaModifiers(5, { flatReductions: [900] }).damage).toBe(0);
    expect(applyAreaModifiers(17, undefined).damage).toBe(17);
  });
});

// ── Skills y estados como datos ──────────────────────────────────────────

const BASE: CombatStats = { atk: 50, spd: 30, def: 30, res: 30 };
function side(weaponType: WeaponTypeId, overrides: Partial<SkillSide> = {}): SkillSide {
  const stats = overrides.stats ?? BASE;
  return {
    skills: [],
    weapon: weaponTypeInfo(weaponType),
    range: 1,
    hp: 40,
    maxHp: 40,
    stats,
    startStats: stats,
    ...overrides,
  };
}

describe('skills de daño extra y reducciones', () => {
  it('Wyvern Ono: daño extra y reducción fija = 20 % de su Def (8,2 → 8)', () => {
    const r = resolveSkills(side('green-axe', { skills: [skill('wyvern-ono')], stats: { ...BASE, def: 41 } }), side('red-sword'));
    expect(r.attacker.attacksTwice).toBe(true);
    expect(r.attacker.damage.boosts).toEqual([{ on: 'all', amount: 800 }]);
    expect(r.attacker.damage.flatReductions).toEqual([{ on: 'all', amount: 800 }]);
  });

  it("Dragon's Wrath 4 se calcula con los stats finales del combate (Remote Sparrow suma antes)", () => {
    // Atk 50 + 7 = 57 contra Res 30: 25 % de 27 = 6,75 → 6.
    const r = resolveSkills(
      side('red-breath', { skills: [skill('remote-sparrow'), skill('dragons-wrath-4')] }),
      side('red-sword'),
    );
    expect(r.attacker.damage.boosts).toEqual([{ on: 'first-strike', amount: 600 }]);
    expect(r.attacker.damage.percentReductions).toEqual([
      { on: 'first-strike', percent: 30 },
      { on: 'first-strike', percent: 25 },
    ]);
  });

  it('Close Call 4: Spd +7 solo en comparaciones (activa la reducción)', () => {
    // Rival Spd 30 − 4 = 26; la unidad tiene 25 (+7 = 32 al comparar): 6 × 5 = 30 %.
    const r = resolveSkills(side('red-sword'), side('blue-lance', { skills: [skill('close-call-4')], stats: { ...BASE, spd: 25 } }));
    expect(r.defender.phantom).toEqual({ spd: 7 });
    expect(r.attacker.stats.spd).toBe(26);
    expect(r.defender.stats.spd).toBe(25);
    expect(r.defender.damage.percentReductions).toEqual([{ on: 'all', percent: 30 }]);
  });

  it('Deflect Melee 3: solo contra espadas, lanzas y hachas', () => {
    const seal = skill('deflect-melee-3');
    expect(resolveSkills(side('red-sword'), side('blue-lance', { skills: [seal] })).defender.damage.percentReductions).toEqual([
      { on: 'consecutive', percent: 80 },
    ]);
    expect(resolveSkills(side('red-tome'), side('blue-lance', { skills: [seal] })).defender.damage.percentReductions).toEqual([]);
  });

  it('Dragon Wall 3 actúa en el combate y contra el Special de área', () => {
    const wall = side('blue-lance', { skills: [skill('dragon-wall-3')], stats: { ...BASE, res: 40 } });
    // Res 40 contra 30: 10 × 4 = 40 % (máximo 40).
    expect(resolveSkills(side('red-sword'), wall).defender.damage.percentReductions).toEqual([{ on: 'all', percent: 40 }]);
    expect(resolveAreaModifiers(side('red-sword'), wall).percentReductions).toEqual([40]);
  });

  it('una reducción solo de combate no cuenta contra el área', () => {
    const { sources, ...r } = resolveAreaModifiers(side('red-sword'), side('blue-lance', { skills: [skill('urvan')] }));
    expect(r).toEqual({ countChange: 0, prevented: false, boosts: [], lowerDefense: false, percentReductions: [], flatReductions: [] });
    expect(sources).toEqual({ boosts: [], percentReductions: [], flatReductions: [] });
  });
});

describe('estados de daño extra y reducciones', () => {
  it('Exposure: el rival hace +10 de daño', () => {
    const r = resolveSkills(side('red-sword'), side('blue-lance', { statuses: [status('exposure')] }));
    expect(r.attacker.damage.boosts).toEqual([{ on: 'all', amount: 1000 }]);
  });

  it('Halves non-Special damage reduction rebaja las reducciones del rival', () => {
    const r = resolveSkills(
      side('red-sword', { statuses: [status('halves-non-special-damage-reduction')] }),
      side('blue-lance', { statuses: [status('dodge')], stats: { ...BASE, spd: 40 } }),
    );
    expect(r.defender.damage.percentReductions).toEqual([{ on: 'all', percent: 40 }]);
    expect(r.defender.damage.reductionReducers).toEqual([50]);
  });

  it('Share Spoils+: −5 a todo y se anulan sus reducciones %', () => {
    const r = resolveSkills(side('red-sword'), side('blue-lance', { statuses: [status('share-spoils-plus')] }));
    expect(r.defender.stats).toEqual({ atk: 45, spd: 25, def: 25, res: 25 });
    expect(r.defender.damage.reductionsNeutralized).toBe(true);
  });

  it('Treachery suma el total de sus bonus, también al área', () => {
    const treachery = side('red-sword', { statuses: [status('treachery')], bonuses: { atk: 6, spd: 6 } });
    expect(resolveSkills(treachery, side('blue-lance')).attacker.damage.boosts).toEqual([{ on: 'all', amount: 1200 }]);
    expect(resolveAreaModifiers(treachery, side('blue-lance')).boosts).toEqual([1200]);
  });

  it('Collapsed Star: solo en el primer combate del turno que inicia el rival', () => {
    const star = (first: boolean) =>
      side('blue-lance', { statuses: [status('collapsed-star')], situation: { firstCombatThisTurn: first } });
    expect(resolveSkills(side('red-sword'), star(true)).defender.damage.caps).toEqual([{ on: 'first-attack', max: 1 }]);
    expect(resolveSkills(side('red-sword'), star(false)).defender.damage.caps).toEqual([]);
    // Si la unidad con el estado inicia, no actúa.
    expect(resolveSkills(star(true), side('blue-lance')).attacker.damage.caps).toEqual([]);
  });

  it('Hexblade también en el área', () => {
    const hex = side('red-tome', { statuses: [status('hexblade')] });
    expect(resolveSkills(hex, side('blue-lance')).attacker.damage.lowerDefense).toBe(true);
    expect(resolveAreaModifiers(hex, side('blue-lance')).lowerDefense).toBe(true);
  });
});

describe('runBattle: Special de área con daño extra y reducción de área', () => {
  it('Wo Dao+ suma 10 al área; "Reduce AoE damage taken" la baja un 80 %', () => {
    const alfonse = (weapon: string) => fighter(ALFONSE, [weapon, 'blazing-flame'], { specialCount: 0 });
    const knight = (statuses: StatusData[] = []) => ({ ...fighter(TEST_KNIGHT, [TEST_AXE]), statuses });
    const plain = runBattle(alfonse('wo-dao-plus'), knight());
    const atk = plain.attacker.statsBeforeCombat.atk;
    const def = plain.defender.statsBeforeCombat.def;
    const base = Math.floor(((atk - def) * 150) / 100);
    expect(plain.aoeDamage).toBe(base + 10);
    // ⌈(base + 10) × 0,2⌉.
    const reduced = runBattle(alfonse('wo-dao-plus'), knight([status('reduce-aoe-damage')]));
    expect(reduced.aoeDamage).toBe(Math.ceil((base + 10) / 5));
  });
});

describe('validación de los efectos nuevos', () => {
  const base = { id: 'x', name: 'X', wikiPage: 'X', slot: 'a', exclusive: false };
  const check = (then: unknown[]) => validateSkills([{ ...base, effects: [{ when: 'during-combat', then }] }]);

  it('acepta los efectos nuevos bien formados', () => {
    const r = check([
      { type: 'damage-boost', amount: { terms: [{ stat: 'def', who: 'unit', moment: 'current', percent: 20 }] }, on: 'special', aoe: true },
      { type: 'damage-reduction', percent: 40, applies: 'both' },
      { type: 'flat-damage-reduction', amount: 5, on: 'unit-special' },
      { type: 'damage-cap', on: 'first-attack' },
      { type: 'reduce-damage-reduction', percent: 50, of: 'foe' },
      { type: 'neutralize-damage-reduction', of: 'unit' },
      { type: 'damage-from-reduction', from: 'first-attack' },
      { type: 'phantom-stat', stats: { spd: 7 } },
      { type: 'lower-defense', aoe: true },
    ]);
    expect(r.errors).toEqual([]);
  });

  it.each([
    ['daño extra de área solo en el primer ataque', { type: 'damage-boost', amount: 5, on: 'first-attack', aoe: true }],
    ['reducción de área con alcance', { type: 'damage-reduction', percent: 40, on: 'consecutive', applies: 'aoe' }],
    ['porcentaje fuera de rango', { type: 'damage-reduction', percent: 140 }],
    ['alcance desconocido', { type: 'flat-damage-reduction', amount: 5, on: 'second-attack' }],
  ])('rechaza: %s', (_desc, effect) => {
    expect(check([effect]).ok).toBe(false);
  });
});
