/**
 * Daño de un golpe y daño del pronóstico de combate.
 * Reglas y fuente: docs/mecanicas/combate.md §3 y §4.
 *
 * Todo con enteros. Los importes que pueden tener decimales (p. ej. "20 % de
 * la Def") se llevan en **centésimas**. Cada efecto llega ya redondeado hacia
 * abajo por su cuenta (skills/amount.ts); aquí solo se suman.
 */

/** Cantidad en centésimas: 1140 = 11,40. */
export type Hundredths = number;

/** Una cantidad entera (p. ej. "inflige 10 de daño"), en centésimas. */
export const flat = (amount: number): Hundredths => amount * 100;

/** El `percent` % de `value` (p. ej. "20 % de la Def"), en centésimas, sin redondear. */
export const percentOf = (value: number, percent: number): Hundredths => value * percent;

function floorHundredths(amounts: readonly Hundredths[] | undefined): number {
  if (!amounts || amounts.length === 0) return 0;
  return Math.floor(amounts.reduce((a, b) => a + b, 0) / 100);
}

// ── Modificadores del Atk y de la defensa ────────────────────────────────

/** Efecto del triángulo de armas sobre un golpe. */
export interface TriangleEffect {
  /** +1: el atacante tiene ventaja; −1: desventaja; 0: ninguna. */
  readonly direction: -1 | 0 | 1;
  /** Magnitud en %: 20 normal; 30/35/40 con afinidad; 10/5/0 con Cancel Affinity 3. */
  readonly percent: number;
}

export const NO_TRIANGLE: TriangleEffect = { direction: 0, percent: 0 };

/** Efectividad: ⌊Atk × 1,5⌋. */
export function applyEffectiveness(atk: number): number {
  return Math.floor((atk * 3) / 2);
}

/** Ventaja: ⌊Atk × (1 + m)⌋. Desventaja: ⌈Atk × (1 − m)⌉. */
export function applyTriangle(atk: number, triangle: TriangleEffect): number {
  if (triangle.direction > 0) return Math.floor((atk * (100 + triangle.percent)) / 100);
  if (triangle.direction < 0) return Math.ceil((atk * (100 - triangle.percent)) / 100);
  return atk;
}

/** Casilla defensiva: ⌊Def × 1,3⌋. */
export function applyDefensiveTerrain(defense: number): number {
  return Math.floor((defense * 13) / 10);
}

/**
 * Una reducción porcentual: un % entero, o un % rebajado por efectos como
 * "Halves non-Special damage reduction" (ver reducedPercent).
 */
export type PercentReduction = number | { readonly percent: number; readonly reducedBy: readonly number[] };

function checkPercent(p: number): void {
  if (!Number.isInteger(p) || p < 0 || p > 100) {
    throw new Error(`Porcentaje no válido: ${p} (debe ser un entero de 0 a 100)`);
  }
}

/**
 * % de una reducción rebajada: ⌈p × Π(100 − rᵢ) / 100ⁿ⌉. Se redondea hacia
 * arriba una sola vez, al final. Lo dice el ejemplo de la descripción oficial
 * (Mag. Null Follow, Spd/Res Tempo 4…): 45 % a la mitad = 23 %.
 * Varias rebajas se multiplican (40 % a la mitad dos veces = 10 %) sin
 * redondear entre una y otra: 50 % con rebajas de 50, 50 y 28 % es un 9 %
 * (visto en el juego: 310 → 283); redondeando cada vez sería 10 %.
 */
export function reducedPercent(percent: number, reducedBy: readonly number[]): number {
  checkPercent(percent);
  let num = BigInt(percent);
  let den = 1n;
  for (const r of reducedBy) {
    checkPercent(r);
    num *= BigInt(100 - r);
    den *= 100n;
  }
  return Number((num + den - 1n) / den);
}

/**
 * Reducciones porcentuales: se multiplican entre sí y se redondea hacia arriba:
 * ⌈x × Π(100 − pᵢ) / 100ⁿ⌉. Con BigInt para que nunca haya error de redondeo.
 */
