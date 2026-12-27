/**
 * Orden de los ataques en un combate: contraataque, ataques dobles (follow-up),
 * "ataca dos veces" (armas Brave), Vantage y Desperation.
 * Reglas y fuentes: docs/mecanicas/combate.md §7.
 *
 * Este módulo recibe los efectos ya resueltos (p. ej. "el defensor tiene
 * Vantage activo"). Decidir si una skill se activa, o si otra la neutraliza
 * (Hardy Bearing, Null C-Disrupt…), es trabajo del sistema de skills.
 */
import type { WeaponRange } from '../types';

export type CombatSide = 'attacker' | 'defender';

/** Un golpe del combate. */
export interface Strike {
  readonly side: CombatSide;
  /** El golpe pertenece al ataque doble (follow-up) de su unidad. */
  readonly followUp: boolean;
  /** Golpe dentro del mismo ataque: 2 solo si la unidad "ataca dos veces". */
  readonly hit: 1 | 2;
  /** Golpe extra de Potent Follow: hace este % del daño (cuenta como ataque doble). */
  readonly potent?: number;
}

// ── Contraataque ─────────────────────────────────────────────────────────

export interface CounterInput {
  readonly attackerRange: WeaponRange;
  /** Alcances que pueden contraatacar, si no es solo el del atacante (Style, Cadenza). */
  readonly counterRanges?: readonly number[];
  /** null: el defensor no tiene arma. */
  readonly defenderRange: WeaponRange | null;
  /** Puede contraatacar a cualquier distancia (Distant Counter, Close Counter…). */
  readonly counterAnyRange?: boolean;
  /** Algún efecto le impide contraatacar (Windsweep, Firesweep…), ya sin los neutralizados. */
  readonly counterPrevented?: boolean;
}

/**
 * El defensor contraataca si su arma tiene el alcance de la distancia del
 * combate (el alcance del atacante) o si un efecto se lo permite a cualquier
 * distancia. Un efecto que impide contraatacar gana a los dos.
 * Los bastones siguen la regla general (alcance 2).
 * Con un Style de alcance o en Cadenza cambia qué alcances valen (counterRanges).
 */
export function canCounterattack(input: CounterInput): boolean {
  if (input.defenderRange === null || input.counterPrevented) return false;
  if (input.counterAnyRange) return true;
  return (input.counterRanges ?? [input.attackerRange]).includes(input.defenderRange);
}

// ── Ataque doble (follow-up) ─────────────────────────────────────────────

/**
 * Alcances que contraatacan cuando la distancia no es el alcance del atacante
 * (combate.md §7; wiki, "Range: 2 Style" y "Cadenza"):
 * - Style de alcance: el rival con ese alcance; también los acorazados que
 *   tengan el alcance del arma del atacante. Con `anyArmor` (Fell Surge, Blessed Bow…), los acorazados de
 *   cualquier alcance.
 * - Cadenza: el rival con el mismo alcance que el atacante o con el de la distancia.
 */
export function counterRangesAt(input: {
  readonly attackerRange: WeaponRange;
  readonly distance: number;
  readonly cadenza: boolean;
  readonly defenderArmored: boolean;
  readonly anyArmor?: boolean;
}): readonly number[] {
  if (input.anyArmor && input.defenderArmored) return [1, 2];
  if (input.cadenza) return [input.attackerRange, input.distance];
  if (input.distance === input.attackerRange) return [input.attackerRange];
  return input.defenderArmored ? [input.distance, input.attackerRange] : [input.distance];
}

export interface FollowUpInput {
  /** Spd en combate de la unidad. */
  readonly spd: number;
  /** Spd en combate del rival. */
  readonly foeSpd: number;
  /** Cuántos efectos activos le garantizan el doble. */
  readonly guaranteed?: number;
  /** Cuántos efectos activos le impiden el doble (suyos o del rival). */
  readonly prevented?: number;
  /** Diferencia de Spd necesaria: 5 salvo que una skill la cambie. */
  readonly spdDifference?: number;
}

/** Diferencia de Spd necesaria para hacer un doble, por defecto. */
export const DEFAULT_FOLLOW_UP_SPD_DIFFERENCE = 5;

/**
 * Cada efecto que garantiza el doble cuenta +1 y cada uno que lo impide −1.
 * Si la suma es > 0, dobla; si es < 0, no dobla; si es 0, decide la Spd:
 * dobla con Spd ≥ Spd del rival + 5.
 */
export function makesFollowUp(input: FollowUpInput): boolean {
  const balance = (input.guaranteed ?? 0) - (input.prevented ?? 0);
  if (balance > 0) return true;
  if (balance < 0) return false;
  return input.spd >= input.foeSpd + (input.spdDifference ?? DEFAULT_FOLLOW_UP_SPD_DIFFERENCE);
}

// ── Orden de los golpes ──────────────────────────────────────────────────

