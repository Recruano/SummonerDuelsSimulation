/**
 * Daño de un golpe. Los casos con nombre vienen de los ejemplos resueltos de la
 * página "Damage calculation" de la wiki (CC BY-NC-SA), consultada el 2026-12-18.
 */
import { describe, expect, it } from 'vitest';
import {
  applyPercentReductions,
  computeHit,
  flat,
  forecastDamage,
  percentOf,
  type TriangleEffect,
} from '../../src/engine/damage';

const ADV: TriangleEffect = { direction: 1, percent: 20 };
const DISADV: TriangleEffect = { direction: -1, percent: 20 };

describe('ejemplos de la wiki: combate simple', () => {
  it('ataque enemigo: 52 de Atk contra 36 de Def → 16', () => {
    expect(computeHit({ atk: 52, defense: 36 }).damage).toBe(16);
  });

  it('ataque del jugador contra un defensor en casilla defensiva: 61 − ⌊31 × 1,3⌋ → 21', () => {
    const hit = computeHit({ atk: 55 + 6, defense: 31, defensiveTerrain: true });
    expect(hit.mitigation).toBe(40);
    expect(hit.damage).toBe(21);
  });
});

describe('ejemplos de la wiki: ventaja, efectividad y Special', () => {
  it('ataque enemigo con desventaja: ⌈49 × 0,8⌉ = 40, − 29 → 11', () => {
    const hit = computeHit({ atk: 49, defense: 26 + 3, triangle: DISADV });
    expect(hit.attack).toBe(40);
    expect(hit.damage).toBe(11);
  });

  it('pronóstico del jugador, efectivo y con ventaja: ⌊⌊61 × 1,5⌋ × 1,2⌋ = 109, − 37 → 72', () => {
    const input = { atk: 58 + 3, defense: 37, effective: true, triangle: ADV };
    expect(computeHit(input).attack).toBe(109);
    expect(forecastDamage(input)).toBe(72);
  });

  it('ataque del jugador con Glimmer (+50 % del DañoBase): 72 + ⌊36⌋ → 108', () => {
    const hit = computeHit({
      atk: 58 + 3,
      defense: 37,
      effective: true,
      triangle: ADV,
      specialDamage: (base) => percentOf(base, 50),
    });
    expect(hit.baseDamage).toBe(72);
    expect(hit.damage).toBe(108);
  });
});

describe('ejemplos de la wiki: bastón', () => {
  it('58 − 25 = 33, + 10 de daño fijo = 43, mitad por bastón → 21', () => {
    const hit = computeHit({ atk: 48 + 10, defense: 25, fixedDamage: [flat(10)], staffPenalty: true });
    expect(hit.damage).toBe(21);
  });

  it('el pronóstico también aplica el daño fijo constante y la mitad por bastón', () => {
    expect(forecastDamage({ atk: 58, defense: 25, constantFixedDamage: [flat(10)], staffPenalty: true })).toBe(21);
  });
});

describe('ejemplos de la wiki: daño fijo y reducción fija (Wyvern Ono, 20 % de la Def)', () => {
  it('ataque del jugador: ⌈53 × 0,8⌉ = 43, − 30 = 13, + ⌊57 × 20 %⌋ = 11 → 24', () => {
    const hit = computeHit({ atk: 53, defense: 37 - 7, triangle: DISADV, fixedDamage: [percentOf(57, 20)] });
    expect(hit.damage).toBe(24);
  });

  it('pronóstico enemigo: ⌊42 × 1,2⌋ = 50, − 42 → 8', () => {
    expect(forecastDamage({ atk: 49 - 7, defense: 42, triangle: ADV })).toBe(8);
  });

  it('ataque enemigo: 8 − ⌊11,4⌋ = −3 → 0 (nunca negativo)', () => {
    const hit = computeHit({ atk: 49 - 7, defense: 42, triangle: ADV, fixedReduction: [percentOf(57, 20)] });
    expect(hit.damage).toBe(0);
  });
});

