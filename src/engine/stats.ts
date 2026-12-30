/**
 * Stats de una unidad a nivel 40. Reglas y fuentes: docs/mecanicas/stats.md.
 * Todas las cuentas son con enteros (sin coma flotante).
 */
import {
  COMBAT_STAT_KEYS,
  SEASON_ELEMENTS,
  STAT_KEYS,
  SUMMONER_SUPPORT_RANKS,
  type CombatStatKey,
  type SkillData,
  type StatKey,
  type Stats,
  type SummonerSupportRank,
  type UnitBuild,
  type UnitData,
} from './types';

// ── Utilidades ───────────────────────────────────────────────────────────

export const ZERO_STATS: Stats = { hp: 0, atk: 0, spd: 0, def: 0, res: 0 };

export function addStats(...all: readonly Partial<Stats>[]): Stats {
  const out = { ...ZERO_STATS };
  for (const s of all) {
    for (const k of STAT_KEYS) out[k] += s[k] ?? 0;
  }
  return out;
}

function mapStats(fn: (key: StatKey) => number): Stats {
  return { hp: fn('hp'), atk: fn('atk'), spd: fn('spd'), def: fn('def'), res: fn('res') };
}

/** Ventaja y desventaja de una build (null = neutral) y ventaja ascendida. */
export interface Traits {
  readonly asset: StatKey | null;
  readonly flaw: StatKey | null;
  /** Ascended Asset: una segunda ventaja, sin desventaja a cambio. */
  readonly ascended?: StatKey | null;
}

const NEUTRAL: Traits = { asset: null, flaw: null };

function traitDelta(traits: Traits, key: StatKey): number {
  return (traits.asset === key ? 1 : 0) + (traits.ascended === key ? 1 : 0) - (traits.flaw === key ? 1 : 0);
}

// ── Nivel 1 y crecimiento ────────────────────────────────────────────────

export type Rarity = 1 | 2 | 3 | 4 | 5;

/** Factor de rareza × 100: 0,79 + 0,07 × rareza. */
const RARITY_FACTOR_X100: Readonly<Record<Rarity, number>> = { 1: 86, 2: 93, 3: 100, 4: 107, 5: 114 };

/**
 * Cuánto sube un stat del nivel 1 al 40:
 * trunc(39 × trunc(tasa × factorRareza) / 100).
 */
export function growthValue(growthRatePct: number, rarity: Rarity = 5): number {
  const applied = Math.floor((growthRatePct * RARITY_FACTOR_X100[rarity]) / 100);
  return Math.floor((39 * applied) / 100);
}

/** Stats de nivel 1 a 5★ con ventaja (+1, también la ascendida) y desventaja (−1). */
export function level1Stats(unit: UnitData, traits: Traits = NEUTRAL): Stats {
  return mapStats((k) => unit.baseStats[k] + traitDelta(traits, k));
}

/** Tasas de crecimiento con ventaja (+5 %) y desventaja (−5 %). */
export function growthRates(unit: UnitData, traits: Traits = NEUTRAL): Stats {
  return mapStats((k) => unit.growthRates[k] + 5 * traitDelta(traits, k));
}

/** Stats a nivel 40 y 5★, sin merges ni otros bonus. */
export function level40Stats(unit: UnitData, traits: Traits = NEUTRAL): Stats {
  const lv1 = level1Stats(unit, traits);
  const rates = growthRates(unit, traits);
  return mapStats((k) => lv1[k] + growthValue(rates[k]));
}

// ── Merges ───────────────────────────────────────────────────────────────

/**
 * Ordena `keys` por valor de nivel 1, de mayor a menor. Los empates conservan
 * el orden en que vienen en `keys` (sort es estable), que es el de desempate.
 */
function sortByLevel1(lv1: Stats, keys: readonly StatKey[]): StatKey[] {
  return [...keys].sort((a, b) => lv1[b] - lv1[a]);
}

/**
 * Lo que da el primer merge además de sus +1:
 * - Con desventaja: el stat de la desventaja recibe lo justo para anularla (+3 o +4).
 * - Neutral: +1 a los tres stats más altos de nivel 1, sin contar el de la ventaja
 *   ascendida (comprobado con una ficha real).
 */