export interface OrderSideInput {
  /** Hace un ataque doble (resultado de makesFollowUp). */
  readonly followUp: boolean;
  /** "Ataca dos veces": cada ataque suyo son dos golpes seguidos (armas Brave). */
  readonly attacksTwice?: boolean;
  /**
   * Su doble va inmediatamente después de su primer ataque: Desperation en el
   * atacante; efectos como el de Holy War's End en el defensor.
   */
  readonly followUpImmediately?: boolean;
  /** Potent Follow: % de daño del golpe extra (null o ausente = no lo tiene). */
  readonly potent?: number | null;
}

export interface AttackOrderInput {
  readonly attacker: OrderSideInput;
  readonly defender: OrderSideInput & {
    /** Resultado de canCounterattack. Si no contraataca, no da ningún golpe. */
    readonly counterattacks: boolean;
    /** Vantage: contraataca antes del primer ataque del atacante. */
    readonly vantage?: boolean;
  };
}

/**
 * Lista de golpes del combate, en orden. No tiene en cuenta los HP: el combate
 * se corta cuando una unidad llega a 0 (eso lo hace quien recorre la lista).
 *
 * 1. Turno de prioridad: atacante y luego defensor; con Vantage, al revés.
 * 2. Cada unidad da su primer ataque, por prioridad. Si su doble es inmediato
 *    (Desperation y similares), lo da justo después de su primer ataque.
 * 3. Los demás dobles van al final, en el mismo orden de prioridad.
 * 4. Con "ataca dos veces", cada ataque son dos golpes.
 * 5. Potent Follow: un golpe extra (uno solo, aunque ataque dos veces) justo
 *    después de su doble, o donde iría el doble si no lo hace (wiki, "Potent
 *    Follow"). Cuenta como ataque doble.
 *
 * Comprobado con la tabla "InteractionPriority" de la wiki (ver pruebas).
 * TODO(verificar): defensor con Vantage y doble inmediato contra un atacante
 * con Desperation. Este modelo da Defensor → Defensor → Atacante → Atacante.
 */
export function attackOrder(input: AttackOrderInput): Strike[] {
  interface Participant extends OrderSideInput {
    readonly side: CombatSide;
  }
  const attacker: Participant = { side: 'attacker', ...input.attacker };
  const defender: Participant = { side: 'defender', ...input.defender };

  let priority: Participant[];
  if (!input.defender.counterattacks) priority = [attacker];
  else if (input.defender.vantage) priority = [defender, attacker];
  else priority = [attacker, defender];

  type Attack = { unit: Participant; kind: 'first' | 'follow-up' | 'potent' };
  const attacks: Attack[] = [];
  /** El doble (si lo hace) y el golpe de Potent Follow (si lo tiene), en ese orden. */
  const followUps = (unit: Participant): Attack[] => [
    ...(unit.followUp ? [{ unit, kind: 'follow-up' as const }] : []),
    ...(unit.potent ? [{ unit, kind: 'potent' as const }] : []),
  ];
  const pendingFollowUps: Participant[] = [];
  for (const unit of priority) {
    attacks.push({ unit, kind: 'first' });
    if (unit.followUpImmediately) attacks.push(...followUps(unit));
    else pendingFollowUps.push(unit);
  }
  for (const unit of pendingFollowUps) attacks.push(...followUps(unit));

  return attacks.flatMap(({ unit, kind }): Strike[] => {
    if (kind === 'potent') return [{ side: unit.side, followUp: true, hit: 1, potent: unit.potent as number }];
    const followUp = kind === 'follow-up';
    const first: Strike = { side: unit.side, followUp, hit: 1 };
    return unit.attacksTwice ? [first, { side: unit.side, followUp, hit: 2 }] : [first];
  });
}

/** Un efecto Potent Follow (ver CombatEffect 'potent-follow'). */
export interface PotentFollow {
  readonly percent: number;
  readonly percentNoFollowUp?: number;
  readonly spdMargin?: number;
}

/**
 * % del golpe de Potent Follow de una unidad, o null si no lo tiene: el mayor
 * de sus efectos que se cumplen ("only highest value applied").
 * - Con spdMargin: solo si Spd ≥ Spd del rival + (diferencia necesaria −
 *   margen), sin contar dobles garantizados ni impedidos.
 * - percentNoFollowUp si no hace doble ni ataca dos veces; si no, percent.
 * TODO(verificar): "cannot perform follow-up and attack twice" se lee como
 * "ni doble ni ataca dos veces".
 */
export function potentPercent(
  effects: readonly PotentFollow[] | undefined,
  unit: { spd: number; foeSpd: number; spdDifference: number; followUp: boolean; attacksTwice: boolean },
): number | null {
  let best: number | null = null;
  for (const e of effects ?? []) {
    if (e.spdMargin !== undefined && unit.spd < unit.foeSpd + unit.spdDifference - e.spdMargin) continue;
    const x = !unit.followUp && !unit.attacksTwice ? (e.percentNoFollowUp ?? e.percent) : e.percent;
    if (best === null || x > best) best = x;
  }
  return best;
}