describe('ejemplos de la wiki: daño situacional y reducción porcentual', () => {
  it('pronóstico enemigo: ⌈⌊52 × 1,5⌋ × 0,8⌉ = 63, − 48 → 15', () => {
    expect(forecastDamage({ atk: 52, defense: 38 + 10, effective: true, triangle: DISADV })).toBe(15);
  });

  it('ataque enemigo con dos reducciones del 25 %: ⌈15 × 0,5625⌉ → 9', () => {
    const hit = computeHit({ atk: 52, defense: 38 + 10, effective: true, triangle: DISADV, percentReductions: [25, 25] });
    expect(hit.damage).toBe(9);
  });

  it('ataque del jugador con dos daños del 25 % de (Atk − Res): 68 + ⌊26,5⌋ → 94 (se suma y luego se redondea)', () => {
    const extra = percentOf(63 + 15 - 25, 25); // 13,25 cada uno
    const hit = computeHit({ atk: 63 + 15, defense: 25, triangle: ADV, fixedDamage: [extra, extra] });
    expect(hit.baseDamage).toBe(68);
    expect(hit.damage).toBe(94);
  });
});

describe('ejemplo de la wiki: caso completo (Naga contra Tiki)', () => {
  const input = {
    atk: 63 + 12,
    defense: 31 + 4,
    effective: true,
    triangle: ADV,
    defensiveTerrain: true,
  } as const;

  it('pronóstico: ⌊⌊75 × 1,5⌋ × 1,2⌋ = 134, − ⌊35 × 1,3⌋ = 89, + 10 constante → 99', () => {
    expect(computeHit(input).baseDamage).toBe(89);
    expect(forecastDamage({ ...input, constantFixedDamage: [flat(10)] })).toBe(99);
  });

  it('ataque: 89 + ⌊10 + 10 + 10⌋ = 119, × 0,49 → ⌈58,31⌉ = 59, − 5 → 54', () => {
    const hit = computeHit({
      ...input,
      fixedDamage: [flat(10), percentOf(75 - 35, 25), percentOf(75 - 35, 25)],
      percentReductions: [30, 30],
      fixedReduction: [flat(5)],
    });
    expect(hit.damage).toBe(54);
  });
});

describe('detalles de la fórmula', () => {
  it('el Special se suma antes de pasar los negativos a 0 (fórmula completa de la wiki)', () => {
    // Atk 30 contra Def 35: déficit de 5. Un Special de +10 deja 5, no 10.
    // TODO(verificar) con un caso real (combate.md §3).
    const hit = computeHit({ atk: 30, defense: 35, specialDamage: () => flat(10) });
    expect(hit.baseDamage).toBe(0);
    expect(hit.damage).toBe(5);
  });

  it('el daño fijo se suma después de pasar los negativos a 0', () => {
    expect(computeHit({ atk: 30, defense: 35, fixedDamage: [flat(10)] }).damage).toBe(10);
  });

  it('las reducciones porcentuales se calculan con enteros, sin errores de coma flotante', () => {
    // En coma flotante, 100 × (1 − 0,7) = 30,000000000000004 → redondeado hacia arriba daría 31.
    expect(applyPercentReductions(100, [70])).toBe(30);
    expect(applyPercentReductions(119, [30, 30])).toBe(59);
    expect(applyPercentReductions(50, [])).toBe(50);
  });

  it('rechaza una reducción porcentual imposible', () => {
    expect(() => applyPercentReductions(10, [120])).toThrow();
  });

  it('el pronóstico no incluye el Special ni las reducciones', () => {
    const input = { atk: 61, defense: 37 };
    expect(forecastDamage(input)).toBe(24);
    expect(computeHit({ ...input, specialDamage: (b) => percentOf(b, 50), percentReductions: [50] }).damage).toBe(18);
  });
});
