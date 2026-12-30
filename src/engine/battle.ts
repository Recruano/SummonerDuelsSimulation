/**
 * Batalla 1 contra 1 a partir de unidades, builds y skills: es la función que
 * usa la interfaz. Secuencia: docs/mecanicas/combate.md §1.
 *
 * 1. Stats visibles (nivel 40 + bonus fijos de las skills) y stats de antes del
 *    combate (+ bonus − penalizaciones).
 * 2. Special de área del atacante, si está listo, con su daño extra y las
 *    reducciones de área del defensor.
 * 3. Skills de las dos unidades (con los HP de después del área).
 * 4. Combate golpe a golpe.
 * 5. Efectos de después del combate. Los que llegan a otras unidades y los
 *    movimientos se devuelven para que los aplique el mapa.
 */
import { simulateCombat, resolveBeforeCombatSpecial, type CombatResult, type CombatStats } from './combat/simulate';
import { counterRangesAt, DEFAULT_FOLLOW_UP_SPD_DIFFERENCE } from './combat/order';
import { maxCooldown } from './combat/specials';
import {
  panicOutsideCombat,
  resolveAreaModifiers,
  resolveSkills,
  type EffectUse,
  type ResolvedAfterCombatEffect,
  type ResolvedSkills,
  type SourcedMapEffect,
  type SkillSide,
} from './skills/resolve';
import { isAfterCombatMapEffect } from './map/format';
import { visibleStats } from './stats';
import type { AfterCombatPart, AreaParts, BeforeCombatStats, EffectOrigin, StatChange, StatRule } from './trace';
import type {
  AfterCombatGroup,
  AfterCombatMove,
  AllySupportRank,
  AssistSkillData,
  CombatSituation,
  CombatStatKey,
  PassiveSkillData,
  SituationFlag,
  SkillData,
  SkillSlot,
  SpecialSkillData,
  StatKey,
  Stats,
  StatusData,
  UnitBuild,
  UnitData,
  WeaponSkillData,
} from './types';
import { SKILL_SLOTS, STAT_KEYS } from './types';
import { isEffectiveAgainst, weaponTypeInfo } from './weapons';

export interface BattleUnit {
  readonly unit: UnitData;
  readonly build: UnitBuild;
  /** Skills equipadas (ver equipSkills). */
  readonly skills: readonly SkillData[];
  /** HP al empezar; por defecto, al máximo. */
  readonly hp?: number;
  /** Contador del Special al empezar; por defecto, su máximo. */
  readonly specialCount?: number;
  /** Bonus (buffs) visibles: solo el mayor de cada stat, ya elegido. */
  readonly bonuses?: Readonly<Partial<Record<CombatStatKey, number>>>;
  /** Penalizaciones (debuffs) visibles: solo la mayor de cada stat, ya elegida. */
  readonly penalties?: Readonly<Partial<Record<CombatStatKey, number>>>;
  /** Está en una casilla defensiva. */
  readonly defensiveTerrain?: boolean;
  /** Estados activos (Guard, Panic, Null Follow-Up…), sin repetir. */
  readonly statuses?: readonly StatusData[];
  /** Aliados y rivales cercanos, capitán (docs/mecanicas/estados.md). */
  readonly situation?: CombatSituation;
  /**
   * Great Talent acumulado de cada stat: suma a los stats de la ficha hasta el
   * final de la batalla, sin que el stat pase de 99, y no cuenta como bonus.
   */
  readonly greatTalent?: Readonly<Partial<Record<CombatStatKey, number>>>;
}

/** Reglas del modo de juego que cambian el combate. */
export interface BattleRules {
  /**
   * Summoner Duels: una unidad de rango 1 que combate contra una de rango 2
   * tiene Def/Res +7 en ese combate, también contra Specials de área y salvo
   * que combata por Savior (situation.flags: 'savior')
   * (docs/mecanicas/summoner-duels.md).
   */
  readonly summonerDuels?: boolean;
  /** Turno en que ocurre el combate (1, 2…). Por defecto, 1. */
  readonly turn?: number;
  /**
   * Casillas entre el punto de partida y el de llegada de quien inicia el
   * combate (se pone a mano hasta que exista el mapa). Por defecto, 0.
   */
  readonly spacesMoved?: number;
  /**
   * Casillas entre las dos unidades, si no es el alcance del arma de quien
   * inicia: con un Style de alcance o en Cadenza. Decide si el rival contraataca
   * (combate.md §7) y si las zonas de una unidad ("rivales a X casillas o menos")
   * llegan al rival. Para lo demás, las skills miran el alcance del arma.
   */
  readonly distance?: number;
}

/**
 * Tope de un stat fuera del combate: ni el Great Talent ni los bonus lo pasan. Lo que suma el combate
 * va encima y ya no tiene tope (docs/mecanicas/stats.md §7).
 */
export const STAT_LIMIT = 99;

/** Def/Res +7 de Summoner Duels para la unidad de rango 1 contra una de rango 2. */
export const RANGE_1_BONUS = 7;

