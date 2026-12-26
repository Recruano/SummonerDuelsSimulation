/**
 * Modo comparar (sin DOM, probado en tests/ui/compare.test.ts): lo que se vio
 * en el juego, su comparación con el motor y el caso golden para
 * tests/golden/casos.json (formato en tests/golden/README.md).
 */
import { STAT_KEYS, type CombatStatKey, type SituationFlag, type StatKey } from '../../engine';
import { COMBAT_STAT_KEYS, PICK_SLOTS, type CalcOutcome, type NearbyState, type ReadyCalc, type SideState } from './model';
import { t } from '../i18n';

type Side = 'attacker' | 'defender';
const SIDES: readonly Side[] = ['attacker', 'defender'];

export interface ObservedSide {
  /** Stats de la ficha (pantalla de stats de la unidad). */
  readonly stats: Readonly<Partial<Record<StatKey, number>>>;
  /** Fila de cambios en combate del pronóstico ("Atk +6"…); 0 también es un dato. */
  readonly combatChanges: Readonly<Partial<Record<CombatStatKey, number>>>;
  /** Daño de sus golpes, como se escribió ("32 ×2", "32, 40"). */
  readonly hits: string;
  /** HP al terminar los golpes (el que muestra el pronóstico). */
  readonly hpAfterCombat: number | null;
  /** HP final, con el daño y la curación de después del combate. */
  readonly hpFinal: number | null;
}

export interface Observed {
  /** Qué se vio: la pantalla de pronóstico o lo que pasó. */
  readonly source: 'forecast' | 'result';
  readonly description: string;
  readonly attacker: ObservedSide;
  readonly defender: ObservedSide;
  readonly aoeDamage: number | null;
}

const emptySide = (): ObservedSide => ({ stats: {}, combatChanges: {}, hits: '', hpAfterCombat: null, hpFinal: null });

export function emptyObserved(): Observed {
  return { source: 'forecast', description: '', attacker: emptySide(), defender: emptySide(), aoeDamage: null };
}

export function swapObserved(o: Observed): Observed {
  return { ...o, attacker: o.defender, defender: o.attacker };
}

// ── Golpes escritos a mano ───────────────────────────────────────────────

export type ParsedHits = { readonly ok: true; readonly hits: readonly number[] } | { readonly ok: false; readonly error: string };

/**
 * Lee los golpes de un lado: "32 ×2" (o "32x2"), "32, 40", "32 + 40" o "0".
 * Vacío = no se vio. Devuelve un error si algo no se entiende.
 */
export function parseHits(text: string): ParsedHits | null {
  const clean = text.trim().replace(/\s*[x×*]\s*/gi, 'x');
  if (clean === '') return null;
  const hits: number[] = [];
  for (const token of clean.split(/[\s,;+]+/).filter(Boolean)) {
    const m = /^(\d+)(?:x(\d+))?$/.exec(token);
    if (!m) return { ok: false, error: t(`“${token}” is not understood: write, for example, “32 ×2” or “32, 40”`, `no entiendo «${token}»: escribe por ejemplo «32 ×2» o «32, 40»`) };
    const times = m[2] === undefined ? 1 : Number(m[2]);
    if (times < 1 || times > 8) return { ok: false, error: t(`“${token}”: the number of hits must be from 1 to 8`, `«${token}»: el número de golpes debe ser de 1 a 8`) };
    for (let i = 0; i < times; i++) hits.push(Number(m[1]));
  }
  return { ok: true, hits };
}

export function hasObservations(o: Observed): boolean {
  return (
    o.aoeDamage !== null ||
    SIDES.some((k) => {
      const s = o[k];
      return (
        Object.keys(s.stats).length > 0 ||
        Object.keys(s.combatChanges).length > 0 ||
        s.hits.trim() !== '' ||
        s.hpAfterCombat !== null ||
        s.hpFinal !== null
      );
    })
  );
}

// ── Comparación ──────────────────────────────────────────────────────────

export interface CompareRow {
  readonly side: Side | null;
  readonly label: string;
  readonly game: string;
  readonly engine: string;
  readonly match: boolean;
}

