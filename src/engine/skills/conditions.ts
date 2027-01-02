/**
 * Evaluación de las condiciones de las skills.
 * Formato y reglas: docs/mecanicas/skills.md y docs/mecanicas/estados.md.
 */
import { triangleDirection } from '../triangle';
import type {
  AssistKind,
  Color,
  CombatSituation,
  CombatStatKey,
  Comparison,
  EffectivenessTarget,
  MoveType,
  NearbyUnit,
  SkillCondition,
  SpecialEffect,
  WeaponRange,
  StatusData,
} from '../types';
import type { WeaponTypeInfo } from '../weapons';
import { compareNumbers, comparedStat, comparedStats, comparesUnits, countNearby, evaluateAmount, startStats } from './amount';

export { countNearby, type NearbyFilter } from './amount';

/** Lo que una condición puede mirar de cada unidad. */
export interface ConditionUnitView {
  readonly weapon: WeaponTypeInfo;
  readonly moveType?: MoveType;
  readonly mythic?: boolean;
  /** null: sin arma. */
  readonly range: WeaponRange | null;
  /** Lleva un arma Arcane (solo se sabe en el mapa). */
  readonly arcane?: boolean;
  /** HP al empezar el combate (después del Special de área, si lo hubo). */
  readonly hp: number;
  readonly maxHp: number;
  /** Stats en ese momento de la evaluación. */
  readonly stats: Readonly<Record<CombatStatKey, number>>;
  /**
   * Stats al empezar el combate: visibles + bonus − penalizaciones, sin bonus
   * de combate (estados.md §4). Ausente = los mismos que stats.
   */
  readonly startStats?: Readonly<Record<CombatStatKey, number>>;
  /** Stats al empezar la batalla: la ficha, sin Great Talent, bonus del mapa ni lo que dan los legendarios de la temporada. */
  readonly battleStats?: Readonly<Record<CombatStatKey, number>>;
  /** Lo mismo con los HP máximos. */
  readonly battleMaxHp?: number;
  /** Clase de su skill de asistencia, si lleva una. */
  readonly assist?: AssistKind | readonly AssistKind[];
  /** Su asistencia es exclusiva. */
  readonly exclusiveAssist?: boolean;
  /** Lleva un anillo de Engage. */
  readonly engaged?: boolean;
  /** Puede proteger con Savior, por una skill o un estado. */
  readonly carriesSavior?: boolean;
  /** Aliados y rivales cercanos y capitán. Ausente = nadie cerca, no es capitán. */
  readonly situation?: CombatSituation;
  /** Estados activos (id y clase). */
  readonly statuses?: readonly { readonly id: string; readonly kind: StatusData['kind'] }[];
  /** Bonus y penalizaciones de stats visibles (el mayor de cada stat). */
  readonly bonuses?: Readonly<Partial<Record<CombatStatKey, number>>>;
  readonly penalties?: Readonly<Partial<Record<CombatStatKey, number>>>;
  /**
   * Bonus y penalizaciones de stats que cuentan para los valores calculados:
   * sin los neutralizados ni los invertidos por Panic (estados.md §5).
   * Ausente = bonuses / penalties.
   */
  readonly effectiveBonuses?: Readonly<Partial<Record<CombatStatKey, number>>>;
  readonly effectivePenalties?: Readonly<Partial<Record<CombatStatKey, number>>>;
  /** Stats cuyas penalizaciones se le neutralizan en este combate. */
  readonly neutralizedPenalties?: ReadonlySet<CombatStatKey>;
  /** Stats "fantasma": solo cuentan al comparar con el rival (stat-compare y diff). */
  readonly phantom?: Readonly<Partial<Record<CombatStatKey, number>>>;
  /** Su Special: cómo se activa y su cooldown (máximo ya acelerado y el del Special). */
  readonly special?: {
    readonly trigger: SpecialEffect['trigger'];
    readonly maxCooldown: number;
    readonly baseCooldown: number;
    /** Listo al empezar el combate, o activado antes de él (área). */
    readonly ready?: boolean;
    /** Contador al empezar el combate. */
    readonly count?: number;
    /** Id de la skill. */
    readonly id?: string;
  };
  /** Color con el que cuenta en el triángulo, y escalones que gana (triangle-color, triangle-stage). */
  readonly triangle?: { readonly color?: Color; readonly stages?: number; readonly advantage?: boolean };
  /** Dragonflowers usadas. */
  readonly dragonflowers?: number;
  /** Great Talent acumulado de cada stat. */
  readonly greatTalent?: Readonly<Partial<Record<CombatStatKey, number>>>;
  /** Tipos contra los que sus golpes son efectivos. */
  readonly effectiveAgainst?: readonly EffectivenessTarget[];
  /** Dueño de un aura: su relación con la unidad que combate (NearbyUnit.partner y target). */
  readonly relation?: { readonly partner: boolean; readonly target: boolean };
  /** Dueño de un aura: el aliado, tal como está en la situación. */
  readonly nearby?: NearbyUnit;
  /** Puede atacar en este combate / hará un ataque doble (con lo evaluado hasta el momento). */
  readonly canAttack?: () => boolean;
  readonly makesFollowUp?: () => boolean;
  /** "Ataca dos veces" en este combate (lo que se sabe en ese momento de la evaluación). */
  readonly attacksTwice?: boolean;
  /** Las skills de sus aliados están anuladas en este combate. */
  readonly alliesSilenced?: boolean;
}