export interface BattleSideResult {
  /** Stats de la ficha: nivel 40 + bonus fijos de las skills. */
  readonly visibleStats: Stats;
  /** Visibles + bonus − penalizaciones. */
  readonly statsBeforeCombat: CombatStats;
  /** Los que se usan en el combate (con los bonus de combate de las skills). */
  readonly combatStats: CombatStats;
  /**
   * Cambio de cada stat en combate, como lo enseña el juego: puede bajar más
   * de lo que la unidad tiene (el stat del combate se queda en 0).
   */
  readonly combatChanges: CombatStats;
  readonly maxHp: number;
  readonly hpStart: number;
  /** HP al terminar los golpes. */
  readonly hpAfterCombat: number;
  /** HP final, con el daño y la curación de después del combate. */
  readonly hpFinal: number;
  readonly specialMaxCooldown: number | null;
  readonly specialCountStart: number | null;
  /** Contador al terminar, con los cambios de después del combate. */
  readonly specialCountEnd: number | null;
  /** Su Special, de los que actúan después del combate, está cargado al terminar este (Galeforce). */
  readonly specialAfterCombat?: true;
  /** Estados que le dejaron después del combate (ids de data/statuses.json). */
  readonly statusesAfterCombat: readonly string[];
  /** Estados que le quitaron después del combate. */
  readonly statusesRemoved: readonly string[];
  /** Bonus y penalizaciones de stats que le dejaron después del combate (la mayor de cada stat). */
  readonly bonusesAfterCombat: StatValues;
  readonly penaltiesAfterCombat: StatValues;
  /** Efectos de "una vez por mapa" que gastó. */
  readonly effectsUsed: readonly EffectUse[];
  readonly skills: ResolvedSkills;
  // De dónde sale cada cosa (trace.ts).
  /** De la ficha a los stats de antes del combate. */
  readonly beforeCombat: BeforeCombatStats;
  /** Cada cambio de stats en combate, con quien lo da: suman combatChanges. */
  readonly statChanges: readonly StatChange[];
  /** Lo que recibió después del combate, con quien se lo da. */
  readonly afterCombat: readonly AfterCombatPart[];
}

type StatValues = Readonly<Partial<Record<CombatStatKey, number>>>;

/** Efecto de después del combate sobre unidades que no combatieron. */
export type GroupEffect = OnGroup<Exclude<ResolvedAfterCombatEffect, SourcedMapEffect>>;
type OnGroup<E> = E extends { readonly target: unknown } ? Omit<E, 'target'> & { readonly target: AfterCombatGroup } : never;

export interface BattleResult {
  readonly attacker: BattleSideResult;
  readonly defender: BattleSideResult;
  /** Daño del Special de área antes del combate (null si no se activó). */
  readonly aoeDamage: number | null;
  /** De dónde sale ese daño. Con `outOfArea`, quien combate no estaba en la zona y no lo recibió. */
  readonly area: (AreaParts & { readonly outOfArea?: true }) | null;
  /** Efectos de después del combate sobre otras unidades, con el lado que los causa. */
  readonly groupEffects: readonly { readonly from: 'attacker' | 'defender'; readonly effect: GroupEffect }[];
  /** Lo que solo existe en el mapa (otra acción, Great Talent, Cadenza…), con quien lo causa. */
  readonly mapEffects: readonly { readonly from: 'attacker' | 'defender'; readonly effect: SourcedMapEffect }[];
  /** Movimientos de después del combate, de quien los causa. */
  readonly moves: readonly { readonly from: 'attacker' | 'defender'; readonly move: AfterCombatMove }[];
  readonly combat: CombatResult;
}

/**
 * Skill A/B/C equipada como Sacred Seal: una copia con la ranura 'seal', para
 * que se evalúe en el orden de los sellos (después de la C).
 */
export function asSacredSeal(skill: SkillData): PassiveSkillData {
  if ((skill.slot !== 'a' && skill.slot !== 'b' && skill.slot !== 'c') || !skill.sacredSeal) {
    throw new Error(`La skill ${skill.id} no existe como Sacred Seal`);
  }
  return { ...skill, slot: 'seal' };
}

/**
 * Busca las skills de una build. Lanza un error si un id no existe o si una
 * skill está en una ranura que no es la suya. En la ranura de sello van los
 * sellos propios y las skills A/B/C marcadas con `sacredSeal`. Una skill puede
 * estar a la vez en su ranura y como sello: sus efectos se suman (wiki,
 * "Sacred Seals").
 */
export function equipSkills(build: UnitBuild, lookup: (id: string) => SkillData | undefined): SkillData[] {
  const equipped: SkillData[] = [];
  for (const slot of SKILL_SLOTS) {
    const id = build.skills[slot];
    if (id === undefined) continue;
    const skill = lookup(id);
    if (!skill) throw new Error(`Skill desconocida en la ranura ${slot}: ${id}`);
    if (slot === 'seal' && skill.slot !== 'seal') {
      equipped.push(asSacredSeal(skill));
      continue;
    }
    if (skill.slot !== slot) throw new Error(`La skill ${id} es de la ranura ${skill.slot}, no de ${slot}`);
    equipped.push(skill);
  }
  return equipped;
}

/**
 * Problemas para que la unidad lleve esas skills: tipo de arma o de
 * movimiento no permitidos, o dos skills en la misma ranura.
 * Las skills exclusivas no cuentan como problema: se le pueden poner a cualquiera, y la
 * página avisa (src/ui/calculator/exclusive.ts).
 */
export function skillUsageProblems(unit: UnitData, skills: readonly SkillData[]): string[] {
  const problems: string[] = [];
  const seen = new Set<SkillSlot>();
  for (const s of skills) {
    if (seen.has(s.slot)) problems.push(`hay dos skills en la ranura ${s.slot}`);
    seen.add(s.slot);
    if (s.canUseWeapon && !s.canUseWeapon.includes(unit.weaponType)) {
      problems.push(`${s.name} no se puede usar con ${unit.weaponType}`);
    }
    if (s.canUseMove && !s.canUseMove.includes(unit.moveType)) {
      problems.push(`${s.name} no se puede usar con movimiento ${unit.moveType}`);
    }
    if ('emblemUnit' in s && s.emblemUnit === unit.id) problems.push(`${unit.name} no puede llevar su propio anillo`);
  }
  return problems;
}