export interface Comparison {
  readonly rows: readonly CompareRow[];
  /** Golpes escritos que no se entienden. */
  readonly errors: readonly string[];
}

export const STAT_LABEL: Readonly<Record<StatKey, string>> = { hp: 'HP', atk: 'Atk', spd: 'Spd', def: 'Def', res: 'Res' };
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

/** Compara lo observado con el resultado del motor, dato por dato. */
export function compareObserved(o: Observed, outcome: Extract<CalcOutcome, { ok: true }>): Comparison {
  const rows: CompareRow[] = [];
  const errors: string[] = [];
  const { result } = outcome;
  for (const side of SIDES) {
    const obs = o[side];
    const res = result[side];
    const name = outcome[side].unit.name;
    for (const k of STAT_KEYS) {
      const game = obs.stats[k];
      if (game === undefined) continue;
      rows.push({ side, label: t(`Status screen: ${STAT_LABEL[k]}`, `Ficha: ${STAT_LABEL[k]}`), game: `${game}`, engine: `${res.visibleStats[k]}`, match: game === res.visibleStats[k] });
    }
    for (const k of COMBAT_STAT_KEYS) {
      const game = obs.combatChanges[k];
      if (game === undefined) continue;
      const engine = res.combatChanges[k];
      rows.push({ side, label: t(`In combat: ${STAT_LABEL[k]}`, `En combate: ${STAT_LABEL[k]}`), game: signed(game), engine: signed(engine), match: game === engine });
    }
    const parsed = parseHits(obs.hits);
    if (parsed && !parsed.ok) errors.push(`${name}: ${parsed.error}`);
    if (parsed?.ok) {
      const strikes = result.combat.strikes.filter((s) => s.side === side);
      const engine = strikes.map((s) => `${s.damage}${s.offensiveSpecial ? '★' : ''}`).join(' + ') || t('does not attack', 'no ataca');
      const same = parsed.hits.join(' ') === strikes.map((s) => s.damage).join(' ');
      rows.push({ side, label: t('Hits', 'Golpes'), game: parsed.hits.join(' + ') || t('does not attack', 'no ataca'), engine, match: same });
    }
    if (obs.hpAfterCombat !== null) {
      rows.push({
        side,
        label: t('HP after the last hit', 'HP al terminar los golpes'),
        game: `${obs.hpAfterCombat}`,
        engine: `${res.hpAfterCombat}`,
        match: obs.hpAfterCombat === res.hpAfterCombat,
      });
    }
    if (obs.hpFinal !== null) {
      rows.push({ side, label: t('Final HP', 'HP final'), game: `${obs.hpFinal}`, engine: `${res.hpFinal}`, match: obs.hpFinal === res.hpFinal });
    }
  }
  if (o.aoeDamage !== null) {
    const engine = result.aoeDamage;
    rows.push({ side: null, label: t('Damage from the area-of-effect Special', 'Daño del Special de área'), game: `${o.aoeDamage}`, engine: engine === null ? t('does not trigger', 'no se activa') : `${engine}`, match: engine === o.aoeDamage });
  }
  return { rows, errors };
}

// ── Caso golden ──────────────────────────────────────────────────────────

/** Un lado de un caso de tests/golden/casos.json. */
export interface GoldenSideJson {
  unit: string;
  asset: StatKey | null;
  flaw: StatKey | null;
  merges: number;
  dragonflowers: number;
  resplendent: boolean;
  summonerSupport: SideState['summonerSupport'];
  ascended?: StatKey;
  vignettes?: number;
  aidesEssence?: boolean;
  blessingBonus?: Partial<Record<StatKey, number>>;
  pairUp?: Partial<Record<CombatStatKey, number>>;
  engageMerges?: number;
  chosenMerges?: number;
  greatTalent?: Partial<Record<CombatStatKey, number>>;
  skills: Record<string, string>;
  hp?: number;
  specialCount?: number;
  bonuses?: Partial<Record<CombatStatKey, number>>;
  penalties?: Partial<Record<CombatStatKey, number>>;
  defensiveTerrain?: boolean;
  statuses?: string[];
  situation?: { allies?: NearbyState[]; foes?: NearbyState[]; isCaptain?: boolean; firstCombatThisTurn?: boolean; flags?: SituationFlag[] };
}