function firstMergeBonus(unit: UnitData, traits: Traits): Stats {
  const { flaw } = traits;
  if (flaw !== null) return { ...ZERO_STATS, [flaw]: level40Stats(unit, { ...traits, flaw: null })[flaw] - level40Stats(unit, traits)[flaw] };
  const highest = sortByLevel1(level1Stats(unit, traits), STAT_KEYS).filter((k) => k !== traits.ascended).slice(0, 3);
  return mapStats((k) => (highest.includes(k) ? 1 : 0));
}

/**
 * Bonus de los merges (0 a 10).
 * - Cada merge: +1 a los dos siguientes stats del orden por nivel 1
 *   (con ventaja y desventaja), en ciclo. Empates: HP > Atk > Spd > Def > Res.
 * - El primero, además, lo de firstMergeBonus.
 * TODO(verificar): que la ventaja ascendida cuente para el orden de los merges
 * (como cuenta para el de las flores y los anillos).
 */
export function mergeBonus(unit: UnitData, traits: Traits, merges: number): Stats {
  if (merges <= 0) return ZERO_STATS;
  const order = sortByLevel1(level1Stats(unit, traits), STAT_KEYS);
  const bonus: Record<StatKey, number> = { ...ZERO_STATS };

  for (let m = 0; m < merges; m++) {
    bonus[order[(2 * m) % 5]!] += 1;
    bonus[order[(2 * m + 1) % 5]!] += 1;
  }
  return addStats(bonus, firstMergeBonus(unit, traits));
}

// ── Flores de dragón ─────────────────────────────────────────────────────

const NON_HP: readonly StatKey[] = ['atk', 'spd', 'def', 'res'];

/**
 * Máximo de flores de dragón según la fecha de salida y el tipo de movimiento.
 * Tabla del módulo "MaxStatsTable" de la wiki (la página "Use Dragonflowers"
 * está desactualizada). El máximo sube 5 en cada aniversario (agosto).
 * TODO(actualizar en cada aniversario): añadir la fecha nueva a la tabla.
 */
const DRAGONFLOWER_CAPS: readonly { readonly before: string; readonly max: number }[] = [
  { before: '2020-08-18', max: 40 },
  { before: '2021-08-17', max: 35 },
  { before: '2022-08-17', max: 30 },
  { before: '2023-08-16', max: 25 },
  { before: '2024-08-16', max: 20 },
  { before: '2025-08-15', max: 15 },
  { before: '2026-08-17', max: 10 },
];
/** Infantería anterior a la versión 3.2.0 (cuando se introdujeron las flores). */
const EARLY_INFANTRY = { before: '2019-02-07', max: 45 } as const;
/** Máximo de las unidades más nuevas. */
const NEWEST_MAX = 5;

export function maxDragonflowers(unit: Pick<UnitData, 'releaseDate' | 'moveType'>): number {
  if (unit.moveType === 'infantry' && unit.releaseDate < EARLY_INFANTRY.before) return EARLY_INFANTRY.max;
  return DRAGONFLOWER_CAPS.find((cap) => unit.releaseDate < cap.before)?.max ?? NEWEST_MAX;
}

/**
 * Bonus de las flores de dragón: +1 por flor, primero a HP y luego a los stats
 * no-HP de mayor a menor valor de nivel 1, con ventaja, ventaja ascendida y
 * desventaja (empates: Atk > Spd > Def > Res). Se repite cada 5 flores.
 */
export function dragonflowerBonus(unit: UnitData, traits: Traits, flowers: number): Stats {
  const order: StatKey[] = ['hp', ...sortByLevel1(level1Stats(unit, traits), NON_HP)];
  const bonus: Record<StatKey, number> = { ...ZERO_STATS };
  for (let f = 0; f < flowers; f++) bonus[order[f % 5]!] += 1;
  return bonus;
}

/**
 * Bonus de un anillo de Engage según los merges del Emblem Hero: el mismo
 * orden que las flores (wiki, "Engage"), hasta +2 a cada stat con +10.
 */