export function applyPercentReductions(damage: number, reductions: readonly PercentReduction[]): number {
  if (reductions.length === 0) return damage;
  let num = BigInt(damage);
  let den = 1n;
  for (const r of reductions) {
    const percent = typeof r === 'number' ? r : reducedPercent(r.percent, r.reducedBy);
    checkPercent(percent);
    num *= BigInt(100 - percent);
    den *= 100n;
  }
  return Number((num + den - 1n) / den);
}

// ── Golpe completo ───────────────────────────────────────────────────────

export interface HitInput {
  /** Atk del atacante en combate (visible + bonus/penalizaciones + bonus de combate). */
  readonly atk: number;
  /** Def o Res del defensor en combate, según el tipo de daño del atacante. */
  readonly defense: number;
  readonly effective?: boolean;
  readonly triangle?: TriangleEffect;
  readonly defensiveTerrain?: boolean;
  /** El atacante usa bastón y nada anula la penalización (daño a la mitad). */
  readonly staffPenalty?: boolean;
  /**
   * Si un Special ofensivo se activa en este golpe: su daño extra, en
   * centésimas. Recibe el DañoBase (los Specials "aumenta el daño un X %"
   * calculan sobre él).
   */
  readonly specialDamage?: (baseDamage: number) => Hundredths;
  /** Efectos "inflige X de daño" (en centésimas), cada uno ya redondeado. */
  readonly fixedDamage?: readonly Hundredths[];
  /** Efectos "reduce el daño un X %" del defensor (ver PercentReduction). */
  readonly percentReductions?: readonly PercentReduction[];
  /** Efectos "reduce el daño en X" del defensor (en centésimas), cada uno ya redondeado. */
  readonly fixedReduction?: readonly Hundredths[];
  /**
   * "Reduce el daño a un máximo de N" (Collapsed Star): se aplica después de
   * las demás reducciones (y del % de Potent Follow) y nunca sube el daño. Con varios, el menor N.
   */
  readonly damageCap?: number;
  /**
   * Golpe de Potent Follow: X % del daño que ya habría hecho, es decir, DESPUÉS
   * de las reducciones % y fijas, hacia abajo (combate.md §7).
   */
  readonly potentPercent?: number;
  /**
   * Otros % del daño de quien golpea ("el daño del rival se calcula al 50 %"): van en el mismo sitio
   * que el de Potent Follow, DESPUÉS de las reducciones (combate.md §3).
   * TODO(verificar): con varios a la vez se multiplican y se redondea una sola vez, hacia abajo.
   */
  readonly damageScales?: readonly number[];
  /** Si el daño antes de las reducciones es menor que esto, pasa a ser esto (Bane). */
  readonly minBeforeReductions?: number;
  /** Daño mínimo del golpe, después de las reducciones (Umbra Burst). */
  readonly minDamage?: number;
}

export interface HitResult {
  /** Atk tras efectividad y triángulo. */
  readonly attack: number;
  /** Def/Res tras la casilla defensiva. */
  readonly mitigation: number;
  /** máx(0, attack − mitigation). */
  readonly baseDamage: number;
  /** ⌊daño del Special⌋ que se sumó (0 si no hubo). */
  readonly specialDamage: number;
  /** ⌊daño extra⌋ que se sumó. */
  readonly extraDamage: number;
  /** Lo que quitó la mitad de daño de los bastones. */
  readonly staffReduced: number;
  /** Lo que cambiaron los % de damageScales, después de las reducciones (negativo si lo bajan). */
  readonly scaled: number;
  /** Lo que cambió el % de Potent Follow, después de las reducciones (negativo si lo baja; 0 si no hay). */
  readonly potentChange: number;
  /** Lo que subió antes de las reducciones hasta minBeforeReductions (Bane). */
  readonly raised: number;
  /** Lo que subió al final hasta minDamage (Umbra Burst). */
  readonly floored: number;
  /** Daño antes de las reducciones (tras el bastón y los mínimos de antes). */
  readonly beforeReductions: number;
  /** Lo que quitaron las reducciones porcentuales. */
  readonly percentReduced: number;
  /** Lo que quitaron las reducciones fijas y el tope (sin pasar de 0). */
  readonly flatReduced: number;
  /** Daño final del golpe (≥ 0). No está limitado a los HP que le quedan al rival. */
  readonly damage: number;
}