/** Lo que pasó en el combate: para las condiciones de los bloques de después del combate. */
export interface CombatOutcome {
  readonly unitSpecialTriggered: boolean;
  readonly foeSpecialTriggered: boolean;
  /** Dio al menos un golpe. */
  readonly unitAttacked: boolean;
  readonly foeAttacked: boolean;
  /** Lo que le falta al contador de su Special para estar en su máximo (null = sin Special). */
  readonly unitSpecialBelowMax?: number | null;
  readonly foeSpecialBelowMax?: number | null;
  /** Sobrevivió con 1 HP por un efecto que no es un Special. */
  readonly unitSurvived?: boolean;
  readonly foeSurvived?: boolean;
  /** HP al terminar los golpes, sin redondear, en % de los máximos. */
  readonly unitHpPercent?: number;
  readonly foeHpPercent?: number;
}

export interface ConditionContext {
  /** Quien lleva la skill. */
  readonly unit: ConditionUnitView;
  readonly foe: ConditionUnitView;
  readonly unitInitiates: boolean;
  /** Dueño del aura que se evalúa (por defecto, la unidad). */
  readonly owner?: ConditionUnitView;
  /** Turno del combate; por defecto, 1. */
  readonly turn?: number;
  /** Casillas que se movió quien inició el combate (de punta a punta); por defecto, 0. */
  readonly spacesMoved?: number;
  /** Casillas entre las dos unidades; por defecto, 1. */
  readonly distance?: number;
  /** Se comparan stats de dos unidades: cuentan los "fantasma" (condición compare). */
  readonly comparing?: boolean;
  /** Solo al terminar el combate (condiciones special-triggered y attacked). */
  readonly outcome?: CombatOutcome;
}

export const compare = compareNumbers;

/**
 * "HP ≥ 50 %" y similares, con enteros: compara hp × 100 con percent × maxHp,
 * sin redondear. Con "≥" es lo mismo que redondear el umbral hacia arriba, como
 * en el juego: con 41 HP máximos, "HP ≥ 50 %" pide 21. Con "≤"
 * no se redondea: "HP ≤ 99 %" se cumpliría con la vida llena.
 */
export function hpPercent(hp: number, maxHp: number, op: Comparison, percent: number): boolean {
  return compare(hp * 100, op, percent * maxHp);
}

/**
 * Tiene algún efecto Bonus (o Penalty): un estado de esa clase o un bonus
 * (penalización) de stats mayor que 0. TODO(verificar): si un bonus de stats
 * invertido por Panic o neutralizado sigue contando como efecto Bonus.
 */