export function engageBonus(unit: UnitData, traits: Traits, emblemMerges: number): Stats {
  return dragonflowerBonus(unit, traits, emblemMerges);
}

/** Bonus de los merges del Chosen Hero que lo eligió: también como las flores (wiki, "Chosen Heroes"). Se suma al del anillo. */
export function chosenBonus(unit: UnitData, traits: Traits, chosenMerges: number): Stats {
  return dragonflowerBonus(unit, traits, chosenMerges);
}

// ── Resplendent, Vignettes, Aide's Essence y Summoner Support ─────────────

const allStats = (n: number): Stats => ({ hp: n, atk: n, spd: n, def: n, res: n });

export const RESPLENDENT_BONUS: Stats = allStats(2);
/** Cada Vignette da +2 a todos los stats (hasta dos por héroe). */
export const VIGNETTE_BONUS: Stats = allStats(2);
export const MAX_VIGNETTES = 2;
/** Lo máximo que suma en un stat el compañero de Pair Up de un legendario. */
export const MAX_PAIR_UP_STAT = 4;
/** Aide's Essence da +1 a todos los stats. */
export const AIDES_ESSENCE_BONUS: Stats = allStats(1);

const SUMMONER_SUPPORT_BONUS: Readonly<Record<SummonerSupportRank, Stats>> = {
  none: ZERO_STATS,
  C: { hp: 3, atk: 0, spd: 0, def: 0, res: 2 },
  B: { hp: 4, atk: 0, spd: 0, def: 2, res: 2 },
  A: { hp: 4, atk: 0, spd: 2, def: 2, res: 2 },
  S: { hp: 5, atk: 2, spd: 2, def: 2, res: 2 },
  'S+': { hp: 7, atk: 2, spd: 2, def: 2, res: 2 },
};

/** Se aplica en Summoner Duels, salvo con la opción "Lv.40, No Support" (stats.md §6d). */
export function summonerSupportBonus(rank: SummonerSupportRank): Stats {
  return SUMMONER_SUPPORT_BONUS[rank];
}

// ── Build completa ───────────────────────────────────────────────────────

/** Problemas de una build (lista vacía = build válida). Mensajes en español. */
export function buildProblems(unit: UnitData, build: UnitBuild): string[] {
  const problems: string[] = [];
  if (build.unitId !== unit.id) {
    problems.push(`la build es de "${build.unitId}", no de "${unit.id}"`);
  }
  const { asset, flaw } = build;
  if ((asset === null) !== (flaw === null)) {
    problems.push('ventaja y desventaja van juntas: las dos o ninguna');
  } else if (asset !== null && asset === flaw) {
    problems.push('la ventaja y la desventaja deben ser stats distintos');
  }
  const ascended = build.ascended ?? null;
  if (ascended !== null && ascended === asset) problems.push('la ventaja ascendida debe ser un stat distinto de la ventaja');
  for (const [key, value] of [['ventaja', asset], ['desventaja', flaw], ['ventaja ascendida', ascended]] as const) {
    if (value !== null && !STAT_KEYS.includes(value)) problems.push(`${key} no válida: ${value}`);
  }
  if (!Number.isInteger(build.merges) || build.merges < 0 || build.merges > 10) {
    problems.push(`los merges deben ser un entero de 0 a 10 (son ${build.merges})`);
  }
  const maxFlowers = maxDragonflowers(unit);
  if (!Number.isInteger(build.dragonflowers) || build.dragonflowers < 0 || build.dragonflowers > maxFlowers) {
    problems.push(`las flores deben ser un entero de 0 a ${maxFlowers} (son ${build.dragonflowers})`);
  }
  if (build.resplendent && !unit.hasResplendent) {
    problems.push('esta unidad no tiene traje Resplendent');
  }
  const vignettes = build.vignettes ?? 0;
  if (!Number.isInteger(vignettes) || vignettes < 0 || vignettes > MAX_VIGNETTES) {
    problems.push(`las Vignettes deben ser un entero de 0 a ${MAX_VIGNETTES} (son ${vignettes})`);
  }
  const engage = build.engageMerges ?? 0;
  if (!Number.isInteger(engage) || engage < 0 || engage > 10) {
    problems.push(`los merges del Emblem deben ser un entero de 0 a 10 (son ${engage})`);
  }
  const chosen = build.chosenMerges ?? 0;
  if (!Number.isInteger(chosen) || chosen < 0 || chosen > 10) {
    problems.push(`los merges del Chosen Hero deben ser un entero de 0 a 10 (son ${chosen})`);
  }
  if (!SUMMONER_SUPPORT_RANKS.includes(build.summonerSupport)) {
    problems.push(`rango de Summoner Support no válido: ${build.summonerSupport}`);
  }
  if (build.blessing && !unit.mythic) problems.push('solo los míticos eligen el elemento de su bendición');
  if (build.blessing && !SEASON_ELEMENTS.includes(build.blessing)) problems.push(`elemento de bendición no válido: ${build.blessing}`);
  const pairUp = Object.entries(build.pairUp ?? {});
  if (pairUp.length > 0 && !unit.legendary) problems.push('solo los legendarios tienen stats de Pair Up');
  for (const [stat, value] of pairUp) {
    if (!COMBAT_STAT_KEYS.includes(stat as CombatStatKey) || !Number.isInteger(value) || value < 0 || value > MAX_PAIR_UP_STAT) {
      problems.push(`los stats de Pair Up son enteros de 0 a ${MAX_PAIR_UP_STAT} en Atk, Spd, Def o Res (${stat}: ${value})`);
    }
  }
  return problems;
}

