/**
 * Fórmulas de los Specials y de su cooldown.
 * Reglas y fuentes: docs/mecanicas/combate.md §8.
 */
import { percentOf, type Hundredths } from '../damage';
import type { Amount, Percent, SpecialDamageFormula, WeaponFamily } from '../types';
import { stepValue, type LiveCounters } from './modifiers';

/**
 * Cooldown máximo con acelerar/ralentizar (p. ej. Killing Edge −1,
 * Lightning Breath +1). Nunca baja de 1.
 */
export function maxCooldown(base: number, change = 0): number {
  return Math.max(1, base + change);
}

/**
 * Carga extra de Special por golpe: los "+1" no se acumulan entre sí, los "−1"
 * tampoco, y un "+1" con un "−1" se anulan.
 */
export function netSpecialCharge(hasBonus: boolean, hasPenalty: boolean): -1 | 0 | 1 {
  if (hasBonus === hasPenalty) return 0;
  return hasBonus ? 1 : -1;
}

/** Lo que hace falta saber en el golpe para calcular el daño de un Special ofensivo. */
export interface SpecialDamageContext {
  /** DañoBase del golpe: máx(0, Atk' − Def'). */
  readonly baseDamage: number;
  /** Stats en combate de la unidad que activa el Special. */
  readonly unitStats: { readonly atk: number; readonly spd: number; readonly def: number; readonly res: number };
  /** Def/Res del rival que se usa en el golpe (con la casilla defensiva). */
  readonly foeMitigation: number;
  readonly unitMaxHp: number;
  readonly unitHp: number;
  /** Stats en combate del rival (fórmula 'foe-stat'). */
  readonly foeStats?: { readonly atk: number; readonly spd: number; readonly def: number; readonly res: number };
  /** Familia de arma del rival (para `against`). */
  readonly foeFamily?: WeaponFamily;
  /** Lo que cuentan las partes variables (`step`) en ese golpe. */
  readonly live?: LiveCounters;
}

/**
 * Daño extra del Special, en centésimas (se redondea hacia abajo al sumarlo).
 * - "+X % del daño": X % del DañoBase (comprobado: ejemplo de Glimmer de la wiki).
 * - "+X % de un stat": X % del stat en combate de la unidad.
 * - "+X % del mayor entre Spd y Def": lo mismo con el mayor de esos stats.
 * - "Def/Res del rival X % menor": X % de su Def/Res en combate, sin lo que suma la casilla defensiva
 *   (visto en el juego: Magic Light contra Res 63 en una casilla defensiva quita 31, no 40).
 * - "+X % del daño recibido": X % de los HP que le faltan al activarse
 *   (nota de la página de Vengeance).
 * - "+X % de un stat del rival": con el stat en combate del rival.
 * - "+X % del mayor Atk de los dos": con los stats en combate de los dos.
 * - "+X de daño": fijo.
 * Con `step`, al % (o a la cantidad fija) se le suma lo que cambia golpe a
 * golpe; con `hpAtLeast`, la fórmula solo cuenta con esos HP al activarse.
 * Con varias fórmulas (Lunar Flash II), se suman en centésimas.
 */
export function specialDamage(
  formula: SpecialDamageFormula | readonly SpecialDamageFormula[],
  ctx: SpecialDamageContext,
): Hundredths {
  if (Array.isArray(formula)) return formula.reduce((sum: number, f) => sum + specialDamage(f, ctx), 0);
  return singleSpecialDamage(formula as SpecialDamageFormula, ctx);
}

/** Los porcentajes calculados (y las fórmulas con condición) se resuelven antes del combate (skills/resolve.ts). */
function resolvedPercent(percent: Percent | Amount): number {
  if (typeof percent !== 'number') throw new Error('El porcentaje del Special no está calculado (ver resolveSkills)');
  return percent;
}

function singleSpecialDamage(formula: SpecialDamageFormula, ctx: SpecialDamageContext): Hundredths {
  if (formula.hpAtLeast !== undefined && ctx.unitHp * 100 < formula.hpAtLeast * ctx.unitMaxHp) return 0;
  const { step } = formula;
  if (step && typeof step.amount !== 'number') throw new Error('La parte variable del Special no está calculada (ver resolveSkills)');
  const extra = step ? stepValue({ ...step, amount: step.amount as number }, ctx.live) : 0;
  switch (formula.from) {
    case 'base-damage':
      return percentOf(ctx.baseDamage, formula.percent + extra);
    case 'unit-stat':
      return percentOf(ctx.unitStats[formula.stat], resolvedPercent(formula.percent) + extra);
    case 'greatest-unit-stat':
      return percentOf(Math.max(...formula.stats.map((k) => ctx.unitStats[k])), formula.percent + extra);
    case 'foe-mitigation':
      return percentOf(ctx.foeMitigation, formula.percent + extra);
    case 'missing-hp':
      return percentOf(ctx.unitMaxHp - ctx.unitHp, formula.percent + extra);
    case 'foe-stat': {
      const against = formula.against;
      const percent =
        against && ctx.foeFamily !== undefined && against.families.includes(ctx.foeFamily) ? against.percent : formula.percent;
      return percentOf(ctx.foeStats?.[formula.stat] ?? 0, percent + extra);
    }
    case 'greatest-of-both':
      return percentOf(Math.max(ctx.unitStats[formula.stat], ctx.foeStats?.[formula.stat] ?? 0), formula.percent + extra);
    case 'flat':
      return (resolvedPercent(formula.amount) + extra) * 100;
  }
}

/**
 * Curación de un Special (Sol, Aether…): X % del daño final del golpe.
 * TODO(verificar): redondeo (aquí hacia abajo) y si cuenta el daño que sobra
 * cuando el golpe deja al rival en 0 (aquí sí cuenta: la wiki dice "daño final").
 */
export function specialHeal(percent: number, damage: number): number {
  return Math.floor(percentOf(damage, percent) / 100);
}

/**
 * Daño de un Special de área: multiplicador × (Atk − Def/Res), con los stats
 * de fuera del combate y sin triángulo de armas. Se redondea hacia abajo
 * (visto en el juego: combate.md §8).
 * TODO(verificar): que los negativos den 0, y si cuenta la efectividad (aquí no).
 */
export function aoeDamage(multiplierPercent: number, atk: number, mitigation: number): number {
  return Math.floor((Math.max(0, atk - mitigation) * multiplierPercent) / 100);
}