export function hasEffectOfKind(view: ConditionUnitView, kind: 'bonus' | 'penalty'): boolean {
  if (view.statuses?.some((s) => s.kind === kind)) return true;
  const stats = kind === 'bonus' ? view.bonuses : view.penalties;
  return Object.values(stats ?? {}).some((v) => (v ?? 0) > 0);
}

export function evaluateCondition(cond: SkillCondition, ctx: ConditionContext): boolean {
  const who = (w: 'unit' | 'foe' | undefined) => (w === 'foe' ? ctx.foe : ctx.unit);
  const whoOrOwner = (w: 'unit' | 'foe' | 'owner' | undefined) => (w === 'owner' ? (ctx.owner ?? ctx.unit) : who(w));
  switch (cond.type) {
    case 'unit-initiates':
      return ctx.unitInitiates;
    case 'foe-initiates':
      return !ctx.unitInitiates;
    case 'unit-hp':
      return hpPercent(ctx.unit.hp, ctx.unit.maxHp, cond.op, cond.percent);
    case 'foe-hp':
      return hpPercent(ctx.foe.hp, ctx.foe.maxHp, cond.op, cond.percent);
    case 'hp-compare':
      return compare(ctx.unit.hp, cond.op, ctx.foe.hp + (cond.plus ?? 0));
    case 'foe-weapon':
    case 'unit-weapon': {
      const view = cond.type === 'foe-weapon' ? ctx.foe : ctx.unit;
      const w = view.weapon;
      if (cond.families && !cond.families.includes(w.family)) return false;
      if (cond.colors && !cond.colors.includes(w.color)) return false;
      if (cond.damage && cond.damage !== w.damage) return false;
      if (cond.range !== undefined && cond.range !== view.range) return false;
      if (cond.type === 'unit-weapon' && cond.arcane && !view.arcane) return false;
      return true;
    }
    case 'stat-compare':
      return compare(
        comparedStat(ctx.unit, ctx.unit.stats, cond.stat),
        cond.op,
        comparedStat(ctx.foe, ctx.foe.stats, cond.foeStat ?? cond.stat) + (cond.plus ?? 0),
      );
    case 'allies-within':
      return compare(countNearby(who(cond.who).situation?.allies, cond, comparedStats(startStats(who(cond.who)), who(cond.who).phantom), ctx.owner), cond.op, cond.count);
    case 'foes-within':
      return compare(countNearby(who(cond.who).situation?.foes, cond, comparedStats(startStats(who(cond.who)), who(cond.who).phantom), ctx.owner), cond.op, cond.count);
    case 'turn':
      return compare(ctx.turn ?? 1, cond.op, cond.value);
    case 'turn-parity':
      return (ctx.turn ?? 1) % 2 === (cond.is === 'odd' ? 1 : 0);
    case 'is-captain':
      return who(cond.who).situation?.isCaptain ?? false;
    case 'first-combat':
      return who(cond.who).situation?.firstCombatThisTurn ?? false;
    case 'has-status': {
      const view = who(cond.who);
      if ('status' in cond) return view.statuses?.some((s) => s.id === cond.status) ?? false;
      return hasEffectOfKind(view, cond.kind);
    }
    case 'compare': {
      const seen = !cond.noPhantom && comparesUnits(cond.left, cond.right) ? { ...ctx, comparing: true } : ctx;
      return compare(evaluateAmount(cond.left, seen), cond.op, evaluateAmount(cond.right, seen));
    }
    case 'all':
      return cond.of.every((c) => evaluateCondition(c, ctx));
    case 'any':
      return cond.of.some((c) => evaluateCondition(c, ctx));
    case 'not':
      return !evaluateCondition(cond.condition, ctx);
    case 'special-trigger':
      return cond.trigger === 'attack' ? ['offensive', 'before-combat'].includes(who(cond.who).special?.trigger ?? '') : who(cond.who).special?.trigger === cond.trigger;
    case 'special-accelerated': {
      const special = who(cond.who).special;
      return special !== undefined && special.maxCooldown < special.baseCooldown;
    }
    case 'special-triggered':
      if (!ctx.outcome) return false;
      return cond.who === 'foe' ? ctx.outcome.foeSpecialTriggered : ctx.outcome.unitSpecialTriggered;
    case 'attacked':
      if (!ctx.outcome) return false;
      return cond.who === 'foe' ? ctx.outcome.foeAttacked : ctx.outcome.unitAttacked;
    case 'attacks-twice':
      return who(cond.who).attacksTwice ?? false;
    case 'survived':
      if (!ctx.outcome) return false;
      return (cond.who === 'foe' ? ctx.outcome.foeSurvived : ctx.outcome.unitSurvived) ?? false;
    case 'hp-after-combat': {
      const percent = cond.who === 'foe' ? ctx.outcome?.foeHpPercent : ctx.outcome?.unitHpPercent;
      return percent !== undefined && compare(percent, cond.op, cond.percent);
    }
    case 'has-special': {
      const id = who(cond.who).special?.id;
      return id !== undefined && cond.ids.includes(id);
    }
    case 'penalty-neutralized':
      return who(cond.who).neutralizedPenalties?.has(cond.stat) ?? false;
    case 'special-count-below-max': {
      const below = cond.who === 'foe' ? ctx.outcome?.foeSpecialBelowMax : ctx.outcome?.unitSpecialBelowMax;
      return below === cond.below;
    }
    case 'move-type': {
      const move = whoOrOwner(cond.who).moveType;
      return move !== undefined && cond.types.includes(move);
    }
    case 'mythic':
      return ctx.unit.mythic ?? false;
    case 'owner-relation':
      return ctx.owner?.relation?.[cond.is] ?? false;
    case 'can-attack':
      return who(cond.who).canAttack?.() ?? false;
    case 'makes-follow-up':
      return who(cond.who).makesFollowUp?.() ?? false;
    case 'has-effectiveness':
      return who(cond.who).effectiveAgainst?.includes(cond.against) ?? false;
    case 'flag': {
      const view = whoOrOwner(cond.who);
      return view.situation?.flags?.includes(cond.flag) ?? false;
    }
    case 'weapon-triangle': {
      const view = who(cond.who);
      const other = view === ctx.unit ? ctx.foe : ctx.unit;
      const added = (view.triangle?.advantage ? 1 : 0) - (other.triangle?.advantage ? 1 : 0);
      const direction = added !== 0 ? added : triangleDirection(view.weapon.color, other.weapon.color, view.triangle, other.triangle);
      return direction === (cond.is === 'advantage' ? 1 : -1);
    }
    case 'special-ready':
      return who(cond.who).special?.ready ?? false;
    case 'has-assist': {
      const own = [(ctx.owner ?? ctx.unit).assist ?? []].flat() as readonly AssistKind[];
      return own.some((k) => cond.kinds.includes(k));
    }
    case 'has-exclusive-assist':
      return (ctx.owner ?? ctx.unit).exclusiveAssist ?? false;
    case 'engaged':
      return who(cond.who).engaged ?? false;
    case 'allies-silenced':
      return who(cond.who).alliesSilenced ?? false;
    case 'carries-savior':
      return who(cond.who).carriesSavior ?? false;
    case 'combat-distance':
      return compare(ctx.distance ?? 1, cond.op, cond.value);
  }
}

/** La condición, o alguna de sus partes, es de uno de estos tipos. */
export function mentions(cond: SkillCondition | undefined, types: readonly SkillCondition['type'][]): boolean {
  if (!cond) return false;
  if (types.includes(cond.type)) return true;
  if (cond.type === 'all' || cond.type === 'any') return cond.of.some((c) => mentions(c, types));
  return cond.type === 'not' && mentions(cond.condition, types);
}

/** La condición (o alguna de sus partes) solo se puede saber al terminar el combate. */
export const needsOutcome = (cond: SkillCondition | undefined): boolean =>
  mentions(cond, ['special-triggered', 'attacked', 'special-count-below-max', 'survived', 'hp-after-combat']);