interface PreparedSide {
  readonly input: BattleUnit;
  readonly weapon: WeaponSkillData | undefined;
  readonly special: SpecialSkillData | undefined;
  readonly assist: AssistSkillData | undefined;
  readonly visible: Stats;
  /** La ficha sin los stats de los legendarios de la temporada: "al empezar la batalla". */
  readonly atBattleStart: Stats;
  readonly before: CombatStats;
  readonly beforeParts: BeforeCombatStats;
  /** Panic activo fuera del combate (ya aplicado en before). */
  readonly panic: boolean;
  readonly maxCooldown: number | null;
  readonly specialCount: number | null;
}

/**
 * El "Atk +2 si está transformada" de las armas de bestia: el juego lo suma a
 * la ficha del mapa, no a los cambios de stats del combate (comprobado en el juego).
 * Devuelve ese bonus y las skills sin él, para no contarlo dos veces.
 */
function takeTransformedAtk(input: BattleUnit): { readonly atk: number; readonly skills: readonly SkillData[] } {
  if (!input.situation?.flags?.includes('transformed')) return { atk: 0, skills: input.skills };
  let atk = 0;
  const skills = input.skills.map((s) => {
    if (s.slot !== 'weapon' || !s.effects) return s;
    const effects = s.effects.map((b) => {
      if (b.when !== 'during-combat' || b.if?.type !== 'flag' || b.if.flag !== 'transformed' || b.if.who) return b;
      const then = b.then.filter((e) => {
        if (e.type !== 'stat-boost' || Object.keys(e.stats).length !== 1 || e.stats.atk !== 2) return true;
        atk += 2;
        return false;
      });
      return { ...b, then };
    });
    return { ...s, effects };
  });
  return { atk, skills };
}

function prepare(unitInput: BattleUnit, label: string): PreparedSide {
  const problems = skillUsageProblems(unitInput.unit, unitInput.skills);
  if (problems.length > 0) throw new Error(`Skills no válidas (${label}): ${problems.join('; ')}`);
  const transformed = takeTransformedAtk(unitInput);
  const input: BattleUnit = { ...unitInput, skills: transformed.skills };

  const visible = visibleStats(input.unit, input.build, input.skills);
  // Con Panic, los bonus cuentan como penalizaciones (estados.md §5). Las
  // penalizaciones no bajan un stat de 0.
  const panic = panicOutsideCombat(input.statuses);
  // "Al empezar la batalla" no cuenta lo que se recibe al desplegarse (Legendary Effects…): visto en el juego
  // con los HP de S/R Far Resound. TODO(verificar): si tampoco cuentan los stats de Pair Up (aquí, sí cuentan).
  const blessing = input.build.blessingBonus ?? {};
  const atBattleStart = Object.fromEntries(STAT_KEYS.map((k) => [k, visible[k] - (blessing[k] ?? 0)])) as Record<StatKey, number>;
  const own = (k: CombatStatKey) => visible[k] + (k === 'atk' ? transformed.atk : 0);
  const talent = (k: CombatStatKey) =>
    Math.max(own(k), Math.min(STAT_LIMIT, own(k) + (input.greatTalent?.[k] ?? 0)));
  // Visto en el juego: 91 de la ficha + 5 de Great Talent + 7 de bonus se quedan en 99, y el
  // combate suma desde ahí. Anular el bonus en combate lo quita entero, también lo que no llegó a subir.
  // TODO(verificar): si una penalización se resta antes de aplicar el tope (aquí, sí).
  const stat = (k: CombatStatKey) =>
    Math.min(STAT_LIMIT, Math.max(0, talent(k) + (panic ? -1 : 1) * (input.bonuses?.[k] ?? 0) - (input.penalties?.[k] ?? 0)));
  // Lo mismo por partes, para enseñarlo.
  const partsOf = (value: (k: CombatStatKey) => number): StatValues =>
    Object.fromEntries((['atk', 'spd', 'def', 'res'] as const).flatMap((k) => (value(k) === 0 ? [] : [[k, value(k)]])));
  const bonus = (k: CombatStatKey) => (panic ? -1 : 1) * (input.bonuses?.[k] ?? 0);
  const beforeParts: BeforeCombatStats = {
    transformed: partsOf((k) => (k === 'atk' ? transformed.atk : 0)),
    greatTalent: partsOf((k) => talent(k) - own(k)),
    bonuses: partsOf(bonus),
    penalties: partsOf((k) => -(input.penalties?.[k] ?? 0)),
    limited: partsOf((k) => stat(k) - (talent(k) + bonus(k) - (input.penalties?.[k] ?? 0))),
  };
  const weapon = input.skills.find((s): s is WeaponSkillData => s.slot === 'weapon');
  const special = input.skills.find((s): s is SpecialSkillData => s.slot === 'special');
  const cdChange = input.skills.reduce((sum, s) => sum + (s.specialCooldownChange ?? 0), 0);
  const maxCd = special ? maxCooldown(special.cooldown, cdChange) : null;
  return {
    input,
    weapon,
    special,
    assist: input.skills.find((s): s is AssistSkillData => s.slot === 'assist'),
    visible,
    atBattleStart,
    before: { atk: stat('atk'), spd: stat('spd'), def: stat('def'), res: stat('res') },
    beforeParts,
    panic,
    maxCooldown: maxCd,
    specialCount: maxCd === null ? null : (input.specialCount ?? maxCd),
  };
}

/**
 * Stats de una unidad antes del combate: los de la ficha con Great Talent,
 * bonus y penalizaciones. Son los que ve el mapa de quien no combate.
 */