export interface GoldenExpectedSideJson {
  stats?: Partial<Record<StatKey, number>>;
  combatChanges?: Partial<Record<CombatStatKey, number>>;
  hits?: number[];
  hpAfterCombat?: number;
  hpFinal?: number;
}

export interface GoldenCaseJson {
  id: string;
  description: string;
  source: 'forecast' | 'result';
  summonerDuels?: boolean;
  noSupport?: boolean;
  turn?: number;
  spacesMoved?: number;
  distance?: number;
  attacker: GoldenSideJson;
  defender: GoldenSideJson;
  expected: { attacker?: GoldenExpectedSideJson; defender?: GoldenExpectedSideJson; aoeDamage?: number };
  notes?: string;
}

const nonZero = (v: Readonly<Partial<Record<CombatStatKey, number>>>) => {
  const out: Partial<Record<CombatStatKey, number>> = {};
  for (const k of COMBAT_STAT_KEYS) if (v[k]) out[k] = v[k];
  return out;
};

function sideJson(s: SideState): GoldenSideJson {
  const skills: Record<string, string> = {};
  for (const slot of PICK_SLOTS) {
    const id = s.skills[slot];
    if (id) skills[slot] = slot === 'weapon' && s.refine ? `${id}#${s.refine}` : id;
  }
  const bonuses = nonZero(s.bonuses);
  const penalties = nonZero(s.penalties);
  const greatTalent = nonZero(s.greatTalent);
  return {
    unit: s.unitId,
    asset: s.asset,
    flaw: s.flaw,
    merges: s.merges,
    dragonflowers: s.dragonflowers,
    resplendent: s.resplendent,
    summonerSupport: s.summonerSupport,
    ...(s.ascended ? { ascended: s.ascended } : {}),
    ...(s.vignettes ? { vignettes: s.vignettes } : {}),
    ...(s.aidesEssence ? { aidesEssence: true } : {}),
    ...(Object.keys(s.blessingBonus).length > 0 ? { blessingBonus: { ...s.blessingBonus } } : {}),
    ...(Object.keys(s.pairUp).length > 0 ? { pairUp: { ...s.pairUp } } : {}),
    ...(s.skills.emblem && s.engageMerges ? { engageMerges: s.engageMerges } : {}),
    ...(s.chosenMerges ? { chosenMerges: s.chosenMerges } : {}),
    ...(Object.keys(greatTalent).length > 0 ? { greatTalent } : {}),
    skills,
    ...(s.hp !== null ? { hp: s.hp } : {}),
    ...(s.specialCount !== null ? { specialCount: s.specialCount } : {}),
    ...(Object.keys(bonuses).length > 0 ? { bonuses } : {}),
    ...(Object.keys(penalties).length > 0 ? { penalties } : {}),
    ...(s.defensiveTerrain ? { defensiveTerrain: true } : {}),
    ...(s.statuses.length > 0 ? { statuses: [...s.statuses] } : {}),
    ...(situationJson(s) ? { situation: situationJson(s) } : {}),
  };
}