/** Daño de un golpe, paso a paso según combate.md §3. */
export function computeHit(input: HitInput): HitResult {
  let attack = input.atk;
  if (input.effective) attack = applyEffectiveness(attack);
  attack = applyTriangle(attack, input.triangle ?? NO_TRIANGLE);

  const mitigation = input.defensiveTerrain ? applyDefensiveTerrain(input.defense) : input.defense;

  let x = attack - mitigation;
  const baseDamage = Math.max(0, x);

  // El Special se suma ANTES de pasar los negativos a 0; el daño fijo, DESPUÉS.
  const special = input.specialDamage ? floorHundredths([input.specialDamage(baseDamage)]) : 0;
  x += special;
  const extraDamage = floorHundredths(input.fixedDamage);
  x = Math.max(0, x) + extraDamage;

  const beforeStaff = x;
  if (input.staffPenalty) x = Math.floor(x / 2);
  const afterStaff = x;
  x = Math.max(x, input.minBeforeReductions ?? 0);
  const beforeReductions = x;
  x = applyPercentReductions(x, input.percentReductions ?? []);
  const afterPercent = x;
  x = Math.max(0, x - floorHundredths(input.fixedReduction));
  const afterFlat = x;
  // Los "el daño se calcula al X %" se aplican al daño que ya habría hecho el golpe. Fell Barrier, en el
  // juego: 95 tras el 40 %, menos 49 → 46 → 23; con la mitad antes daría 0. Con Potent Follow, igual:
  // 26 después de las reducciones → 13. También lo dice la wiki.
  const scaledBy = (percents: readonly number[]) => (percents.length === 0 ? afterFlat : Math.floor(percents.reduce((n, p) => n * p, afterFlat) / 100 ** percents.length));
  const scales = input.damageScales ?? [];
  const afterScales = scaledBy(scales);
  x = input.potentPercent === undefined ? afterScales : scaledBy([...scales, input.potentPercent]);
  // El tope ("máximo N") va el último: con 41 de reducción fija y tope 1, el juego
  // enseña 1. La wiki dice que se suma a las demás
  // reducciones (plantilla Max1DamageReduction), y eso daría 0.
  const reduced = Math.min(x, input.damageCap ?? x);
  const damage = Math.max(reduced, input.minDamage ?? 0);

  return {
    attack,
    mitigation,
    baseDamage,
    specialDamage: special,
    extraDamage,
    staffReduced: beforeStaff - afterStaff,
    scaled: afterScales - afterFlat,
    potentChange: x - afterScales,
    raised: beforeReductions - afterStaff,
    floored: damage - reduced,
    beforeReductions,
    percentReduced: beforeReductions - afterPercent,
    flatReduced: afterPercent - afterFlat + (x - reduced),
    damage,
  };
}

// ── Pronóstico de combate ────────────────────────────────────────────────

export interface ForecastInput {
  readonly atk: number;
  readonly defense: number;
  readonly effective?: boolean;
  readonly triangle?: TriangleEffect;
  readonly defensiveTerrain?: boolean;
  readonly staffPenalty?: boolean;
  /** Solo el daño fijo "constante" (que no cambia durante el combate). */
  readonly constantFixedDamage?: readonly Hundredths[];
}

/**
 * Daño que muestra el pronóstico de combate:
 * ⌊máx(0, DañoBase + ⌊DañoFijoConstante⌋) × MultBastón⌋.
 * No incluye Specials, daño situacional ni reducciones (combate.md §4).
 */
export function forecastDamage(input: ForecastInput): number {
  const { baseDamage } = computeHit({
    atk: input.atk,
    defense: input.defense,
    effective: input.effective ?? false,
    triangle: input.triangle ?? NO_TRIANGLE,
    defensiveTerrain: input.defensiveTerrain ?? false,
  });
  const x = Math.max(0, baseDamage + floorHundredths(input.constantFixedDamage));
  return input.staffPenalty ? Math.floor(x / 2) : x;
}