export const statsBeforeCombat = (input: BattleUnit): CombatStats => prepare(input, input.unit.name).before;

/** El mayor de cada stat: los bonus y las penalizaciones no se acumulan. */
export function highestStats(a: StatValues, b: StatValues): StatValues {
  const total: Partial<Record<CombatStatKey, number>> = { ...a };
  for (const [k, v] of Object.entries(b) as [CombatStatKey, number][]) if (v > (total[k] ?? 0)) total[k] = v;
  return total;
}

/** Daño (negativo) y curación (positivo) de después del combate sobre una unidad. */
export function applyAfterCombat(hp: number, maxHp: number, change: number): number {
  if (hp === 0 || change === 0) return hp;
  // Daño fuera de combate: nunca deja en 0 HP. La curación no pasa del máximo.
  return Math.min(maxHp, Math.max(1, hp + change));
}

/** Stats con el bonus de rango 1 de Summoner Duels, si le toca a esta unidad. */
function withRange1Bonus(p: PreparedSide, range: number | null, foeRange: number | null, rules: BattleRules): CombatStats {
  const stats = p.before;
  // La ayuda del juego: no se aplica si la unidad combate por Savior.
  const savior = p.input.situation?.flags?.includes('savior') ?? false;
  if (!rules.summonerDuels || range !== 1 || foeRange !== 2 || savior) return stats;
  return { ...stats, def: stats.def + RANGE_1_BONUS, res: stats.res + RANGE_1_BONUS };
}

/** Stats que sube cada rango de Ally Support (combate.md §10). */
const ALLY_SUPPORT_STATS: Readonly<Record<AllySupportRank, readonly CombatStatKey[]>> = {
  C: ['res'],
  B: ['def', 'res'],
  A: ['spd', 'def', 'res'],
  S: ['atk', 'spd', 'def', 'res'],
  'S+': ['atk', 'spd', 'def', 'res'],
};

/**
 * Stats con el bonus de Ally Support: +2 con la pareja al lado y +1 a dos
 * casillas; con S+, +2 siempre que la pareja esté desplegada. Un héroe Entwined (o su
 * ramo) añade +2 en dos stats cuando ese bonus llega: sin S+, a 2 casillas o menos (confirmado jugando).
 * Con "Lv.40, No Support" no da stats; la pareja sigue contando para las skills que la
 * piden (confirmado jugando).
 */
function withAllySupport(stats: CombatStats, p: PreparedSide): CombatStats {
  const partner = p.input.situation?.allies?.find((u) => u.allySupport);
  if (!partner?.allySupport || p.input.build.noSupport) return stats;
  const rank = partner.allySupport;
  if (rank !== 'S+' && partner.distance > 2) return stats;
  const x = rank === 'S+' || partner.distance <= 1 ? 2 : 1;
  const boosted: Record<CombatStatKey, number> = { ...stats };
  for (const k of ALLY_SUPPORT_STATS[rank]) boosted[k] += x;
  for (const k of partner.bouquet ?? []) boosted[k] += 2;
  return boosted;
}

/** Los golpes de una unidad son efectivos contra la otra (combate.md §4). */
function effectiveAgainstFoe(p: PreparedSide, r: ResolvedSkills, foe: PreparedSide, foeSkills: ResolvedSkills): boolean {
  if (foeSkills.vulnerable) return true;
  const targets = [...(p.weapon?.effectiveAgainst ?? []), ...r.effectiveAgainst].filter((t) => !foeSkills.effectivenessNeutralized.includes(t));
  return targets.some((t) => foeSkills.vulnerableAs.includes(t)) || isEffectiveAgainst(targets, foe.input.unit.moveType, foe.input.unit.weaponType);
}

/**
 * Los pasos 1 y 2: las dos unidades preparadas y el Special de área del
 * atacante sobre este rival.
 */
/** Lo que una regla cambió en los stats, para enseñarlo. */
function ruleChanges(before: CombatStats, after: CombatStats, rule: StatRule, side: EffectOrigin['side'], owner?: string): StatChange[] {
  const from: EffectOrigin = { id: rule, kind: 'rule', side, ...(owner === undefined ? {} : { owner }) };
  return (['atk', 'spd', 'def', 'res'] as const).flatMap((stat) => (after[stat] === before[stat] ? [] : [{ from, stat, amount: after[stat] - before[stat] }]));
}

/** Marcas de la situación que salen de una pareja de apoyo. */
const SUPPORT_FLAGS: ReadonlySet<SituationFlag> = new Set(['partner-in-team', 's-plus-pair', 'ally-pair', 'ally-pair-nearby']);

/** Con Queensblade o Breezy Spear tampoco cuentan en el combate las skills que piden una pareja de apoyo; después de él, sí (wiki, "Ally Support neutralization"). */
const withoutPartner = (side: SkillSide): SkillSide =>
  side.situation
    ? {
        ...side,
        afterSituation: side.situation,
        situation: {
          ...side.situation,
          ...(side.situation.allies ? { allies: side.situation.allies.map(({ partner: _partner, allySupport: _rank, bouquet: _bouquet, ...ally }) => ally) } : {}),
          ...(side.situation.flags ? { flags: side.situation.flags.filter((f) => !SUPPORT_FLAGS.has(f)) } : {}),
        },
      }
    : side;