/**
 * Stats del héroe a nivel 40 con merges, flores, Resplendent, Vignettes, Aide's
 * Essence, anillo, Summoner Support y bendiciones, pero sin skills. Lanza un error si la
 * build no es válida.
 *
 * Con "Lv.40, No Support" se van los merges y el Summoner Support, pero todos tienen lo que
 * da el primer merge aparte de sus +1: se quita la desventaja y, al neutral, +1 en tres stats.
 * Se quedan la ventaja (también la ascendida), Resplendent y los merges del Emblem Hero del
 * anillo (confirmado jugando).
 */
export function heroStats(unit: UnitData, build: UnitBuild): Stats {
  const problems = buildProblems(unit, build);
  if (problems.length > 0) throw new Error(`Build no válida: ${problems.join('; ')}`);
  const traits: Traits = { asset: build.asset, flaw: build.flaw, ascended: build.ascended ?? null };
  return addStats(
    level40Stats(unit, traits),
    build.noSupport ? firstMergeBonus(unit, traits) : mergeBonus(unit, traits, build.merges),
    dragonflowerBonus(unit, traits, build.dragonflowers),
    engageBonus(unit, traits, build.engageMerges ?? 0),
    // TODO(verificar): que con "Lv.40, No Support" se quede, como el del anillo.
    chosenBonus(unit, traits, build.chosenMerges ?? 0),
    build.resplendent ? RESPLENDENT_BONUS : ZERO_STATS,
    // Un Vista Hero trae ya la primera, y un Aided Hero, su Aide's Essence (stats.md §6b).
    allStats(VIGNETTE_BONUS.hp * Math.max(build.vignettes ?? 0, unit.vista ? 1 : 0)),
    build.aidesEssence || unit.aided ? AIDES_ESSENCE_BONUS : ZERO_STATS,
    summonerSupportBonus(build.noSupport ? 'none' : build.summonerSupport),
    build.blessingBonus ?? ZERO_STATS,
    build.pairUp ?? ZERO_STATS,
  );
}

/**
 * Stats visibles (los de la ficha del héroe): heroStats + los statModifiers de
 * las skills equipadas. En las armas, statModifiers ya incluye el poder.
 * Comprobado con fichas reales del juego.
 */
export function visibleStats(unit: UnitData, build: UnitBuild, equipped: readonly SkillData[]): Stats {
  return addStats(heroStats(unit, build), ...equipped.map((s) => s.statModifiers ?? {}));
}