// ── Todo junto ───────────────────────────────────────────────────────────

/** Efectos de una unidad que deciden su doble. */
export interface FollowUpModifiers {
  readonly guaranteed?: number;
  readonly prevented?: number;
  readonly spdDifference?: number;
}

export interface PlanAttacksInput {
  readonly attacker: {
    /** Spd en combate. */
    readonly spd: number;
    readonly range: WeaponRange;
    readonly followUpModifiers?: FollowUpModifiers;
    readonly attacksTwice?: boolean;
    /** Desperation activo. */
    readonly desperation?: boolean;
    readonly potent?: readonly PotentFollow[];
    /** Si su Potent Follow es de menos de X %, pasa a ser de X %. */
    readonly potentRaise?: number;
  };
  readonly defender: {
    /** Spd en combate. */
    readonly spd: number;
    /** null: sin arma. */
    readonly range: WeaponRange | null;
    readonly followUpModifiers?: FollowUpModifiers;
    readonly attacksTwice?: boolean;
    readonly potent?: readonly PotentFollow[];
    readonly potentRaise?: number;
    readonly vantage?: boolean;
    /** Su doble va justo después de su contraataque (p. ej. Holy War's End). */
    readonly followUpImmediately?: boolean;
    /** Alcances que contraatacan (counterRangesAt); por defecto, el del atacante. */
    readonly counterRanges?: readonly number[];
    readonly counterAnyRange?: boolean;
    readonly counterPrevented?: boolean;
  };
}

export interface AttackPlan {
  readonly defenderCounterattacks: boolean;
  readonly attackerFollowUp: boolean;
  readonly defenderFollowUp: boolean;
  /** % de daño del golpe de Potent Follow de cada unidad (null = no lo tiene). */
  readonly attackerPotent?: number | null;
  readonly defenderPotent?: number | null;
  readonly strikes: readonly Strike[];
}

/** Decide contraataque y dobles y devuelve el orden de los golpes. */
export function planAttacks(input: PlanAttacksInput): AttackPlan {
  const { attacker, defender } = input;
  const defenderCounterattacks = canCounterattack({
    attackerRange: attacker.range,
    defenderRange: defender.range,
    ...(defender.counterRanges ? { counterRanges: defender.counterRanges } : {}),
    counterAnyRange: defender.counterAnyRange ?? false,
    counterPrevented: defender.counterPrevented ?? false,
  });
  const attackerFollowUp = makesFollowUp({ spd: attacker.spd, foeSpd: defender.spd, ...attacker.followUpModifiers });
  const defenderFollowUp =
    defenderCounterattacks && makesFollowUp({ spd: defender.spd, foeSpd: attacker.spd, ...defender.followUpModifiers });

  const diff = (m: FollowUpModifiers | undefined) => m?.spdDifference ?? DEFAULT_FOLLOW_UP_SPD_DIFFERENCE;
  const raise = (percent: number | null, to: number | undefined) =>
    percent === null || to === undefined ? percent : Math.max(percent, to);
  const attackerPotent = raise(potentPercent(attacker.potent, {
    spd: attacker.spd,
    foeSpd: defender.spd,
    spdDifference: diff(attacker.followUpModifiers),
    followUp: attackerFollowUp,
    attacksTwice: attacker.attacksTwice ?? false,
  }), attacker.potentRaise);
  // El defensor solo hace el golpe extra si contraataca.
  const defenderPotent = defenderCounterattacks
    ? raise(potentPercent(defender.potent, {
        spd: defender.spd,
        foeSpd: attacker.spd,
        spdDifference: diff(defender.followUpModifiers),
        followUp: defenderFollowUp,
        attacksTwice: defender.attacksTwice ?? false,
      }), defender.potentRaise)
    : null;

  const strikes = attackOrder({
    attacker: {
      followUp: attackerFollowUp,
      attacksTwice: attacker.attacksTwice ?? false,
      followUpImmediately: attacker.desperation ?? false,
      potent: attackerPotent,
    },
    defender: {
      counterattacks: defenderCounterattacks,
      followUp: defenderFollowUp,
      attacksTwice: defender.attacksTwice ?? false,
      followUpImmediately: defender.followUpImmediately ?? false,
      vantage: defender.vantage ?? false,
      potent: defenderPotent,
    },
  });

  return {
    defenderCounterattacks,
    attackerFollowUp,
    defenderFollowUp,
    ...(attackerPotent !== null ? { attackerPotent } : {}),
    ...(defenderPotent !== null ? { defenderPotent } : {}),
    strikes,
  };
}