function beforeCombat(attackerInput: BattleUnit, defenderInput: BattleUnit, rules: BattleRules) {
  const a = prepare(attackerInput, 'atacante');
  const d = prepare(defenderInput, 'defensor');
  if (!a.weapon) throw new Error('El atacante necesita un arma para iniciar un combate');
  const aRange = a.weapon.range;
  const dRange = d.weapon?.range ?? null;
  // Bonus de combate del modo: lo ven las skills (se suma a los stats con
  // los que empiezan a calcular) y el Special de área.
  // TODO(verificar): si cuenta como bonus de combate para skills que lo anulan.
  const aRange1 = withRange1Bonus(a, aRange, dRange, rules);
  // Queensblade y Breezy Spear desactivan el apoyo de las dos.
  const noSupport = [a, d].some((p) => p.input.skills.some((s) => s.effects.some((b) => b.when === 'during-combat' && b.then.some((e) => e.type === 'disable-support'))));
  const supported = (stats: CombatStats, p: PreparedSide) => (noSupport ? stats : withAllySupport(stats, p));
  const aStart = supported(aRange1, a);
  // El Special de área va antes del combate: contra él vale el +7 del modo (summoner-duels.md §1), pero no
  // Ally Support, que es un bonus de durante el combate (combate.md §10).
  const dArea = withRange1Bonus(d, dRange, aRange, rules);
  const dStart = supported(dArea, d);
  const partner = (p: PreparedSide) => p.input.situation?.allies?.find((u) => u.allySupport)?.id;
  const rulesOf = {
    attacker: [...ruleChanges(a.before, aRange1, 'range-1', 'attacker'), ...ruleChanges(aRange1, aStart, 'ally-support', 'attacker', partner(a))],
    defender: [...ruleChanges(d.before, dArea, 'range-1', 'defender'), ...ruleChanges(dArea, dStart, 'ally-support', 'defender', partner(d))],
  };

  const aWeaponType = a.input.unit.weaponType;
  const dWeaponType = d.input.unit.weaponType;
  const specialState = (p: PreparedSide, count: number | null, effect = p.special?.special) =>
    effect && p.maxCooldown !== null && count !== null ? { special: { effect, maxCooldown: p.maxCooldown, count } } : {};

  /** `ready`: su Special está listo al empezar el combate o ya se activó antes (área). */
  const extra = (p: PreparedSide, ready: boolean, count: number | null) => ({
    startStats: p.before,
    moveType: p.input.unit.moveType,
    mythic: p.input.unit.mythic !== undefined,
    dragonflowers: p.input.build.dragonflowers,
    ...(p.input.greatTalent ? { greatTalent: p.input.greatTalent } : {}),
    battleStats: p.atBattleStart,
    battleMaxHp: p.atBattleStart.hp,
    panicApplied: p.panic,
    ...(p.assist ? { assist: p.assist.assistKind } : {}),
    ...(p.special && p.maxCooldown !== null
      ? { special: { trigger: p.special.special.trigger, maxCooldown: p.maxCooldown, baseCooldown: p.special.cooldown, ready, count: count ?? 0, id: p.special.id } }
      : {}),
    ...(p.input.statuses ? { statuses: p.input.statuses } : {}),
    ...(p.input.situation ? { situation: p.input.situation } : {}),
    ...(p.input.bonuses ? { bonuses: p.input.bonuses } : {}),
    ...(p.input.penalties ? { penalties: p.input.penalties } : {}),
  });
  const aHpStart = a.input.hp ?? a.visible.hp;
  const dHpStart = d.input.hp ?? d.visible.hp;
  const aSide = (stats: CombatStats, ready: boolean, count: number | null): SkillSide => ({
    skills: a.input.skills,
    weapon: weaponTypeInfo(aWeaponType),
    range: aRange,
    hp: aHpStart,
    maxHp: a.visible.hp,
    stats,
    ...extra(a, ready, count),
  });
  const dSide = (hp: number, stats: CombatStats = dStart): SkillSide => ({
    skills: d.input.skills,
    weapon: weaponTypeInfo(dWeaponType),
    range: dRange,
    hp,
    maxHp: d.visible.hp,
    stats,
    ...extra(d, d.specialCount === 0, d.specialCount),
  });

  // 2. Special de área, con sus modificadores (evaluados con los HP de antes
  // del área y los stats de fuera del combate). Algunas skills bajan antes el
  // contador (Sacred Ambition): puede que así llegue a estar listo.
  const cadenza = a.input.situation?.flags?.includes('cadenza') ?? false;
  const usesStyle = (which: 'still' | 'anyArmor') =>
    (a.input.situation?.flags?.includes('style') ?? false) &&
    a.input.skills.some((s) => s.effects.some((b) => b.when === 'always' && b.then.some((p) => p.type === 'style' && p[which])));
  const counterRanges =
    rules.distance === undefined
      ? {}
      : {
          counterRanges: counterRangesAt({
            attackerRange: aRange,
            distance: rules.distance,
            cadenza,
            defenderArmored: d.input.unit.moveType === 'armored',
            anyArmor: usesStyle('anyArmor'),
          }),
          spacesApart: rules.distance,
        };
  const options = { turn: rules.turn ?? 1, spacesMoved: rules.spacesMoved ?? 0, ...counterRanges };
  const areaMods =
    a.special?.special.trigger === 'before-combat'
      ? resolveAreaModifiers(aSide(a.before, a.specialCount === 0, a.specialCount), dSide(dHpStart, dArea), options)
      : undefined;
  const countBeforeArea =
    a.specialCount === null || a.maxCooldown === null
      ? null
      : Math.min(a.maxCooldown, Math.max(0, a.specialCount + (areaMods?.countChange ?? 0)));
  // En un combate de Cadenza no se activan los Specials de área, ni con los Styles que atacan de lejos sin
  // moverse (Emblem Lyn, Blessed Bow…): lo dice su texto. El de los que solo cambian el alcance no lo dice.
  // TODO(verificar): que con esos (Bolt Axe, Alcance 2…) sí se active.
  const area =
    cadenza || usesStyle('still')
      ? null
      : resolveBeforeCombatSpecial(
          { weaponType: aWeaponType, stats: a.before, ...specialState(a, countBeforeArea) },
          { hp: dHpStart, stats: dArea },
          areaMods,
        );
  return { a, d, weapon: a.weapon, aStart, aSide, dSide, aHpStart, dHpStart, specialState, options, counterRanges, countBeforeArea, area, rulesOf, noSupport };
}

