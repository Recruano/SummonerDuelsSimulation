/**
 * Triángulo de armas, afinidad (Triangle Adept) y Cancel Affinity.
 * Reglas y fuente: docs/mecanicas/combate.md §5.
 */
import type { TriangleEffect } from './damage';
import { NO_TRIANGLE } from './damage';
import type { Color } from './types';

const BEATS: Readonly<Record<Color, Color | null>> = {
  red: 'green',
  green: 'blue',
  blue: 'red',
  colorless: null,
};

/** +1 si `attacker` tiene ventaja sobre `defender`, −1 si desventaja, 0 si nada. */
export function colorAdvantage(attacker: Color, defender: Color): -1 | 0 | 1 {
  if (BEATS[attacker] === defender) return 1;
  if (BEATS[defender] === attacker) return -1;
  return 0;
}

/** Cambios del color y de la ventaja con los que cuenta una unidad. */
export interface TriangleShift {
  /** Cuenta como de este color (Styles "Weapon Triangle"). */
  readonly color?: Color;
  /** Escalones que gana: desventaja → nada → ventaja (Ruined Sky Style). */
  readonly stages?: number;
}

/**
 * Ventaja de `attacker` sobre `defender` (+1, 0 o −1) con el color con el que
 * cuenta cada uno y sus escalones: los que gana uno los pierde el otro.
 */
export function triangleDirection(attacker: Color, defender: Color, a: TriangleShift = {}, d: TriangleShift = {}): -1 | 0 | 1 {
  const base = colorAdvantage(a.color ?? attacker, d.color ?? defender);
  return Math.min(1, Math.max(-1, base + (a.stages ?? 0) - (d.stages ?? 0))) as -1 | 0 | 1;
}

/** Skills de una unidad que modifican el triángulo. */
export interface TriangleSkills extends TriangleShift {
  /** Afinidad extra en %: Triangle Adept 1/2/3 → 10/15/20; armas gema → 20. 0 = ninguna. */
  readonly affinity: number;
  /** Nivel de la skill Cancel Affinity (0 = no la tiene). */
  readonly cancelAffinity: 0 | 1 | 2 | 3;
  /** Su Cancel Affinity solo mira las afinidades del rival: la propia sigue contando (el estado). */
  readonly keepsAffinity?: boolean;
  /** Tiene ventaja de color sea cual sea el color del rival (tomos -raven, Duality, Emblem Leif). */
  readonly advantage?: boolean;
  /** Un efecto anula las afinidades de las dos unidades. */
  readonly affinityNeutralized?: boolean;
}

export const NO_TRIANGLE_SKILLS: TriangleSkills = { affinity: 0, cancelAffinity: 0 };

/**
 * Aporte de la afinidad de `owner`, según el Cancel Affinity de su rival.
 * - Cancel Affinity (skill, cualquier nivel) anula la afinidad propia; el estado, no.
 * - CA 1 anula la afinidad del rival.
 * - CA 2 la anula solo si el portador de CA está en desventaja.
 * - CA 3 la invierte si el portador de CA está en desventaja.
 */
function affinityContribution(owner: TriangleSkills, rival: TriangleSkills, rivalAtDisadvantage: boolean): number | null {
  if (owner.affinity <= 0 || (owner.cancelAffinity > 0 && !owner.keepsAffinity)) return null;
  switch (rival.cancelAffinity) {
    case 0:
      return owner.affinity;
    case 1:
      return null;
    case 2:
      return rivalAtDisadvantage ? null : owner.affinity;
    case 3:
      return rivalAtDisadvantage ? -owner.affinity : owner.affinity;
  }
}

/**
 * Efecto del triángulo en un golpe de `attacker` contra `defender`.
 *
 * Modelo: un único modificador por combate (20 % + afinidad), que suma al que
 * tiene ventaja y resta al que tiene desventaja. Si las dos unidades tienen
 * afinidad, cuenta solo la mayor (no se acumulan).
 * TODO(verificar): que el modificador sea simétrico con Cancel Affinity 3 (la
 * tabla de la wiki solo muestra el de la unidad con CA).
 */
export function triangleEffect(
  attackerColor: Color,
  defenderColor: Color,
  attacker: TriangleSkills = NO_TRIANGLE_SKILLS,
  defender: TriangleSkills = NO_TRIANGLE_SKILLS,
): TriangleEffect {
  // Ventaja añadida (tomos -raven, Duality, Emblem Leif): vale con cualquier
  // color, también incoloro, y el rival queda en desventaja. Si la tienen las
  // dos unidades, se anulan y cuentan los colores.
  let direction = triangleDirection(attackerColor, defenderColor, attacker, defender);
  if (attacker.advantage && !defender.advantage) direction = 1;
  else if (defender.advantage && !attacker.advantage) direction = -1;
  if (direction === 0) return NO_TRIANGLE;
  if (attacker.affinityNeutralized || defender.affinityNeutralized) return { direction, percent: 20 };

  const contributions = [
    affinityContribution(attacker, defender, direction > 0),
    affinityContribution(defender, attacker, direction < 0),
  ].filter((c): c is number => c !== null);

  const affinity = contributions.length > 0 ? Math.max(...contributions) : 0;
  return { direction, percent: 20 + affinity };
}