/** Situación de un lado para el caso (sin campos vacíos); undefined si no hay nada. */
function situationJson(s: SideState): GoldenSideJson['situation'] {
  const out: NonNullable<GoldenSideJson['situation']> = {
    ...(s.allies.length > 0 ? { allies: s.allies.map((u) => ({ ...u })) } : {}),
    ...(s.foes.length > 0 ? { foes: s.foes.map((u) => ({ ...u })) } : {}),
    ...(s.isCaptain ? { isCaptain: true } : {}),
    ...(s.firstCombatThisTurn ? { firstCombatThisTurn: true } : {}),
    ...(s.flags.length > 0 ? { flags: [...s.flags] } : {}),
  };
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Copia con las claves en el orden del juego (HP, Atk, Spd, Def, Res). */
function ordered<K extends string>(v: Readonly<Partial<Record<K, number>>>, keys: readonly K[]): Partial<Record<K, number>> {
  const out: Partial<Record<K, number>> = {};
  for (const k of keys) if (v[k] !== undefined) out[k] = v[k];
  return out;
}

function expectedJson(o: ObservedSide): GoldenExpectedSideJson | undefined {
  const e: GoldenExpectedSideJson = {};
  if (Object.keys(o.stats).length > 0) e.stats = ordered(o.stats, STAT_KEYS);
  if (Object.keys(o.combatChanges).length > 0) e.combatChanges = ordered(o.combatChanges, COMBAT_STAT_KEYS);
  const parsed = parseHits(o.hits);
  if (parsed?.ok) e.hits = [...parsed.hits];
  if (o.hpAfterCombat !== null) e.hpAfterCombat = o.hpAfterCombat;
  if (o.hpFinal !== null) e.hpFinal = o.hpFinal;
  return Object.keys(e).length > 0 ? e : undefined;
}

const slug = (s: string) => s.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();

/**
 * Caso golden con la configuración de la calculadora y lo observado.
 * `date` es AAAA-MM-DD (lo da la interfaz; así esta función es pura).
 */
export function toGoldenCase(state: ReadyCalc, o: Observed, date: string, names: Record<Side, string>): GoldenCaseJson {
  const attacker = expectedJson(o.attacker);
  const defender = expectedJson(o.defender);
  return {
    id: `${date}-${slug(names.attacker)}-vs-${slug(names.defender)}`,
    description: o.description.trim() || t(`${names.attacker} attacks ${names.defender}`, `${names.attacker} ataca a ${names.defender}`),
    source: o.source,
    ...(state.summonerDuels ? {} : { summonerDuels: false }),
    ...(state.noSupport ? { noSupport: true } : {}),
    ...(state.turn !== 1 ? { turn: state.turn } : {}),
    ...(state.spacesMoved !== 0 ? { spacesMoved: state.spacesMoved } : {}),
    ...(state.distance !== null ? { distance: state.distance } : {}),
    attacker: sideJson(state.attacker),
    defender: sideJson(state.defender),
    expected: {
      ...(attacker ? { attacker } : {}),
      ...(defender ? { defender } : {}),
      ...(o.aoeDamage !== null ? { aoeDamage: o.aoeDamage } : {}),
    },
  };
}

// ── Guardar y cargar ─────────────────────────────────────────────────────

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const intOrNull = (v: unknown) => (Number.isInteger(v) ? (v as number) : null);

function ints<K extends string>(v: unknown, keys: readonly K[]): Partial<Record<K, number>> {
  const out: Partial<Record<K, number>> = {};
  if (!isObj(v)) return out;
  for (const k of keys) if (Number.isInteger(v[k])) out[k] = v[k] as number;
  return out;
}

function parseSide(v: unknown): ObservedSide {
  if (!isObj(v)) return emptySide();
  return {
    stats: ints(v.stats, STAT_KEYS),
    combatChanges: ints(v.combatChanges, COMBAT_STAT_KEYS),
    hits: typeof v.hits === 'string' ? v.hits : '',
    hpAfterCombat: intOrNull(v.hpAfterCombat),
    hpFinal: intOrNull(v.hpFinal),
  };
}

/** Lee lo observado guardado; lo que no sirve queda vacío. */
export function parseObserved(json: string | null): Observed {
  if (!json) return emptyObserved();
  try {
    const raw: unknown = JSON.parse(json);
    if (!isObj(raw)) return emptyObserved();
    return {
      source: raw.source === 'result' ? 'result' : 'forecast',
      description: typeof raw.description === 'string' ? raw.description : '',
      attacker: parseSide(raw.attacker),
      defender: parseSide(raw.defender),
      aoeDamage: intOrNull(raw.aoeDamage),
    };
  } catch {
    return emptyObserved();
  }
}