/**
 * Daño del Special de área del atacante a un rival de la zona, o null si no se
 * activa. Con cada rival se calcula por separado, con sus skills y su situación.
 */
export function areaSpecialDamage(attacker: BattleUnit, target: BattleUnit, rules: BattleRules = {}): number | null {
  return beforeCombat(attacker, target, rules).area?.damage ?? null;
}

export function runBattle(attackerInput: BattleUnit, defenderInput: BattleUnit, rules: BattleRules = {}): BattleResult {
  const { a, d, weapon, aStart, aSide, dSide, aHpStart, dHpStart, specialState, options, counterRanges, countBeforeArea, area: areaHit, rulesOf, noSupport } =
    beforeCombat(attackerInput, defenderInput, rules);
  // Savior entra después del Special de área: si quien combate en lugar del
  // aliado estaba fuera de la zona, llega sin ese daño (combate.md §8).
  const outOfArea = d.input.situation?.flags?.includes('out-of-area') ?? false;
  const area = areaHit && outOfArea ? { ...areaHit, damage: 0, defenderHp: dHpStart } : areaHit;
  const dHp = area?.defenderHp ?? dHpStart;
  const aCount = area?.attackerCount ?? countBeforeArea;

  // 3. Skills (y estados). A quien defiende le acaba de alcanzar el Special de área, si se activó.
  const defending = dSide(dHp);
  const struck: SkillSide =
    area && !outOfArea
      ? { ...defending, situation: { ...defending.situation, flags: [...(defending.situation?.flags ?? []), 'area-hit'] } }
      : defending;
  const own = aSide(aStart, area !== null || aCount === 0, aCount);
  const resolved = noSupport ? resolveSkills(withoutPartner(own), withoutPartner(struck), options) : resolveSkills(own, struck, options);
  const ra = resolved.attacker;
  const rd = resolved.defender;

  // 4. Combate. Hardy Bearing (de cualquiera de los dos) anula los cambios de
  // orden de ataque de los dos (Vantage, Desperation…).
  const priorityDisabled = ra.disablePriority || rd.disablePriority;
  const common = (p: PreparedSide, r: ResolvedSkills, foe: PreparedSide, foeSkills: ResolvedSkills) => ({
    weaponType: p.input.unit.weaponType,
    maxHp: p.visible.hp,
    stats: r.stats,
    statsBeforeCombat: p.before,
    specialChargeOnAttack: r.specialChargeOnAttack,
    specialChargeWhenAttacked: r.specialChargeWhenAttacked,
    effective: effectiveAgainstFoe(p, r, foe, foeSkills),
    triangleSkills: {
      affinity: r.triangleAffinity,
      cancelAffinity: r.cancelAffinity,
      keepsAffinity: r.keepsAffinity,
      advantage: r.triangleAdvantage,
      affinityNeutralized: r.affinityNeutralized,
      ...(r.triangleColor ? { color: r.triangleColor } : {}),
      stages: r.triangleStages,
    },
    defensiveTerrain: (p.input.defensiveTerrain ?? false) && !r.terrainDisabled && !foeSkills.terrainDisabled,
    ignoreStaffPenalty: r.staffFullDamage,
    damage: r.damage,
    followUpModifiers: {
      guaranteed: r.guaranteedFollowUps,
      prevented: r.preventedFollowUps,
      spdDifference: DEFAULT_FOLLOW_UP_SPD_DIFFERENCE + r.followUpSpdDifference,
    },
    attacksTwice: r.attacksTwice,
    potent: r.potent,
    potentRaise: r.potentRaise,
    ...(r.potentRaiseIfReady > 0 ? { potentRaiseIfReady: r.potentRaiseIfReady } : {}),
    specialPrevented: r.specialPrevented,
    preventsFoeSpecialOn: r.preventsFoeSpecialOn,
    specialCountChanges: r.specialCountChanges,
    healOnHit: r.healOnHit,
    healingPrevented: r.healingPrevented.combat,
    healingReduction: r.healingReduction,
    combatBeginsDamage: r.combatBeginsDamage,
    combatBeginsDamageIfAttacks: r.combatBeginsDamageIfAttacks,
    combatBeginsDamageAlone: r.combatBeginsDamageAlone,
    combatBeginsHeal: r.combatBeginsHeal,
    combatBeginsHealCapped: r.combatBeginsHealCapped,
    survive: r.survive,
    surviveIfReady: r.surviveIfReady,
    surviveNullifiesDamage: r.surviveNullifiesDamage,
    miracleNullifiesDamage: r.miracleNullifiesDamage,
    defensiveSpecialTwice: r.defensiveSpecialTwice,
    sources: r.sources,
  });
  const combat = simulateCombat({
    areaResolved: true,
    attacker: {
      ...common(a, ra, d, rd),
      ...specialState(a, aCount, ra.special ?? undefined),
      specialTriggered: area !== null,
      range: weapon.range,
      hp: aHpStart,
      desperation: ra.desperation && !priorityDisabled,
    },
    defender: {
      ...common(d, rd, a, ra),
      ...specialState(d, d.specialCount, rd.special ?? undefined),
      range: d.weapon?.range ?? null,
      hp: dHp,
      vantage: rd.vantage && !priorityDisabled,
      followUpImmediately: rd.desperation && !priorityDisabled,
      ...counterRanges,
      counterAnyRange: rd.counterAnyRange,
      counterPrevented: rd.counterPrevented,
    },
  });

  // 5. Después del combate (combate.md §9): solo actúan las skills de quien
  // sobrevive. Orden: daño y curación → estados → bonus, penalizaciones y
  // contador de Special → movimientos.
  const nothing = () => ({
    damage: 0,
    heal: 0,
    sureHeal: 0,
    statuses: [] as string[],
    removed: [] as string[],
    bonuses: {} as StatValues,
    penalties: {} as StatValues,
    count: 0,
    uses: [] as EffectUse[],
    parts: [] as AfterCombatPart[],
  });
  let after = { attacker: nothing(), defender: nothing() };
  const groupEffects: { from: 'attacker' | 'defender'; effect: GroupEffect }[] = [];
  const mapEffects: { from: 'attacker' | 'defender'; effect: SourcedMapEffect }[] = [];
  const moves: { from: 'attacker' | 'defender'; move: AfterCombatMove }[] = [];
  let aHpPercent = (combat.attacker.hpAfter * 100) / a.visible.hp;
  let dHpPercent = (combat.defender.hpAfter * 100) / d.visible.hp;
  // En Garde anula el daño; Deep Wounds (o "no puede recuperar HP") la curación.
  const finalHp = (p: PreparedSide, r: ResolvedSkills, hpAfter: number, changes: ReturnType<typeof nothing>): number => {
    const damage = r.nullifyOutOfCombatDamage ? 0 : changes.damage;
    const heal = (r.healingPrevented.after ? 0 : changes.heal) + changes.sureHeal;
    return applyAfterCombat(hpAfter, p.visible.hp, heal - damage);
  };
  const outcomeOf = (holderIsAttacker: boolean) => {
    const attacked = (side: 'attacker' | 'defender') => combat.strikes.some((s) => s.side === side);
    const belowMax = (p: PreparedSide, count: number | null) =>
      p.maxCooldown === null || count === null ? null : p.maxCooldown - count;
    const aBelow = belowMax(a, combat.attacker.specialCount);
    const dBelow = belowMax(d, combat.defender.specialCount);
    return {
      unitSpecialBelowMax: holderIsAttacker ? aBelow : dBelow,
      foeSpecialBelowMax: holderIsAttacker ? dBelow : aBelow,
      unitAttacked: attacked(holderIsAttacker ? 'attacker' : 'defender'),
      foeAttacked: attacked(holderIsAttacker ? 'defender' : 'attacker'),
      unitSpecialTriggered: holderIsAttacker ? combat.attacker.specialTriggered : combat.defender.specialTriggered,
      foeSpecialTriggered: holderIsAttacker ? combat.defender.specialTriggered : combat.attacker.specialTriggered,
      unitSurvived: holderIsAttacker ? combat.attacker.survived : combat.defender.survived,
      foeSurvived: holderIsAttacker ? combat.defender.survived : combat.attacker.survived,
      unitHpPercent: holderIsAttacker ? aHpPercent : dHpPercent,
      foeHpPercent: holderIsAttacker ? dHpPercent : aHpPercent,
    };
  };
  const collect = (r: ResolvedSkills, holderIsAttacker: boolean) => {
    const outcome = outcomeOf(holderIsAttacker);
    const from = holderIsAttacker ? 'attacker' : 'defender';
    const alive = combat[from].hpAfter > 0;
    const pending = r.afterCombatPending.filter((b) => b.check(outcome));
    after[from].uses.push(...r.uses, ...pending.flatMap((b) => (b.use && (alive || b.afterDefeat) ? [b.use] : [])), ...(outcome.unitSurvived ? r.surviveUses : []), ...(outcome.unitSpecialTriggered ? r.triggerUses : []), ...(outcome.foeAttacked ? r.attackedUses : []));
    settle([...r.afterCombat.map((e, i) => ({ e, by: r.sources.afterCombat[i] })), ...pending.flatMap((b) => b.effects.map((e) => ({ e, by: b.from, falls: b.afterDefeat })))], holderIsAttacker);
  };
  const settle = (effects: readonly { readonly e: ResolvedAfterCombatEffect; readonly by: EffectOrigin | undefined; readonly falls?: boolean }[], holderIsAttacker: boolean) => {
    const from = holderIsAttacker ? 'attacker' : 'defender';
    for (const { e, by, falls = false } of effects) {
      // "Si la unidad atacó" no pide que siga en pie.
      const alive = combat[from].hpAfter > 0 || falls;
      if (isAfterCombatMapEffect(e)) {
        // Quien cayó: Share Spoils da la otra acción al rival, Blazing Lion aún pone su Divine Vein y Ascendant King reparte su Great Talent.
        const always = e.type === 'divine-vein' ? e.evenIfDefeated : 'target' in e && typeof e.target === 'object' && e.target.evenIfDefeated;
        if (alive || always || (e.type === 'another-action' && e.target === 'foe')) mapEffects.push({ from, effect: e });
        // Lo que va con la "otra acción" le llega al recibirla (match.ts); aquí solo se enseña.
        if (alive) for (const { type, status } of e.rider?.effects ?? []) after[from].parts.push({ ...(by ? { from: by } : {}), type, status });
        continue;
      }
      // Quien cayó solo deja lo que llega a los demás "aunque la unidad caiga".
      const always = e.type !== 'move' && typeof e.target === 'object' && e.target.evenIfDefeated;
      if (!alive && !always) continue;
      if (e.type === 'move') {
        moves.push({ from, move: e.move });
        continue;
      }
      if (typeof e.target === 'object') {
        groupEffects.push({ from, effect: e as GroupEffect });
        continue;
      }
      const onAttacker = (e.target === 'unit') === holderIsAttacker;
      const t = onAttacker ? after.attacker : after.defender;
      t.parts.push({
        ...(by ? { from: by } : {}),
        type: e.type,
        ...('amount' in e ? { amount: e.amount } : 'change' in e ? { amount: e.change } : {}),
        ...('status' in e ? { status: e.status } : {}),
        ...('stats' in e ? { stats: e.stats } : {}),
      });
      switch (e.type) {
        case 'damage':
          t.damage += e.amount;
          break;
        case 'heal':
          if (e.ignoresDeepWounds) t.sureHeal += e.amount;
          else t.heal += e.amount;
          break;
        case 'inflict-status':
          if (!t.statuses.includes(e.status)) t.statuses.push(e.status);
          break;
        case 'remove-status':
          t.removed.push(e.status);
          break;
        case 'stat-bonus':
          t.bonuses = highestStats(t.bonuses, e.stats);
          break;
        case 'stat-penalty':
          t.penalties = highestStats(t.penalties, e.stats);
          break;
        case 'special-count':
          t.count += e.change;
          break;
      }
    }
  };
  collect(ra, true);
  collect(rd, false);
  // El daño y la curación miran los HP al terminar los golpes; lo demás ve ya ese daño y esa curación
  // (wiki, "Skill interaction": Bunny Fang).
  if ([ra, rd].some((r) => r.afterCombatPending.length > 0)) {
    aHpPercent = (finalHp(a, ra, combat.attacker.hpAfter, after.attacker) * 100) / a.visible.hp;
    dHpPercent = (finalHp(d, rd, combat.defender.hpAfter, after.defender) * 100) / d.visible.hp;
    const isHp = (p: AfterCombatPart) => p.type === 'damage' || p.type === 'heal';
    const hpOnly = ({ damage, heal, sureHeal, parts }: ReturnType<typeof nothing>) => ({ damage, heal, sureHeal, parts: parts.filter(isHp) });
    const first = { attacker: hpOnly(after.attacker), defender: hpOnly(after.defender) };
    after = { attacker: nothing(), defender: nothing() };
    for (const list of [groupEffects, mapEffects, moves]) list.length = 0;
    collect(ra, true);
    collect(rd, false);
    for (const k of ['attacker', 'defender'] as const) {
      const others = after[k].parts.filter((p) => !isHp(p));
      Object.assign(after[k], first[k], { parts: [...first[k].parts, ...others] });
    }
  }

  // Galeforce y los que son como él: después de los demás cambios del contador, si está a 0 (wiki, "Galeforce notes").
  const late = a.special?.special.trigger === 'after-combat' && combat.attacker.hpAfter > 0 ? a.special.id : null;
  const charged = late !== null && combat.attacker.specialCount !== null && combat.attacker.specialCount + after.attacker.count <= 0;
  if (charged) {
    const before = outcomeOf(true);
    const own = ra.afterCombatPending.filter((b) => !b.isStatus && b.source === late && !b.check(before) && b.check({ ...before, unitSpecialTriggered: true }));
    after.attacker.uses.push(...own.flatMap((b) => b.use ?? []));
    settle(own.flatMap((b) => b.effects.map((e) => ({ e, by: b.from }))), true);
  }

  const side = (
    p: PreparedSide,
    r: ResolvedSkills,
    hpStart: number,
    hpAfter: number,
    changes: (typeof after)['attacker'],
    countStart: number | null,
    countEnd: number | null,
  ): BattleSideResult => {
    const max = p.maxCooldown;
    let count = countEnd === null || max === null || hpAfter === 0 ? countEnd : Math.min(max, Math.max(0, countEnd + changes.count));
    if (p === a && charged) count = max;
    return {
      visibleStats: p.visible,
      statsBeforeCombat: p.before,
      combatStats: r.stats,
      combatChanges: {
        atk: r.unclampedStats.atk - p.before.atk,
        spd: r.unclampedStats.spd - p.before.spd,
        def: r.unclampedStats.def - p.before.def,
        res: r.unclampedStats.res - p.before.res,
      },
      maxHp: p.visible.hp,
      hpStart,
      hpAfterCombat: hpAfter,
      hpFinal: finalHp(p, r, hpAfter, changes),
      specialMaxCooldown: max,
      specialCountStart: countStart,
      specialCountEnd: count,
      ...(p === a && charged ? { specialAfterCombat: true as const } : {}),
      statusesAfterCombat: hpAfter === 0 ? [] : changes.statuses,
      statusesRemoved: changes.removed,
      bonusesAfterCombat: hpAfter === 0 ? {} : changes.bonuses,
      penaltiesAfterCombat: hpAfter === 0 ? {} : changes.penalties,
      effectsUsed: changes.uses,
      skills: r,
      beforeCombat: p.beforeParts,
      statChanges: [...rulesOf[p === a ? 'attacker' : 'defender'], ...r.statChanges],
      afterCombat: hpAfter === 0 ? [] : changes.parts,
    };
  };

  return {
    attacker: side(a, ra, aHpStart, combat.attacker.hpAfter, after.attacker, a.specialCount, combat.attacker.specialCount),
    defender: side(d, rd, dHpStart, combat.defender.hpAfter, after.defender, d.specialCount, combat.defender.specialCount),
    aoeDamage: area?.damage ?? null,
    area: area ? { ...area.parts, ...(outOfArea ? { outOfArea: true as const } : {}) } : null,
    groupEffects,
    mapEffects,
    moves,
    combat,
  };
}
