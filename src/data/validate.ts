/**
 * Validación de los JSON de data/. Sin dependencias: comprobaciones a mano,
 * con mensajes en español que indican la ruta exacta del error.
 */
import {
  AFTER_COMBAT_MOVES,
  ALLY_MARKS,
  ASSIST_KINDS,
  COLORS,
  COMBAT_STAT_KEYS,
  COMPARISONS,
  DUO_KINDS,
  MOVE_TYPES,
  MYTHIC_ELEMENTS,
  SEASON_ELEMENTS,
  SITUATION_FLAGS,
  SKILL_SLOTS,
  STAT_KEYS,
  WEAPON_FAMILIES,
  type SkillData,
  type SkillEffectBlock,
  type SkillSlot,
  type StatusData,
  type UnitData,
} from '../engine/types';
import { AFTER_COMBAT_MAP_EFFECTS, ASSIST_MOVES, MAP_FLAGS, MAP_MOMENTS, PAIR_MOMENTS, VEIN_ALLY_MOMENTS, WARP_SPOTS, type ButtonData } from '../engine/map/format';
import { isWeaponTypeId } from '../engine/weapons';

export interface ValidationResult<T> {
  readonly ok: boolean;
  /** Los datos ya tipados (vacío si hubo errores). */
  readonly value: readonly T[];
  readonly errors: readonly string[];
}

type Obj = Record<string, unknown>;

const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** AAAA-MM-DD y que exista en el calendario (rechaza 2017-02-30). */
function isCalendarDate(text: string): boolean {
  if (!DATE_RE.test(text)) return false;
  const parsed = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === text;
}
const EFFECTIVENESS_TARGETS: readonly string[] = [...MOVE_TYPES, ...WEAPON_FAMILIES, 'colorless-bow'];

function isObj(value: unknown): value is Obj {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function describe(value: unknown): string {
  return JSON.stringify(value) ?? String(value);
}

class Checker {
  readonly errors: string[] = [];

  error(path: string, message: string): void {
    this.errors.push(`${path}: ${message}`);
  }

  onlyKeys(obj: Obj, allowed: readonly string[], path: string): void {
    for (const key of Object.keys(obj)) {
      if (!allowed.includes(key)) this.error(`${path}.${key}`, 'campo desconocido');
    }
  }

  string(obj: Obj, key: string, path: string): void {
    const v = obj[key];
    if (typeof v !== 'string' || v.trim() === '') this.error(`${path}.${key}`, 'debe ser un texto no vacío');
  }

  id(obj: Obj, key: string, path: string): void {
    const v = obj[key];
    if (typeof v !== 'string' || !ID_RE.test(v)) {
      this.error(`${path}.${key}`, `debe estar en kebab-case (p. ej. "silver-sword-plus"), es ${describe(v)}`);
    }
  }

  boolean(obj: Obj, key: string, path: string): void {
    if (typeof obj[key] !== 'boolean') this.error(`${path}.${key}`, 'debe ser true o false');
  }

  int(value: unknown, path: string, min: number, max: number): void {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
      this.error(path, `debe ser un entero entre ${min} y ${max}, es ${describe(value)}`);
    }
  }

  oneOf(value: unknown, options: readonly unknown[], path: string): void {
    if (!options.includes(value)) {
      this.error(path, `valor no válido ${describe(value)}; se esperaba uno de: ${options.join(', ')}`);
    }
  }

  /** Objeto con los 5 stats (o solo algunos, si partial). */
  stats(value: unknown, path: string, min: number, max: number, partial = false): void {
    if (!isObj(value)) {
      this.error(path, 'debe ser un objeto con hp, atk, spd, def y res');
      return;
    }
    this.onlyKeys(value, STAT_KEYS, path);
    for (const key of STAT_KEYS) {
      if (partial && value[key] === undefined) continue;
      this.int(value[key], `${path}.${key}`, key === 'hp' && !partial ? Math.max(min, 1) : min, max);
    }
  }

  /** Lista opcional (si está, no vacía y sin repetidos) de valores válidos. */
  list(obj: Obj, key: string, path: string, isValid: (v: unknown) => boolean, required = false): void {
    const v = obj[key];
    if (v === undefined) {
      if (required) this.error(`${path}.${key}`, 'es obligatorio');
      return;
    }
    if (!Array.isArray(v) || v.length === 0) {
      this.error(`${path}.${key}`, 'debe ser una lista no vacía');
      return;
    }
    v.forEach((item, i) => {
      if (!isValid(item)) this.error(`${path}.${key}[${i}]`, `valor no válido ${describe(item)}`);
    });
    if (new Set(v).size !== v.length) this.error(`${path}.${key}`, 'tiene valores repetidos');
  }

  uniqueField(items: readonly unknown[], key: string, label: string): void {
    const seen = new Map<unknown, number>();
    items.forEach((item, i) => {
      if (!isObj(item) || item[key] === undefined) return;
      const previous = seen.get(item[key]);
      if (previous !== undefined) {
        this.error(`[${i}].${key}`, `${label} repetido ${describe(item[key])} (ya está en [${previous}])`);
      } else {
        seen.set(item[key], i);
      }
    });
  }

  result<T>(input: unknown): ValidationResult<T> {
    const ok = this.errors.length === 0;
    return { ok, value: ok ? (input as T[]) : [], errors: this.errors };
  }
}

// ── Unidades ─────────────────────────────────────────────────────────────

const UNIT_KEYS = [
  'id',
  'name',
  'title',
  'wikiPage',
  'weaponType',
  'moveType',
  'baseStats',
  'growthRates',
  'releaseDate',
  'hasResplendent',
  'duo',
  'dancer',
  'aided',
  'vista',
  'origins',
  'legendary',
  'mythic',
] as const;

export function validateUnits(input: unknown): ValidationResult<UnitData> {
  const c = new Checker();
  if (!Array.isArray(input)) {
    c.error('(raíz)', 'debe ser una lista de unidades');
    return c.result(input);
  }
  input.forEach((unit, i) => {
    const path = `[${i}]`;
    if (!isObj(unit)) {
      c.error(path, 'debe ser un objeto');
      return;
    }
    c.onlyKeys(unit, UNIT_KEYS, path);
    c.id(unit, 'id', path);
    c.string(unit, 'name', path);
    c.string(unit, 'title', path);
    c.string(unit, 'wikiPage', path);
    if (!isWeaponTypeId(unit.weaponType)) {
      c.error(`${path}.weaponType`, `tipo de arma no válido ${describe(unit.weaponType)}`);
    }
    c.oneOf(unit.moveType, MOVE_TYPES, `${path}.moveType`);
    c.stats(unit.baseStats, `${path}.baseStats`, 0, 99);
    c.stats(unit.growthRates, `${path}.growthRates`, 0, 200);
    const date = unit.releaseDate;
    if (typeof date !== 'string' || !isCalendarDate(date)) {
      c.error(`${path}.releaseDate`, `debe ser una fecha AAAA-MM-DD, es ${describe(date)}`);
    }
    c.boolean(unit, 'hasResplendent', path);
    if (unit.duo !== undefined) c.oneOf(unit.duo, DUO_KINDS, `${path}.duo`);
    if (unit.dancer !== undefined) c.oneOf(unit.dancer, [true], `${path}.dancer`);
    if (unit.aided !== undefined) c.oneOf(unit.aided, [true], `${path}.aided`);
    if (unit.vista !== undefined) c.oneOf(unit.vista, [true], `${path}.vista`);
    c.list(unit, 'origins', path, (v) => typeof v === 'string' && ID_RE.test(v), true);
    if (unit.legendary !== undefined) {
      const p = `${path}.legendary`;
      if (!isObj(unit.legendary)) c.error(p, 'debe ser { element, boosts }');
      else {
        c.onlyKeys(unit.legendary, ['element', 'boosts'], p);
        c.oneOf(unit.legendary.element, SEASON_ELEMENTS, `${p}.element`);
        c.stats(unit.legendary.boosts, `${p}.boosts`, 1, 9, true);
      }
    }
    if (unit.mythic !== undefined) c.oneOf(unit.mythic, MYTHIC_ELEMENTS, `${path}.mythic`);
  });
  c.uniqueField(input, 'id', 'id');
  c.uniqueField(input, 'wikiPage', 'wikiPage');
  return c.result(input);
}

// ── Efectos de skills (formato de docs/mecanicas/skills.md) ──────────────
const isCombatStat = (v: unknown): boolean => COMBAT_STAT_KEYS.includes(v as never);


const WHO = ['unit', 'foe'];
const WHO_OR_OWNER = [...WHO, 'owner'];

/** Filtros para contar unidades cercanas (NearbyFilters). */
const FILTER_KEYS = [
  'rowsColumns',
  'area',
  'moveTypes',
  'families',
  'status',
  'lacks',
  'hpAtMost',
  'hpAtLeast',
  'hasBonus',
  'hasPenalty',
  'bonusTotalAtLeast',
  'acted',
  'partner',
  'target',
  'engaged',
  'mythic',
  'statIs',
  'marked',
  'notOwner',
  'fought',
  'assisted',
  'otherTitle',
];

/** "R filas y C columnas": dos impares. */
function checkArea(c: Checker, value: unknown, path: string): void {
  const ok = Array.isArray(value) && value.length === 2 && value.every((n) => typeof n === 'number' && [1, 3, 5, 7, 9, 19].includes(n));
  if (!ok) c.error(path, 'debe ser [filas, columnas], con números impares de 1 a 9, o 19 (todas)');
}

function checkFilters(c: Checker, obj: Obj, path: string): void {
  if (obj.within !== undefined) c.int(obj.within, `${path}.within`, 1, 20);
  if (obj.rowsColumns !== undefined) c.oneOf(obj.rowsColumns, [1, 3, 5], `${path}.rowsColumns`);
  c.list(obj, 'moveTypes', path, (v) => MOVE_TYPES.includes(v as never));
  c.list(obj, 'families', path, (v) => WEAPON_FAMILIES.includes(v as never));
  if (obj.status !== undefined) c.id(obj, 'status', path);
  if (obj.lacks !== undefined) c.id(obj, 'lacks', path);
  if (obj.hpAtMost !== undefined) c.int(obj.hpAtMost, `${path}.hpAtMost`, 1, 100);
  if (obj.hpAtLeast !== undefined) c.int(obj.hpAtLeast, `${path}.hpAtLeast`, 1, 100);
  if (obj.area !== undefined) checkArea(c, obj.area, `${path}.area`);
  if (obj.bonusTotalAtLeast !== undefined) c.int(obj.bonusTotalAtLeast, `${path}.bonusTotalAtLeast`, 1, 99);
  if (obj.acted !== undefined) c.boolean(obj, 'acted', path);
  for (const k of ['partner', 'target', 'engaged', 'mythic', 'hasBonus', 'hasPenalty', 'marked', 'notOwner', 'fought', 'assisted', 'otherTitle']) if (obj[k] !== undefined) c.oneOf(obj[k], [true], `${path}.${k}`);
  if (obj.statIs !== undefined) {
    const p = `${path}.statIs`;
    if (!isObj(obj.statIs)) c.error(p, 'debe ser { key, op, value?, plus? }');
    else {
      c.onlyKeys(obj.statIs, ['key', 'op', 'value', 'plus', 'perSpace'], p);
      if (obj.statIs.perSpace !== undefined) {
        c.int(obj.statIs.perSpace, `${p}.perSpace`, -9, 9);
        if (obj.statIs.value !== undefined) c.error(p, 'perSpace es para comparar con la unidad: no va con value');
      }
      if (obj.statIs.plus !== undefined) {
        c.int(obj.statIs.plus, `${p}.plus`, -99, 99);
        if (obj.statIs.value !== undefined) c.error(p, 'plus es para comparar con la unidad: no va con value');
      }
      c.oneOf(obj.statIs.key, COMBAT_STAT_KEYS, `${p}.key`);
      c.oneOf(obj.statIs.op, COMPARISONS, `${p}.op`);
      if (obj.statIs.value !== undefined) c.int(obj.statIs.value, `${p}.value`, 1, 99);
    }
  }
}

/** Bonus o penalización de un término: un stat, 'total' o la suma de varios. */
function checkBonusKey(c: Checker, value: unknown, path: string): void {
  if (Array.isArray(value)) {
    if (value.length < 2) c.error(path, 'una lista de stats necesita al menos 2');
    value.forEach((v, i) => c.oneOf(v, COMBAT_STAT_KEYS, `${path}[${i}]`));
  } else c.oneOf(value, [...COMBAT_STAT_KEYS, 'total'], path);
}

/** Alcances comunes de los efectos de daño (StrikeScope). */
const STRIKE_SCOPES = ['all', 'first-attack', 'first-strike', 'follow-up', 'consecutive'];
const BOOST_SCOPES = [...STRIKE_SCOPES, 'special', 'special-ready', 'first-follow-up', 'after-defensive-special', 'after-special', 'potent'];
const COUNT_MOMENTS = [
  'unit-first-attack',
  'unit-first-follow-up',
  'foe-first-attack',
  'foe-first-follow-up',
  'foe-second-hit',
  'unit-every-hit',
  'unit-every-follow-up',
  'after-first-special',
  'area-special',
];
const REDUCTION_SCOPES = [
  ...STRIKE_SCOPES,
  'foe-special',
  'unit-special',
  'unit-special-ready',
  'either-special-ready',
  'after-special',
  'non-consecutive',
  'foe-second-hit',
];

/** Parte de una cantidad que cambia golpe a golpe (LiveStep). */
function checkStep(c: Checker, step: unknown, path: string): void {
  if (!isObj(step)) {
    c.error(path, 'debe ser { by, amount, max?, untilSpecial? }');
    return;
  }
  c.onlyKeys(step, ['by', 'amount', 'max', 'untilSpecial'], path);
  c.oneOf(step.by, ['special-count', 'unit-attacks', 'foe-attacks', 'special-triggers'], `${path}.by`);
  checkAmount(c, step.amount, `${path}.amount`, -100, 100);
  if (step.amount === 0) c.error(`${path}.amount`, 'no puede ser 0');
  if (step.max !== undefined) c.int(step.max, `${path}.max`, 1, 99);
  if (step.untilSpecial !== undefined) c.boolean(step, 'untilSpecial', path);
}

function checkAmong(c: Checker, among: unknown, path: string): void {
  if (!isObj(among)) {
    c.error(path, 'debe ser un objeto con filtros');
    return;
  }
  c.onlyKeys(among, ['within', ...FILTER_KEYS], path);
  checkFilters(c, among, path);
}

/** Un término de un valor calculado (AmountTerm, estados.md §4). */
function checkAmountTerm(c: Checker, term: unknown, path: string): void {
  if (!isObj(term)) {
    c.error(path, 'debe ser un objeto');
    return;
  }
  if (term.percent !== undefined) {
    checkAmount(c, term.percent, `${path}.percent`, -5000, 5000);
    if (term.percent === 0) c.error(`${path}.percent`, 'no puede ser 0');
  }
  if ('stat' in term) {
    c.onlyKeys(term, ['stat', 'who', 'moment', 'percent'], path);
    c.oneOf(term.stat, COMBAT_STAT_KEYS, `${path}.stat`);
    c.oneOf(term.who, WHO_OR_OWNER, `${path}.who`);
    c.oneOf(term.moment, ['start', 'current', 'battle'], `${path}.moment`);
  } else if ('diff' in term) {
    c.onlyKeys(term, ['diff', 'foeStat', 'moment', 'percent'], path);
    c.oneOf(term.diff, COMBAT_STAT_KEYS, `${path}.diff`);
    if (term.foeStat !== undefined) c.oneOf(term.foeStat, COMBAT_STAT_KEYS, `${path}.foeStat`);
    c.oneOf(term.moment, ['start', 'current'], `${path}.moment`);
  } else if ('count' in term) {
    if (term.count === 'allies' || term.count === 'foes') {
      c.onlyKeys(term, ['count', 'who', 'within', ...FILTER_KEYS, 'includeUnit', 'percent'], path);
      if (term.who !== undefined) c.oneOf(term.who, WHO_OR_OWNER, `${path}.who`);
      // De los aliados de quien lleva el aura solo se sabe a cuántas casillas los tiene.
      if (term.who === 'owner' && (term.count !== 'allies' || Object.keys(term).some((k) => !['count', 'who', 'within', 'percent'].includes(k)))) {
        c.error(path, 'con who "owner" solo se cuentan aliados, y sin más filtro que within');
      }
      if (term.includeUnit !== undefined) c.boolean(term, 'includeUnit', path);
      checkFilters(c, term, path);
    } else if (term.count === 'titles') {
      c.onlyKeys(term, ['count', 'within', ...FILTER_KEYS, 'percent'], path);
      checkFilters(c, term, path);
    } else if (term.count === 'effect-types') {
      c.onlyKeys(term, ['count', 'percent'], path);
    } else {
      c.onlyKeys(term, ['count', 'who', 'among', 'percent'], path);
      if (term.among !== undefined) checkAmong(c, term.among, `${path}.among`);
      c.oneOf(term.count, ['bonus-effects', 'penalty-effects', 'effect-types', 'titles', 'allies', 'foes'], `${path}.count`);
      c.oneOf(term.who, WHO_OR_OWNER, `${path}.who`);
    }
  } else if ('bonus' in term || 'penalty' in term) {
    const key = 'bonus' in term ? 'bonus' : 'penalty';
    c.onlyKeys(term, [key, 'who', 'among', 'alliesOnly', 'percent'], path);
    if (term.alliesOnly !== undefined && (typeof term.alliesOnly !== 'boolean' || term.among === undefined)) {
      c.error(`${path}.alliesOnly`, 'debe ser true o false y va con among');
    }
    checkBonusKey(c, term[key], `${path}.${key}`);
    c.oneOf(term.who, key === 'bonus' ? WHO_OR_OWNER : WHO, `${path}.who`);
    if (term.among !== undefined) checkAmong(c, term.among, `${path}.among`);
  } else if ('topAllyBonuses' in term) {
    c.onlyKeys(term, ['topAllyBonuses', 'among', 'percent'], path);
    if (term.among !== undefined) checkAmong(c, term.among, `${path}.among`);
    c.int(term.topAllyBonuses, `${path}.topAllyBonuses`, 1, 4);
  } else if ('allyGreatTalent' in term) {
    c.onlyKeys(term, ['allyGreatTalent', 'percent'], path);
    c.oneOf(term.allyGreatTalent, COMBAT_STAT_KEYS, `${path}.allyGreatTalent`);
  } else if ('greatTalent' in term) {
    c.onlyKeys(term, ['greatTalent', 'who', 'percent'], path);
    if (term.who !== undefined) c.oneOf(term.who, WHO, `${path}.who`);
    c.oneOf(term.greatTalent, COMBAT_STAT_KEYS, `${path}.greatTalent`);
  } else if ('turn' in term || 'spacesMoved' in term || 'combatDistance' in term) {
    const key = 'turn' in term ? 'turn' : 'spacesMoved' in term ? 'spacesMoved' : 'combatDistance';
    c.onlyKeys(term, [key, 'percent'], path);
    c.oneOf(term[key], [true], `${path}.${key}`);
  } else if ('maxHp' in term) {
    c.onlyKeys(term, ['maxHp', 'who', 'moment', 'percent'], path);
    c.oneOf(term.maxHp, [true], `${path}.maxHp`);
    if (term.moment !== undefined) c.oneOf(term.moment, ['battle'], `${path}.moment`);
    c.oneOf(term.who, WHO, `${path}.who`);
  } else if ('hp' in term || 'hpPercent' in term || 'specialCount' in term) {
    const key = 'hp' in term ? 'hp' : 'hpPercent' in term ? 'hpPercent' : 'specialCount';
    c.onlyKeys(term, [key, 'who', 'percent'], path);
    c.oneOf(term[key], ['start'], `${path}.${key}`);
    c.oneOf(term.who, key === 'specialCount' ? WHO : WHO_OR_OWNER, `${path}.who`);
  } else if ('allyHp' in term) {
    c.onlyKeys(term, ['allyHp', 'percent'], path);
    c.int(term.allyHp, `${path}.allyHp`, 1, 4);
  } else if ('allyStat' in term) {
    c.onlyKeys(term, ['allyStat', 'among', 'nearest', 'lessOwn', 'percent'], path);
    c.oneOf(term.allyStat, COMBAT_STAT_KEYS, `${path}.allyStat`);
    checkAmong(c, term.among, `${path}.among`);
    for (const k of ['nearest', 'lessOwn']) if (term[k] !== undefined) c.boolean(term, k, path);
  } else if ('missingHp' in term) {
    c.onlyKeys(term, ['missingHp', 'among', 'percent'], path);
    c.oneOf(term.missingHp, ['allies'], `${path}.missingHp`);
    if (term.among !== undefined) checkAmong(c, term.among, `${path}.among`);
  } else if ('dragonflowers' in term) {
    c.onlyKeys(term, ['dragonflowers', 'percent'], path);
    c.oneOf(term.dragonflowers, [true], `${path}.dragonflowers`);
  } else if ('of' in term) {
    c.onlyKeys(term, ['of', 'dividedBy', 'percent'], path);
    if (!isObj(term.of)) c.error(`${path}.of`, 'debe ser un valor calculado');
    else checkAmount(c, term.of, `${path}.of`, -99, 99);
    if (term.dividedBy !== undefined) c.int(term.dividedBy, `${path}.dividedBy`, 2, 99);
  } else if ('maxOf' in term) {
    c.onlyKeys(term, ['maxOf', 'percent'], path);
    if (!Array.isArray(term.maxOf) || term.maxOf.length < 2) {
      c.error(`${path}.maxOf`, 'debe ser una lista de al menos 2 términos');
    } else {
      term.maxOf.forEach((t, i) => checkAmountTerm(c, t, `${path}.maxOf[${i}]`));
    }
  } else if ('specialCooldown' in term) {
    c.onlyKeys(term, ['specialCooldown', 'who', 'percent'], path);
    c.oneOf(term.specialCooldown, ['max'], `${path}.specialCooldown`);
    c.oneOf(term.who, WHO, `${path}.who`);
  } else {
    c.error(
      path,
      'término desconocido: debe tener stat, diff, count, bonus, penalty, maxOf, specialCooldown, topAllyBonuses, allyGreatTalent, greatTalent, turn, spacesMoved, combatDistance, maxHp, hp, hpPercent, allyHp, allyStat, specialCount, missingHp, dragonflowers u of',
    );
  }
}

/** Un número entero o un valor calculado (Amount). */
function checkAmount(c: Checker, value: unknown, path: string, min: number, max: number): void {
  if (!isObj(value)) {
    c.int(value, path, min, max);
    return;
  }
  c.onlyKeys(value, ['base', 'terms', 'min', 'max'], path);
  // Los porcentajes calculados pueden pasar de 99 ("máx. 100 %").
  const limit = Math.max(99, max);
  if (value.base !== undefined) c.int(value.base, `${path}.base`, -limit, limit);
  if (value.min !== undefined) c.int(value.min, `${path}.min`, -limit, limit);
  if (value.max !== undefined) c.int(value.max, `${path}.max`, -limit, limit);
  if (typeof value.min === 'number' && typeof value.max === 'number' && value.min > value.max) {
    c.error(path, 'min no puede ser mayor que max');
  }
  if (!Array.isArray(value.terms) || value.terms.length === 0) {
    c.error(`${path}.terms`, 'debe ser una lista no vacía de términos');
    return;
  }
  value.terms.forEach((t, i) => checkAmountTerm(c, t, `${path}.terms[${i}]`));
}

function checkCombatStats(c: Checker, value: unknown, path: string): void {
  if (!isObj(value) || Object.keys(value).length === 0) {
    c.error(path, 'debe ser un objeto con al menos uno de atk, spd, def, res');
    return;
  }
  c.onlyKeys(value, COMBAT_STAT_KEYS, path);
  for (const [key, v] of Object.entries(value)) checkAmount(c, v, `${path}.${key}`, 1, 99);
}

function checkCondition(c: Checker, cond: unknown, path: string): void {
  if (!isObj(cond)) {
    c.error(path, 'debe ser un objeto con "type"');
    return;
  }
  switch (cond.type) {
    case 'unit-initiates':
    case 'foe-initiates':
      c.onlyKeys(cond, ['type'], path);
      break;
    case 'unit-hp':
    case 'foe-hp':
      c.onlyKeys(cond, ['type', 'op', 'percent'], path);
      c.oneOf(cond.op, COMPARISONS, `${path}.op`);
      c.int(cond.percent, `${path}.percent`, 0, 100);
      break;
    case 'hp-compare':
      c.onlyKeys(cond, ['type', 'op', 'plus'], path);
      c.oneOf(cond.op, COMPARISONS, `${path}.op`);
      if (cond.plus !== undefined) c.int(cond.plus, `${path}.plus`, -99, 99);
      break;
    case 'foe-weapon':
    case 'unit-weapon':
      c.onlyKeys(cond, ['type', 'families', 'colors', 'damage', 'range', ...(cond.type === 'unit-weapon' ? ['arcane'] : [])], path);
      if (cond.arcane !== undefined) c.oneOf(cond.arcane, [true], `${path}.arcane`);
      c.list(cond, 'families', path, (v) => WEAPON_FAMILIES.includes(v as never));
      c.list(cond, 'colors', path, (v) => COLORS.includes(v as never));
      if (cond.damage !== undefined) c.oneOf(cond.damage, ['physical', 'magical'], `${path}.damage`);
      if (cond.range !== undefined) c.oneOf(cond.range, [1, 2], `${path}.range`);
      if (Object.keys(cond).length === 1) c.error(path, 'necesita al menos families, colors, damage o range');
      break;
    case 'move-type':
      c.onlyKeys(cond, ['type', 'who', 'types'], path);
      c.list(cond, 'types', path, (v) => MOVE_TYPES.includes(v as never), true);
      if (cond.who !== undefined) c.oneOf(cond.who, WHO_OR_OWNER, `${path}.who`);
      break;
    case 'mythic':
      c.onlyKeys(cond, ['type'], path);
      break;
    case 'owner-relation':
      c.onlyKeys(cond, ['type', 'is'], path);
      c.oneOf(cond.is, ['partner', 'target'], `${path}.is`);
      break;
    case 'has-effectiveness':
      c.onlyKeys(cond, ['type', 'who', 'against'], path);
      if (cond.who !== undefined) c.oneOf(cond.who, WHO, `${path}.who`);
      c.oneOf(cond.against, EFFECTIVENESS_TARGETS, `${path}.against`);
      break;
    case 'hp-after-combat':
      c.onlyKeys(cond, ['type', 'who', 'op', 'percent'], path);
      if (cond.who !== undefined) c.oneOf(cond.who, WHO, `${path}.who`);
      c.oneOf(cond.op, COMPARISONS, `${path}.op`);
      c.int(cond.percent, `${path}.percent`, 1, 100);
      break;
    case 'has-special':
      c.onlyKeys(cond, ['type', 'who', 'ids'], path);
      if (cond.who !== undefined) c.oneOf(cond.who, WHO, `${path}.who`);
      c.list(cond, 'ids', path, (v) => typeof v === 'string' && ID_RE.test(v), true);
      break;
    case 'penalty-neutralized':
      c.onlyKeys(cond, ['type', 'who', 'stat'], path);
      if (cond.who !== undefined) c.oneOf(cond.who, WHO, `${path}.who`);
      c.oneOf(cond.stat, COMBAT_STAT_KEYS, `${path}.stat`);
      break;
    case 'special-count-below-max':
      c.onlyKeys(cond, ['type', 'who', 'below'], path);
      if (cond.who !== undefined) c.oneOf(cond.who, WHO, `${path}.who`);
      c.int(cond.below, `${path}.below`, 0, 9);
      break;
    case 'stat-compare':
      c.onlyKeys(cond, ['type', 'stat', 'op', 'foeStat', 'plus'], path);
      c.oneOf(cond.stat, COMBAT_STAT_KEYS, `${path}.stat`);
      c.oneOf(cond.op, COMPARISONS, `${path}.op`);
      if (cond.foeStat !== undefined) c.oneOf(cond.foeStat, COMBAT_STAT_KEYS, `${path}.foeStat`);
      if (cond.plus !== undefined) c.int(cond.plus, `${path}.plus`, -99, 99);
      break;
    case 'allies-within':
    case 'foes-within':
      c.onlyKeys(cond, ['type', 'who', 'distance', 'op', 'count', ...FILTER_KEYS], path);
      if (cond.who !== undefined) c.oneOf(cond.who, ['unit', 'foe'], `${path}.who`);
      if (cond.distance !== undefined) c.int(cond.distance, `${path}.distance`, 1, 20);
      c.oneOf(cond.op, COMPARISONS, `${path}.op`);
      c.int(cond.count, `${path}.count`, 0, 10);
      checkFilters(c, cond, path);
      break;
    case 'flag':
      c.onlyKeys(cond, ['type', 'flag', 'who'], path);
      c.oneOf(cond.flag, SITUATION_FLAGS, `${path}.flag`);
      if (cond.who !== undefined) c.oneOf(cond.who, WHO_OR_OWNER, `${path}.who`);
      break;
    case 'weapon-triangle':
      c.onlyKeys(cond, ['type', 'who', 'is'], path);
      c.oneOf(cond.is, ['advantage', 'disadvantage'], `${path}.is`);
      if (cond.who !== undefined) c.oneOf(cond.who, WHO, `${path}.who`);
      break;
    case 'special-ready':
    case 'engaged':
    case 'allies-silenced':
    case 'carries-savior':
      c.onlyKeys(cond, ['type', 'who'], path);
      if (cond.who !== undefined) c.oneOf(cond.who, WHO, `${path}.who`);
      break;
    case 'has-exclusive-assist':
      c.onlyKeys(cond, ['type'], path);
      break;
    case 'has-assist':
      c.onlyKeys(cond, ['type', 'kinds'], path);
      c.list(cond, 'kinds', path, (v) => ASSIST_KINDS.includes(v as never), true);
      break;
    case 'combat-distance':
      c.onlyKeys(cond, ['type', 'op', 'value'], path);
      c.oneOf(cond.op, COMPARISONS, `${path}.op`);
      c.int(cond.value, `${path}.value`, 1, 20);
      break;
    case 'turn':
      c.onlyKeys(cond, ['type', 'op', 'value'], path);
      c.oneOf(cond.op, COMPARISONS, `${path}.op`);
      c.int(cond.value, `${path}.value`, 1, 99);
      break;
    case 'turn-parity':
      c.onlyKeys(cond, ['type', 'is'], path);
      c.oneOf(cond.is, ['odd', 'even'], `${path}.is`);
      break;
    case 'is-captain':
    case 'first-combat':
      c.onlyKeys(cond, ['type', 'who'], path);
      if (cond.who !== undefined) c.oneOf(cond.who, ['unit', 'foe'], `${path}.who`);
      break;
    case 'has-status':
      c.onlyKeys(cond, ['type', 'who', 'status', 'kind'], path);
      if (cond.who !== undefined) c.oneOf(cond.who, ['unit', 'foe'], `${path}.who`);
      if ((cond.status === undefined) === (cond.kind === undefined)) {
        c.error(path, 'necesita status (id de un estado) o kind (bonus/penalty), uno de los dos');
      } else if (cond.status !== undefined) {
        c.id(cond, 'status', path);
      } else {
        c.oneOf(cond.kind, ['bonus', 'penalty'], `${path}.kind`);
      }
      break;
    case 'compare':
      c.onlyKeys(cond, ['type', 'left', 'op', 'right', 'noPhantom'], path);
      if (cond.noPhantom !== undefined) c.oneOf(cond.noPhantom, [true], `${path}.noPhantom`);
      checkAmount(c, cond.left, `${path}.left`, -99, 99);
      c.oneOf(cond.op, COMPARISONS, `${path}.op`);
      checkAmount(c, cond.right, `${path}.right`, -99, 99);
      break;
    case 'all':
    case 'any':
      c.onlyKeys(cond, ['type', 'of'], path);
      if (!Array.isArray(cond.of) || cond.of.length === 0) {
        c.error(`${path}.of`, 'debe ser una lista no vacía de condiciones');
      } else {
        cond.of.forEach((sub, i) => checkCondition(c, sub, `${path}.of[${i}]`));
      }
      break;
    case 'not':
      c.onlyKeys(cond, ['type', 'condition'], path);
      checkCondition(c, cond.condition, `${path}.condition`);
      break;
    case 'special-trigger':
      c.onlyKeys(cond, ['type', 'who', 'trigger'], path);
      if (cond.who !== undefined) c.oneOf(cond.who, ['unit', 'foe'], `${path}.who`);
      c.oneOf(cond.trigger, [...SPECIAL_TRIGGERS, 'attack'], `${path}.trigger`);
      break;
    case 'special-accelerated':
    case 'special-triggered':
    case 'survived':
    case 'attacked':
    case 'attacks-twice':
    case 'can-attack':
    case 'makes-follow-up':
      c.onlyKeys(cond, ['type', 'who'], path);
      if (cond.who !== undefined) c.oneOf(cond.who, ['unit', 'foe'], `${path}.who`);
      break;
    default:
      c.error(`${path}.type`, `condición desconocida ${describe(cond.type)}`);
  }
}

const SPECIAL_TRIGGERS = ['offensive', 'defensive', 'miracle', 'before-combat', 'after-combat', 'map'];

const OUTCOME_CONDITIONS: readonly unknown[] = ['special-triggered', 'attacked', 'special-count-below-max', 'survived', 'hp-after-combat'];

/** Una condición que solo se sabe al terminar el combate (OUTCOME_CONDITIONS), en cualquier nivel. */
function hasOutcomeCondition(cond: unknown): boolean {
  if (!isObj(cond)) return false;
  if (OUTCOME_CONDITIONS.includes(cond.type)) return true;
  if (Array.isArray(cond.of)) return cond.of.some(hasOutcomeCondition);
  return hasOutcomeCondition(cond.condition);
}

function checkCombatEffect(c: Checker, effect: unknown, path: string): void {
  if (!isObj(effect)) {
    c.error(path, 'debe ser un objeto con "type"');
    return;
  }
  switch (effect.type) {
    case 'stat-boost':
    case 'foe-stat-penalty':
    case 'unit-stat-penalty':
      c.onlyKeys(effect, ['type', 'stats'], path);
      checkCombatStats(c, effect.stats, `${path}.stats`);
      break;
    case 'neutralize-bonuses':
    case 'neutralize-penalties':
      c.onlyKeys(effect, effect.type === 'neutralize-bonuses' ? ['type', 'stats', 'of'] : ['type', 'stats'], path);
      if (effect.of !== undefined) c.oneOf(effect.of, ['unit', 'foe'], `${path}.of`);
      c.list(effect, 'stats', path, isCombatStat);
      break;
    case 'neutralize-status':
      c.onlyKeys(effect, ['type', 'status'], path);
      c.oneOf(effect.status, ['panic'], `${path}.status`);
      break;
    case 'neutralize':
      c.onlyKeys(effect, ['type', 'what', 'of'], path);
      c.oneOf(effect.what, ['guarantee-follow-up', 'prevent-follow-up'], `${path}.what`);
      c.oneOf(effect.of, ['unit', 'foe'], `${path}.of`);
      break;
    case 'desperation':
      c.onlyKeys(effect, ['type', 'target'], path);
      if (effect.target !== undefined) c.oneOf(effect.target, WHO, `${path}.target`);
      break;
    case 'disable-priority-changes':
      c.onlyKeys(effect, ['type', 'of'], path);
      if (effect.of !== undefined) c.oneOf(effect.of, WHO, `${path}.of`);
      break;
    case 'special-attack-stat':
      c.onlyKeys(effect, ['type', 'stat', 'percent'], path);
      c.oneOf(effect.stat, COMBAT_STAT_KEYS, `${path}.stat`);
      c.int(effect.percent, `${path}.percent`, 1, 500);
      break;
    case 'neutralize-desperation':
    case 'reverse-bonuses':
    case 'guarantee-follow-up':
    case 'counter-any-range':
    case 'attacks-twice':
    case 'staff-full-damage':
    case 'nullify-out-of-combat-damage':
    case 'disable-terrain':
    case 'disable-support':
    case 'nullify-damage-after-miracle':
    case 'triangle-stage':
    case 'defensive-special-twice':
    case 'triangle-advantage':
    case 'neutralize-affinity':
    case 'neutralize-staff-full-damage':
      c.onlyKeys(effect, ['type'], path);
      break;
    case 'neutralize-counter-prevention':
      c.onlyKeys(effect, ['type', 'of'], path);
      if (effect.of !== undefined) c.oneOf(effect.of, WHO, `${path}.of`);
      break;
    case 'vulnerable':
      c.onlyKeys(effect, ['type', 'as'], path);
      if (effect.as !== undefined) c.oneOf(effect.as, EFFECTIVENESS_TARGETS, `${path}.as`);
      break;
    case 'triangle-color':
      c.onlyKeys(effect, ['type', 'color'], path);
      c.oneOf(effect.color, COLORS, `${path}.color`);
      break;
    case 'use-defense':
      c.onlyKeys(effect, ['type', 'stat', 'aoe'], path);
      c.oneOf(effect.stat, ['def', 'res'], `${path}.stat`);
      if (effect.aoe !== undefined) c.boolean(effect, 'aoe', path);
      break;
    case 'survive-lethal':
      c.onlyKeys(effect, ['type', 'nullifyDamage', 'ifSpecialReady'], path);
      if (effect.ifSpecialReady !== undefined) c.oneOf(effect.ifSpecialReady, ['unit', 'either'], `${path}.ifSpecialReady`);
      if (effect.nullifyDamage !== undefined) c.boolean(effect, 'nullifyDamage', path);
      break;
    case 'repeat-special-reductions':
      c.onlyKeys(effect, ['type', 'unlimited'], path);
      if (effect.unlimited !== undefined) c.oneOf(effect.unlimited, [true], `${path}.unlimited`);
      break;
    case 'effective-against':
    case 'neutralize-effectiveness':
      c.onlyKeys(effect, ['type', 'targets'], path);
      c.list(effect, 'targets', path, (v) => EFFECTIVENESS_TARGETS.includes(v as string), true);
      break;
    case 'disable-statuses':
      c.onlyKeys(effect, ['type', 'statuses'], path);
      c.list(effect, 'statuses', path, (v) => typeof v === 'string' && ID_RE.test(v), true);
      break;
    case 'disable-ally-skills':
      c.onlyKeys(effect, ['type', 'of', 'colors'], path);
      c.list(effect, 'colors', path, (v) => COLORS.includes(v as never));
      if (effect.of !== undefined) c.oneOf(effect.of, WHO, `${path}.of`);
      break;
    case 'scale-damage':
    case 'scale-foe-damage':
      c.onlyKeys(effect, ['type', 'percent'], path);
      c.int(effect.percent, `${path}.percent`, 0, effect.type === 'scale-damage' ? 200 : 100);
      break;
    case 'raise-potent-follow':
      c.onlyKeys(effect, ['type', 'percent', 'ifSpecialReady'], path);
      c.int(effect.percent, `${path}.percent`, 1, 100);
      if (effect.ifSpecialReady !== undefined) c.boolean(effect, 'ifSpecialReady', path);
      break;
    case 'damage-floor':
      c.onlyKeys(effect, ['type', 'min'], path);
      c.int(effect.min, `${path}.min`, 1, 99);
      break;
    case 'raise-damage-to-foe-hp':
      c.onlyKeys(effect, ['type', 'on'], path);
      c.oneOf(effect.on, ['special', 'first-attack', 'first-strike'], `${path}.on`);
      break;
    case 'missing-hp-damage':
      c.onlyKeys(effect, ['type', 'percent', 'max', 'on'], path);
      c.int(effect.percent, `${path}.percent`, 1, 200);
      if (effect.max !== undefined) c.int(effect.max, `${path}.max`, 1, 99);
      if (effect.on !== undefined) c.oneOf(effect.on, ['all', 'special'], `${path}.on`);
      break;
    case 'dealt-damage-reduction':
      c.onlyKeys(effect, ['type', 'min', 'max', 'on'], path);
      if (effect.min !== undefined) c.int(effect.min, `${path}.min`, 0, 99);
      c.int(effect.max, `${path}.max`, 1, 99);
      if (effect.on !== undefined) c.oneOf(effect.on, ['all', 'foe-special'], `${path}.on`);
      break;
    case 'prevent-special':
      c.onlyKeys(effect, ['type', 'target', 'aoe', 'on'], path);
      c.oneOf(effect.target, WHO, `${path}.target`);
      if (effect.aoe !== undefined) c.boolean(effect, 'aoe', path);
      if (effect.on !== undefined) {
        c.oneOf(effect.on, ['unit-special', 'unit-special-follow-up'], `${path}.on`);
        if (effect.target !== 'foe' || effect.aoe !== undefined) c.error(`${path}.on`, 'solo vale con target "foe" y sin aoe');
      }
      break;
    case 'lost-hp-damage':
    case 'lost-hp-cut-reduction':
      c.onlyKeys(effect, ['type', 'perHp', 'min', 'max'], path);
      c.int(effect.perHp, `${path}.perHp`, 1, 99);
      c.int(effect.min, `${path}.min`, 0, 99);
      c.int(effect.max, `${path}.max`, 1, 99);
      break;
    case 'weaken-special':
      c.onlyKeys(effect, ['type', 'amount'], path);
      c.int(effect.amount, `${path}.amount`, 1, 99);
      break;
    case 'vantage':
      c.onlyKeys(effect, ['type', 'target'], path);
      if (effect.target !== undefined) c.oneOf(effect.target, ['unit', 'foe'], `${path}.target`);
      break;
    case 'follow-up-spd-difference':
      c.onlyKeys(effect, ['type', 'target', 'amount'], path);
      c.oneOf(effect.target, ['unit', 'foe'], `${path}.target`);
      checkAmount(c, effect.amount, `${path}.amount`, -99, 99);
      break;
    case 'potent-follow':
      c.onlyKeys(effect, ['type', 'percent', 'percentNoFollowUp', 'spdMargin'], path);
      checkAmount(c, effect.percent, `${path}.percent`, 1, 200);
      if (effect.percentNoFollowUp !== undefined) checkAmount(c, effect.percentNoFollowUp, `${path}.percentNoFollowUp`, 1, 200);
      if (effect.spdMargin !== undefined) c.int(effect.spdMargin, `${path}.spdMargin`, 1, 99);
      break;
    case 'neutralize-special-charge':
      c.onlyKeys(effect, ['type', 'what', 'of'], path);
      c.oneOf(effect.what, ['bonus', 'penalty'], `${path}.what`);
      c.oneOf(effect.of, ['unit', 'foe'], `${path}.of`);
      break;
    case 'special-count':
      c.onlyKeys(effect, ['type', 'target', 'change', 'before', 'step'], path);
      if (effect.step !== undefined) checkStep(c, effect.step, `${path}.step`);
      if (effect.step !== undefined && effect.before !== 'after-first-special') c.error(`${path}.step`, 'solo vale con after-first-special');
      if (effect.before === 'after-first-special' && effect.target !== 'unit') c.error(`${path}.target`, 'con after-first-special, solo "unit"');
      c.oneOf(effect.target, ['unit', 'foe'], `${path}.target`);
      checkAmount(c, effect.change, `${path}.change`, -9, 9);
      if (effect.change === 0) c.error(`${path}.change`, 'no puede ser 0');
      c.oneOf(effect.before, COUNT_MOMENTS, `${path}.before`);
      break;
    case 'heal-on-hit':
      c.onlyKeys(effect, ['type', 'amount', 'percentOfDamage', 'percentOfMaxHp', 'on', 'hpBelow'], path);
      if (effect.hpBelow !== undefined) c.int(effect.hpBelow, `${path}.hpBelow`, 1, 100);
      if (effect.amount !== undefined) checkAmount(c, effect.amount, `${path}.amount`, 1, 99);
      if (effect.percentOfDamage !== undefined) c.int(effect.percentOfDamage, `${path}.percentOfDamage`, 1, 100);
      if (effect.percentOfMaxHp !== undefined) c.int(effect.percentOfMaxHp, `${path}.percentOfMaxHp`, 1, 100);
      if (effect.amount === undefined && effect.percentOfDamage === undefined && effect.percentOfMaxHp === undefined) {
        c.error(path, 'necesita amount, percentOfDamage o percentOfMaxHp');
      }
      if (effect.on !== undefined) c.oneOf(effect.on, ['all', 'special', 'special-ready', 'follow-up'], `${path}.on`);
      break;
    case 'prevent-healing':
      c.onlyKeys(effect, ['type', 'target', 'when'], path);
      c.oneOf(effect.target, ['unit', 'foe'], `${path}.target`);
      c.oneOf(effect.when, ['combat', 'after', 'both'], `${path}.when`);
      break;
    case 'reduce-healing-prevention':
      c.onlyKeys(effect, ['type', 'percent'], path);
      c.int(effect.percent, `${path}.percent`, 1, 100);
      break;
    case 'combat-begins-damage':
      c.onlyKeys(effect, ['type', 'target', 'amount', 'onlyIfAttacks', 'alone'], path);
      c.oneOf(effect.target, ['unit', 'foe'], `${path}.target`);
      checkAmount(c, effect.amount, `${path}.amount`, 1, 99);
      if (effect.onlyIfAttacks !== undefined) c.boolean(effect, 'onlyIfAttacks', path);
      if (effect.alone !== undefined) c.oneOf(effect.alone, [true], `${path}.alone`);
      break;
    case 'combat-begins-heal':
      c.onlyKeys(effect, ['type', 'amount', 'percentOfMaxHp', 'capPercentOfMaxHp'], path);
      if (effect.capPercentOfMaxHp !== undefined) c.int(effect.capPercentOfMaxHp, `${path}.capPercentOfMaxHp`, 1, 100);
      if (effect.amount !== undefined) checkAmount(c, effect.amount, `${path}.amount`, 1, 99);
      if (effect.percentOfMaxHp !== undefined) c.int(effect.percentOfMaxHp, `${path}.percentOfMaxHp`, 1, 100);
      if (effect.amount === undefined && effect.percentOfMaxHp === undefined) c.error(path, 'necesita amount o percentOfMaxHp');
      break;
    case 'neutralize-survive':
      c.onlyKeys(effect, ['type', 'of'], path);
      c.oneOf(effect.of, ['unit', 'foe'], `${path}.of`);
      break;
    case 'prevent-follow-up':
    case 'prevent-counter':
      c.onlyKeys(effect, ['type', 'target'], path);
      c.oneOf(effect.target, ['unit', 'foe'], `${path}.target`);
      break;
    case 'special-charge':
      c.onlyKeys(effect, ['type', 'target', 'amount', 'on'], path);
      c.oneOf(effect.target, ['unit', 'foe'], `${path}.target`);
      c.oneOf(effect.amount, [1, -1], `${path}.amount`);
      c.oneOf(effect.on, ['unit-attacks', 'foe-attacks', 'all-attacks'], `${path}.on`);
      break;
    case 'damage-boost':
      c.onlyKeys(effect, ['type', 'amount', 'target', 'on', 'aoe', 'hpAtMost', 'hpAtLeast', 'step'], path);
      if (effect.step !== undefined) checkStep(c, effect.step, `${path}.step`);
      if (effect.step !== undefined && effect.target === 'foe') c.error(`${path}.step`, 'solo vale para el daño que hace la unidad');
      if (effect.step !== undefined && effect.aoe !== undefined) c.error(`${path}.step`, 'no vale con Specials de área');
      checkAmount(c, effect.amount, `${path}.amount`, effect.step !== undefined ? 0 : 1, 99);
      if (effect.target !== undefined) c.oneOf(effect.target, ['unit', 'foe'], `${path}.target`);
      if (effect.on !== undefined) c.oneOf(effect.on, BOOST_SCOPES, `${path}.on`);
      for (const k of ['hpAtMost', 'hpAtLeast']) {
        if (effect[k] === undefined) continue;
        c.int(effect[k], `${path}.${k}`, 1, 99);
        if (effect.target === 'foe') c.error(`${path}.${k}`, 'solo vale para el daño que hace la unidad');
      }
      if (effect.aoe !== undefined) {
        c.oneOf(effect.aoe, [true, false, 'only'], `${path}.aoe`);
        if (effect.aoe === 'only' && effect.on !== undefined) c.error(`${path}.aoe`, '"only" va sin "on": no actúa en los golpes del combate');
        if (effect.aoe === true && effect.on !== undefined && effect.on !== 'all' && effect.on !== 'special') {
          c.error(`${path}.aoe`, 'solo vale con on "all" o "special" (un Special de área no tiene primer ataque ni doble)');
        }
      }
      break;
    case 'damage-reduction':
    case 'flat-damage-reduction': {
      const key = effect.type === 'damage-reduction' ? 'percent' : 'amount';
      c.onlyKeys(effect, ['type', key, 'on', 'applies', ...(effect.type === 'damage-reduction' ? ['once', 'times', 'step', 'nonSpecial'] : [])], path);
      if (effect.step !== undefined) checkStep(c, effect.step, `${path}.step`);
      if (effect.step !== undefined && effect.applies !== undefined && effect.applies !== 'combat') c.error(`${path}.step`, 'no vale con Specials de área');
      if (effect.nonSpecial !== undefined) c.boolean(effect, 'nonSpecial', path);
      if (effect.times !== undefined) c.int(effect.times, `${path}.times`, 2, 9);
      if (effect.times !== undefined && effect.once !== undefined) c.error(`${path}.times`, 'once y times no van juntos');
      checkAmount(c, effect[key], `${path}.${key}`, 1, effect.type === 'damage-reduction' ? 100 : 99);
      if (effect.on !== undefined) c.oneOf(effect.on, REDUCTION_SCOPES, `${path}.on`);
      if (effect.once !== undefined) c.boolean(effect, 'once', path);
      if (effect.applies !== undefined) c.oneOf(effect.applies, ['combat', 'aoe', 'both'], `${path}.applies`);
      if (effect.applies !== undefined && effect.applies !== 'combat' && effect.on !== undefined && effect.on !== 'all' && effect.on !== 'foe-special') {
        c.error(`${path}.applies`, 'con Specials de área, on solo puede ser "all" o "foe-special" (el área siempre es un Special)');
      }
      break;
    }
    case 'damage-cap':
      c.onlyKeys(effect, ['type', 'max', 'on', 'once', 'of'], path);
      if (effect.of !== undefined) {
        c.oneOf(effect.of, WHO, `${path}.of`);
        if (effect.of === 'foe' && effect.on !== undefined) c.oneOf(effect.on, STRIKE_SCOPES, `${path}.on`);
      }
      if (effect.once !== undefined) c.boolean(effect, 'once', path);
      if (effect.max !== undefined) c.int(effect.max, `${path}.max`, 0, 99);
      if (effect.on !== undefined) c.oneOf(effect.on, REDUCTION_SCOPES, `${path}.on`);
      break;
    case 'reduce-damage-reduction':
      c.onlyKeys(effect, ['type', 'percent', 'of', 'on'], path);
      if (effect.on !== undefined) {
        c.oneOf(effect.on, ['special-ready', 'special'], `${path}.on`);
        if (effect.of !== 'foe') c.error(`${path}.on`, 'on solo vale con of "foe"');
      }
      checkAmount(c, effect.percent, `${path}.percent`, 1, 100);
      c.oneOf(effect.of, ['unit', 'foe'], `${path}.of`);
      break;
    case 'neutralize-damage-reduction':
      c.onlyKeys(effect, ['type', 'of', 'on'], path);
      c.oneOf(effect.of, ['unit', 'foe'], `${path}.of`);
      if (effect.on !== undefined) {
        c.oneOf(effect.on, ['special', 'after-defensive-special', 'follow-up'], `${path}.on`);
        if (effect.of !== 'foe') c.error(`${path}.on`, 'on solo vale con of "foe"');
      }
      break;
    case 'damage-from-reduction':
      c.onlyKeys(effect, ['type', 'from', 'percent', 'min'], path);
      c.oneOf(effect.from, ['first-attack', 'first-strike', 'all', 'unit-special'], `${path}.from`);
      if (effect.min !== undefined) checkAmount(c, effect.min, `${path}.min`, 1, 99);
      if (effect.percent !== undefined) c.int(effect.percent, `${path}.percent`, 1, 100);
      break;
    case 'phantom-stat':
      c.onlyKeys(effect, ['type', 'stats'], path);
      if (!isObj(effect.stats) || Object.keys(effect.stats).length === 0) {
        c.error(`${path}.stats`, 'debe ser un objeto con al menos uno de atk, spd, def, res');
      } else {
        c.onlyKeys(effect.stats, COMBAT_STAT_KEYS, `${path}.stats`);
        for (const [key, v] of Object.entries(effect.stats)) c.int(v, `${path}.stats.${key}`, 1, 99);
      }
      break;
    case 'lower-defense':
    case 'disable-lower-defense':
      c.onlyKeys(effect, ['type', 'aoe', ...(effect.type === 'lower-defense' ? ['on'] : [])], path);
      if (effect.on !== undefined) c.oneOf(effect.on, ['special'], `${path}.on`);
      if (effect.aoe !== undefined) c.boolean(effect, 'aoe', path);
      break;
    case 'triangle-adept':
      c.onlyKeys(effect, ['type', 'percent'], path);
      c.int(effect.percent, `${path}.percent`, 1, 100);
      break;
    case 'cancel-affinity':
      c.onlyKeys(effect, ['type', 'level', 'foeOnly'], path);
      c.oneOf(effect.level, [1, 2, 3], `${path}.level`);
      if (effect.foeOnly !== undefined) c.oneOf(effect.foeOnly, [true], `${path}.foeOnly`);
      break;
    default:
      c.error(`${path}.type`, `efecto de combate desconocido ${describe(effect.type)}`);
  }
}

function checkAfterCombatEffect(c: Checker, effect: unknown, path: string): void {
  if (!isObj(effect)) {
    c.error(path, 'debe ser un objeto con "type"');
    return;
  }
  switch (effect.type) {
    case 'damage':
    case 'heal':
      c.onlyKeys(effect, ['type', 'target', 'amount', ...(effect.type === 'heal' ? ['ignoresDeepWounds'] : [])], path);
      if (effect.ignoresDeepWounds !== undefined) c.boolean(effect, 'ignoresDeepWounds', path);
      checkAmount(c, effect.amount, `${path}.amount`, 1, 99);
      break;
    case 'inflict-status':
    case 'remove-status':
      c.onlyKeys(effect, ['type', 'target', 'status'], path);
      c.id(effect, 'status', path);
      break;
    case 'special-count':
      c.onlyKeys(effect, ['type', 'target', 'change'], path);
      c.int(effect.change, `${path}.change`, -9, 9);
      if (effect.change === 0) c.error(`${path}.change`, 'no puede ser 0');
      break;
    case 'stat-bonus':
    case 'stat-penalty':
      c.onlyKeys(effect, ['type', 'target', 'stats'], path);
      checkCombatStats(c, effect.stats, `${path}.stats`);
      break;
    case 'great-talent':
    case 'neutralize-effects':
    case 'another-action':
    case 'renew-canto':
    case 'end-action':
      checkMapOnlyEffect(c, effect, path);
      break;
    case 'divine-vein':
    case 'cadenza':
    case 'steal-bonuses':
    case 'clear-vein':
      checkMapOnlyEffect(c, effect, path);
      return;
    case 'move':
      c.onlyKeys(effect, ['type', 'move'], path);
      c.oneOf(effect.move, AFTER_COMBAT_MOVES, `${path}.move`);
      return;
    default:
      c.error(`${path}.type`, `efecto de después del combate desconocido ${describe(effect.type)}`);
      return;
  }
  if (isObj(effect.target)) {
    const p = `${path}.target`;
    c.onlyKeys(effect.target, ['who', 'around', 'evenIfDefeated', 'specialArea', 'owner', 'nearest', 'highest', 'within', ...FILTER_KEYS], p);
    if (effect.target.owner !== undefined) {
      c.oneOf(effect.target.owner, [true], `${p}.owner`);
      if (effect.target.who !== 'allies') c.error(`${p}.owner`, 'solo va con who "allies"');
      if (effect.type !== 'damage' && effect.type !== 'heal') c.error(`${p}.owner`, 'solo vale para daño o curación');
    }
    if (effect.target.specialArea !== undefined) {
      c.oneOf(effect.target.specialArea, [true], `${p}.specialArea`);
      if (effect.target.who !== 'foes') c.error(`${p}.specialArea`, 'solo alcanza a rivales');
    }
    if (effect.target.nearest !== undefined) c.oneOf(effect.target.nearest, [true], `${p}.nearest`);
    c.list(effect.target, 'highest', p, (v) => COMBAT_STAT_KEYS.includes(v as never));
    if (effect.target.evenIfDefeated !== undefined) c.oneOf(effect.target.evenIfDefeated, [true], `${p}.evenIfDefeated`);
    c.oneOf(effect.target.who, ['allies', 'foes'], `${p}.who`);
    c.oneOf(effect.target.around, ['unit', 'foe'], `${p}.around`);
    checkFilters(c, effect.target, p);
  } else c.oneOf(effect.target, ['unit', 'foe'], `${path}.target`);
}

/** Savior que da o impide una skill o un estado (tipo SaviorData). */
function checkSavior(c: Checker, value: unknown, path: string, refine = false): void {
  if (!isObj(value) || Object.keys(value).length === 0) {
    c.error(path, 'debe ser un objeto con protects, prevents o allowsProtection');
    return;
  }
  c.onlyKeys(value, ['protects', 'prevents', 'allowsProtection', ...(refine ? ['any'] : [])], path);
  if (value.any !== undefined) c.oneOf(value.any, [true], `${path}.any`);
  if (value.allowsProtection !== undefined) c.oneOf(value.allowsProtection, [true], `${path}.allowsProtection`);
  if (value.protects !== undefined) {
    if (!Array.isArray(value.protects) || value.protects.length === 0) c.error(`${path}.protects`, 'debe ser una lista no vacía de reglas');
    else {
      value.protects.forEach((rule, i) => {
        const p = `${path}.protects[${i}]`;
        if (!isObj(rule)) return c.error(p, 'debe ser un objeto con within');
        c.onlyKeys(rule, ['within', 'families', 'range', 'sameRange', 'ally'], p);
        c.int(rule.within, `${p}.within`, 1, 20);
        c.list(rule, 'families', p, (v) => WEAPON_FAMILIES.includes(v as never));
        if (rule.range !== undefined) c.oneOf(rule.range, [1, 2], `${p}.range`);
        if (rule.sameRange !== undefined) c.oneOf(rule.sameRange, [true], `${p}.sameRange`);
        if (rule.ally !== undefined) c.oneOf(rule.ally, ['target'], `${p}.ally`);
      });
    }
  }
  if (value.prevents !== undefined) {
    const p = `${path}.prevents`;
    if (!isObj(value.prevents)) return c.error(p, 'debe ser un objeto con who');
    c.onlyKeys(value.prevents, ['who', 'families', 'moveTypes', 'style'], p);
    c.oneOf(value.prevents.who, ['foes', 'unit', 'ally'], `${p}.who`);
    c.list(value.prevents, 'families', p, (v) => WEAPON_FAMILIES.includes(v as never));
    c.list(value.prevents, 'moveTypes', p, (v) => MOVE_TYPES.includes(v as never));
    if (value.prevents.style !== undefined) c.oneOf(value.prevents.style, [true], `${p}.style`);
  }
}

/** Dibujo de la zona de un Special de área (tipo SpecialArea). */
function checkSpecialArea(c: Checker, value: unknown, path: string): void {
  const drawing = (rows: unknown, p: string, unit: boolean) => {
    if (!Array.isArray(rows) || rows.length === 0 || !rows.every((r) => typeof r === 'string' && r.length === (rows[0] as string).length)) {
      c.error(p, 'debe ser una lista de filas de texto igual de largas');
      return;
    }
    const all = rows.join('');
    if (!/^[.xtu]+$/.test(all)) c.error(p, 'solo lleva ".", "x", "t" (el rival atacado) y "u" (la unidad)');
    if (all.split('t').length !== 2) c.error(p, 'debe tener una sola "t"');
    if (all.split('u').length !== (unit ? 2 : 1)) c.error(p, unit ? 'debe tener una sola "u"' : 'solo lleva "u" si depende de la dirección');
  };
  if (isObj(value)) {
    c.onlyKeys(value, ['straight', 'diagonal'], path);
    drawing(value.straight, `${path}.straight`, true);
    drawing(value.diagonal, `${path}.diagonal`, true);
  } else drawing(value, path, false);
}

/** Alcance de un aura (tipo Aura). */
function checkAura(c: Checker, aura: unknown, path: string): void {
  if (!isObj(aura)) {
    c.error(path, 'debe ser un objeto con to y, si hace falta, within o rowsColumns');
    return;
  }
  c.onlyKeys(aura, ['to', 'within', 'rowsColumns', 'area'], path);
  if (aura.area !== undefined) checkArea(c, aura.area, `${path}.area`);
  c.oneOf(aura.to, ['allies', 'unit-and-allies', 'foes'], `${path}.to`);
  if (aura.within !== undefined) c.int(aura.within, `${path}.within`, 1, 20);
  if (aura.rowsColumns !== undefined) c.oneOf(aura.rowsColumns, [1, 3, 5], `${path}.rowsColumns`);
}

// ── Efectos de mapa (tipos en src/engine/map/format.ts) ──────────────────

/** Condiciones que se pueden mirar fuera del combate: no hay rival. */
const MAP_CONDITIONS = [
  'unit-hp', 'unit-weapon', 'allies-within', 'foes-within', 'turn', 'turn-parity', 'is-captain', 'has-status', 'compare', 'special-trigger',
  'has-special', 'special-ready', 'has-assist', 'has-exclusive-assist', 'engaged', 'flag', 'move-type', 'all', 'any', 'not',
];

/** `extra`: las que además sabe ese momento. */
function checkMapCondition(c: Checker, cond: unknown, path: string, extra: readonly string[] = []): void {
  checkCondition(c, cond, path);
  const walk = (value: unknown): void => {
    if (!isObj(value)) return;
    if (!MAP_CONDITIONS.includes(value.type as string) && !extra.includes(value.type as string)) c.error(path, `${describe(value.type)} solo se puede mirar en combate`);
    if (Array.isArray(value.of)) value.of.forEach(walk);
    if (value.condition !== undefined) walk(value.condition);
  };
  walk(cond);
  checkAlone(c, cond, path);
  for (const [, flag] of (JSON.stringify(cond) ?? '').matchAll(/"flag":"([^"]+)"/g)) {
    if (!(MAP_FLAGS as readonly string[]).includes(flag!)) c.error(path, `la marca ${flag} solo se puede mirar en combate`);
  }
}

/** Nada de "el rival" ni de "el dueño del aura" fuera del combate. */
function checkAlone(c: Checker, value: unknown, path: string): void {
  if (/"who":"(foe|owner)"/.test(JSON.stringify(value) ?? '')) c.error(path, 'fuera del combate no hay rival ni aura');
}

const GROUP_KEYS = ['who', 'withUnit', 'around', 'among', 'range', 'hpIs', 'maxHpIs', 'nearest', 'nearestToFoes', 'highest', 'lowest', 'atStart', 'sameTitles', 'orStatus', 'spent', 'canAct', 'pairedApart', 'notRangedCavalry', 'specialAtMax', 'charged', 'countAtMost', 'attackSpecial', 'bonusesAtLeast', 'mostBonuses', 'savior', 'notAlly', 'isAlly', 'onlyOne', 'besideOwn', 'apartOwn', 'notRefresher', 'mostHp', 'leastHp', 'mostDamaged', 'orUnit', 'ifNone', 'sameMoveAtMost', 'spread', 'within', ...FILTER_KEYS];

function checkMapGroup(c: Checker, g: Obj, path: string): void {
  c.onlyKeys(g, GROUP_KEYS, path);
  c.oneOf(g.who, ['allies', 'foes'], `${path}.who`);
  // within 0 = solo la propia unidad o, con around "ally", el otro de la asistencia, si cumple los demás filtros.
  checkFilters(c, g.within === 0 && (g.around === 'ally' || g.withUnit === true) ? { ...g, within: undefined } : g, path);
  for (const k of ['withUnit', 'nearest', 'sameTitles', 'spent', 'canAct', 'pairedApart', 'notRangedCavalry', 'attackSpecial', 'specialAtMax', 'mostHp', 'orUnit', 'atStart', 'notRefresher', 'leastHp', 'mostDamaged', 'nearestToFoes', 'mostBonuses', 'savior', 'notAlly', 'isAlly', 'onlyOne']) if (g[k] !== undefined) c.oneOf(g[k], [true], `${path}.${k}`);
  if (g.withUnit !== undefined && g.who !== 'allies') c.error(`${path}.withUnit`, 'solo va con who "allies"');
  if (g.around !== undefined) c.oneOf(g.around, ['unit', 'ally', 'both'], `${path}.around`);
  if (g.range !== undefined) c.oneOf(g.range, [1, 2], `${path}.range`);
  for (const k of ['hpIs', 'maxHpIs']) {
    const is = g[k];
    if (is === undefined) continue;
    if (!isObj(is)) c.error(`${path}.${k}`, 'debe ser { op, plus? }');
    else {
      c.onlyKeys(is, k === 'hpIs' ? ['op', 'plus', 'ofMax'] : ['op', 'plus'], `${path}.${k}`);
      if (is.ofMax !== undefined) c.oneOf(is.ofMax, [true], `${path}.${k}.ofMax`);
      c.oneOf(is.op, COMPARISONS, `${path}.${k}.op`);
      if (is.plus !== undefined) c.int(is.plus, `${path}.${k}.plus`, -99, 99);
    }
  }
  for (const [k, max] of [['charged', 9], ['bonusesAtLeast', 9]] as const) if (g[k] !== undefined) c.int(g[k], `${path}.${k}`, 1, max);
  if (g.countAtMost !== undefined) c.int(g.countAtMost, `${path}.countAtMost`, 0, 9);
  if (g.atStart !== undefined && g.highest === undefined && g.lowest === undefined) c.error(`${path}.atStart`, 'va con highest o lowest');
  for (const k of ['highest', 'lowest']) c.list(g, k, path, isCombatStat);
  c.list(g, 'orStatus', path, (v) => typeof v === 'string' && ID_RE.test(v));
  if (g.orStatus !== undefined && g.sameTitles === undefined) c.error(`${path}.orStatus`, 'va con sameTitles');
  if (g.orUnit !== undefined && g.who !== 'allies') c.error(`${path}.orUnit`, 'solo va con who "allies"');
  for (const k of ['besideOwn', 'apartOwn']) if (g[k] !== undefined) c.int(g[k], `${path}.${k}`, 1, 5);
  if (g.sameMoveAtMost !== undefined) c.int(g.sameMoveAtMost, `${path}.sameMoveAtMost`, 1, 5);
  if (g.spread !== undefined) c.int(g.spread, `${path}.spread`, 1, 20);
  for (const k of ['among', 'ifNone']) {
    if (g[k] === undefined) continue;
    if (isObj(g[k])) checkMapGroup(c, g[k], `${path}.${k}`);
    else c.error(`${path}.${k}`, 'debe ser otro grupo');
  }
}

function checkMapTarget(c: Checker, target: unknown, path: string): void {
  if (isObj(target)) checkMapGroup(c, target, path);
  else c.oneOf(target, ['unit', 'ally'], path);
}

/** Lo que también se puede dejar después de un combate (MapOnlyEffect), menos su objetivo. */
function checkMapOnlyEffect(c: Checker, e: Obj, path: string): void {
  switch (e.type) {
    case 'great-talent':
      c.onlyKeys(e, ['type', 'target', 'stats', 'max', 'margin', 'ownerMax'], path);
      if (e.ownerMax !== undefined) c.int(e.ownerMax, `${path}.ownerMax`, 1, 30);
      if (!isObj(e.stats) || Object.keys(e.stats).length === 0) c.error(`${path}.stats`, 'debe ser un objeto con al menos uno de atk, spd, def, res');
      else {
        c.onlyKeys(e.stats, COMBAT_STAT_KEYS, `${path}.stats`);
        for (const [k, v] of Object.entries(e.stats)) c.int(v, `${path}.stats.${k}`, 1, 20);
      }
      c.int(e.max, `${path}.max`, 1, 30);
      if (e.margin !== undefined) c.int(e.margin, `${path}.margin`, 0, 50);
      break;
    case 'neutralize-effects':
      c.onlyKeys(e, ['type', 'target', 'kind', 'count', 'only'], path);
      c.oneOf(e.kind, ['bonus', 'penalty'], `${path}.kind`);
      if (e.count !== undefined) c.int(e.count, `${path}.count`, 1, 9);
      if (e.only !== undefined) c.oneOf(e.only, ['statuses', 'stats'], `${path}.only`);
      if (e.count !== undefined && e.only !== undefined) c.error(`${path}.only`, 'con count ya no cuentan los de stats');
      break;
    case 'another-action':
      c.onlyKeys(e, ['type', 'target', 'times', 'rest', 'team', 'priority', 'alsoSpent', 'apart', 'slows'], path);
      if (e.times !== undefined) c.int(e.times, `${path}.times`, 2, 9);
      for (const k of ['rest', 'team', 'priority', 'alsoSpent', 'apart', 'slows']) if (e[k] !== undefined) c.oneOf(e[k], k === 'alsoSpent' ? [true, 'unless-own'] : [true], `${path}.${k}`);
      break;
    case 'end-action':
      c.onlyKeys(e, ['type', 'target', 'orStatus'], path);
      if (e.orStatus !== undefined) c.id(e, 'orStatus', path);
      break;
    case 'renew-canto':
      c.onlyKeys(e, ['type', 'target'], path);
      break;
    case 'divine-vein': {
      c.onlyKeys(e, ['type', 'vein', 'area', 'turns', 'evenIfDefeated'], path);
      c.id(e, 'vein', path);
      if (e.evenIfDefeated !== undefined) c.oneOf(e.evenIfDefeated, [true], `${path}.evenIfDefeated`);
      c.oneOf(e.turns, [1, 2], `${path}.turns`);
      const p = `${path}.area`;
      if (!isObj(e.area)) return c.error(p, 'debe ser { within, from?, around? }, { square, around? }, { line, rows? }, { rowsColumns } o { closestFoes, from?, lowest? }');
      if (e.area.rowsColumns !== undefined) {
        c.onlyKeys(e.area, ['rowsColumns'], p);
        c.oneOf(e.area.rowsColumns, [1, 3, 5], `${p}.rowsColumns`);
        return;
      }
      if (e.area.diagonals !== undefined) {
        c.onlyKeys(e.area, ['diagonals'], p);
        c.oneOf(e.area.diagonals, [true], `${p}.diagonals`);
        return;
      }
      if (e.area.ring !== undefined) {
        c.onlyKeys(e.area, ['ring', 'allies'], p);
        c.int(e.area.ring, `${p}.ring`, 1, 5);
        if (isObj(e.area.allies)) checkMapGroup(c, e.area.allies, `${p}.allies`);
        else c.error(`${p}.allies`, 'debe ser un grupo');
        return;
      }
      if (e.area.closestFoes !== undefined) {
        c.onlyKeys(e.area, ['closestFoes', 'from', 'lowest'], p);
        c.int(e.area.closestFoes, `${p}.closestFoes`, 0, 5);
        if (e.area.from !== undefined) c.int(e.area.from, `${p}.from`, 1, 5);
        c.list(e.area, 'lowest', p, isCombatStat);
        return;
      }
      if (e.area.square !== undefined) {
        c.onlyKeys(e.area, ['square', 'around'], p);
        c.oneOf(e.area.square, [3, 5, 7], `${p}.square`);
        if (e.area.around !== undefined) c.oneOf(e.area.around, ['unit', 'target'], `${p}.around`);
        return;
      }
      if (e.area.line !== undefined) {
        c.onlyKeys(e.area, ['line', 'rows'], p);
        c.oneOf(e.area.line, [3, 5, 7], `${p}.line`);
        if (e.area.rows !== undefined) c.oneOf(e.area.rows, [2], `${p}.rows`);
        return;
      }
      c.onlyKeys(e.area, ['within', 'from', 'around'], p);
      c.int(e.area.within, `${p}.within`, 0, 10);
      if (e.area.from !== undefined) c.int(e.area.from, `${p}.from`, 1, 10);
      if (e.area.around !== undefined) c.oneOf(e.area.around, ['unit', 'target', 'ally'], `${p}.around`);
      break;
    }
    case 'cadenza': {
      const keys = ['within', 'beyond', 'fromTarget', 'square', 'specialArea'].filter((k) => e[k] !== undefined);
      c.onlyKeys(e, ['type', 'within', 'beyond', 'fromTarget', 'square', 'specialArea', 'times', 'again', 'foughtOnly'], path);
      if (e.foughtOnly !== undefined && (e.foughtOnly !== true || e.beyond === undefined)) c.error(`${path}.foughtOnly`, 'solo puede ser true, con beyond');
      if (e.times !== undefined) {
        c.int(e.times, `${path}.times`, 2, 3);
        if (e.within === undefined && e.beyond === undefined && e.specialArea === undefined) c.error(`${path}.times`, 'va con within, beyond o specialArea');
      }
      if (e.again !== undefined && (e.again !== true || e.times === undefined || (e.within === undefined && e.specialArea === undefined))) c.error(`${path}.again`, 'solo puede ser true, con times y within o specialArea');
      if (keys.length !== 1) c.error(path, 'lleva uno de within, beyond, fromTarget, square o specialArea');
      for (const k of keys) {
        if (k !== 'specialArea') c.int(e[k], `${path}.${k}`, 1, 10);
        else if (e[k] !== true) c.error(`${path}.${k}`, 'solo puede ser true');
      }
      break;
    }
    case 'clear-vein':
      c.onlyKeys(e, ['type'], path);
      break;
    case 'steal-bonuses':
      c.onlyKeys(e, ['type', 'within', 'sharedWith'], path);
      c.int(e.within, `${path}.within`, 0, 5);
      c.id(e, 'sharedWith', path);
      break;
  }
}

function checkMapEffect(c: Checker, e: unknown, path: string, moments: readonly unknown[]): void {
  if (!isObj(e)) return c.error(path, 'debe ser un objeto con "type"');
  if (e.type === 'cadenza' || e.type === 'steal-bonuses' || e.type === 'clear-vein') return c.error(path, `${e.type} va en un bloque after-combat`);
  if (e.type === 'shift-zone') return c.onlyKeys(e, ['type'], path);
  if (e.type === 'fewer-actions') {
    c.onlyKeys(e, ['type', 'count'], path);
    c.int(e.count, `${path}.count`, 1, 6);
    return;
  }
  if (e.type === 'divine-vein') {
    checkMapOnlyEffect(c, e, path);
    if (e.evenIfDefeated !== undefined) c.error(`${path}.evenIfDefeated`, 'solo vale después del combate');
    if (isObj(e.area) && (e.area.line !== undefined || e.area.diagonals !== undefined || e.area.around === 'target')) c.error(`${path}.area`, 'fuera del combate no hay objetivo');
    if (isObj(e.area) && e.area.around === 'ally' && moments.some((m) => !VEIN_ALLY_MOMENTS.includes(m as never))) c.error(`${path}.area`, 'around "ally" solo vale con una asistencia, el combate de un aliado o su caída');
    return;
  }
  if (e.type === 'swap-hp') {
    c.onlyKeys(e, ['type'], path);
    if (moments.some((m) => m !== 'assist')) c.error(path, 'swap-hp solo vale en una asistencia');
    return;
  }
  if (e.type === 'break-ice') {
    c.onlyKeys(e, ['type', 'rowsColumns'], path);
    c.oneOf(e.rowsColumns, [1, 3, 5], `${path}.rowsColumns`);
    return;
  }
  const targets = e.type === 'share-bonuses' ? ['from', 'to'] : ['target'];
  for (const k of targets) {
    checkMapTarget(c, e[k], `${path}.${k}`);
    if (/"ally"|"both"/.test(JSON.stringify(e[k]) ?? '') && moments.some((m) => !PAIR_MOMENTS.includes(m as never))) c.error(`${path}.${k}`, '"ally" y "both" solo valen con una asistencia o el combate de un aliado');
  }
  if ((AFTER_COMBAT_MAP_EFFECTS as readonly unknown[]).includes(e.type)) return checkMapOnlyEffect(c, e, path);
  switch (e.type) {
    case 'stat-bonus':
    case 'stat-penalty':
      c.onlyKeys(e, ['type', 'target', 'stats'], path);
      checkCombatStats(c, e.stats, `${path}.stats`);
      checkAlone(c, e.stats, `${path}.stats`);
      break;
    case 'inflict-status':
    case 'remove-status':
      c.onlyKeys(e, ['type', 'target', 'status'], path);
      c.id(e, 'status', path);
      break;
    case 'special-count':
      c.onlyKeys(e, ['type', 'target', 'change'], path);
      checkAmount(c, e.change, `${path}.change`, -9, 9);
      checkAlone(c, e.change, `${path}.change`);
      if (e.change === 0) c.error(`${path}.change`, 'no puede ser 0');
      break;
    case 'renew-uses':
      c.onlyKeys(e, ['type', 'target', 'of'], path);
      c.oneOf(e.of, ['weapon', 'special', 'style'], `${path}.of`);
      break;
    case 'damage':
    case 'heal':
      c.onlyKeys(e, ['type', 'target', 'amount', ...(e.type === 'heal' ? ['belowHalf'] : [])], path);
      checkAmount(c, e.amount, `${path}.amount`, 1, 99);
      checkAlone(c, e.amount, `${path}.amount`);
      if (e.belowHalf !== undefined) c.oneOf(e.belowHalf, [true], `${path}.belowHalf`);
      break;
    case 'heal-share':
      c.onlyKeys(e, ['type', 'target', 'percent', 'highest'], path);
      c.int(e.percent, `${path}.percent`, -100, 100);
      if (e.highest !== undefined) c.oneOf(e.highest, [true], `${path}.highest`);
      if (moments.some((m) => m !== 'assist')) c.error(path, 'heal-share solo vale en una asistencia');
      break;
    case 'raise-bonuses':
      c.onlyKeys(e, ['type', 'target', 'amount', 'max'], path);
      c.int(e.amount, `${path}.amount`, 1, 10);
      c.int(e.max, `${path}.max`, 1, 30);
      break;
    case 'resist':
      c.onlyKeys(e, ['type', 'target', 'statuses', 'stats', 'penalties'], path);
      if (e.penalties !== undefined) c.oneOf(e.penalties, [true], `${path}.penalties`);
      c.list(e, 'statuses', path, (v) => typeof v === 'string' && ID_RE.test(v));
      c.list(e, 'stats', path, isCombatStat);
      if (e.statuses === undefined && e.stats === undefined && e.penalties === undefined) c.error(path, 'lleva statuses, stats o penalties');
      break;
    case 'share-bonuses':
      c.onlyKeys(e, ['type', 'from', 'to', 'kind', 'stats', 'except'], path);
      if (e.kind !== undefined) c.oneOf(e.kind, ['penalty'], `${path}.kind`);
      c.list(e, 'except', path, (v) => typeof v === 'string' && ID_RE.test(v));
      if (e.stats !== undefined && e.stats !== true) c.error(`${path}.stats`, 'solo puede ser true (o faltar)');
      break;
    case 'penalize-highest':
      c.onlyKeys(e, ['type', 'target', 'amount', 'count'], path);
      c.int(e.amount, `${path}.amount`, 1, 20);
      if (e.count !== undefined) c.int(e.count, `${path}.count`, 2, 4);
      break;
    case 'penalties-to-bonuses':
    case 'bonuses-to-penalties':
    case 'spread-highest-bonus':
    case 'across':
      c.onlyKeys(e, ['type', 'target'], path);
      break;
    default:
      c.error(`${path}.type`, `efecto de mapa desconocido ${describe(e.type)}`);
  }
}

/** Propiedades sin más campos que `type`. */
const PLAIN_PROPERTIES: readonly unknown[] = [
  'canto-control', 'softens-canto-control', 'pass', 'unslowed', 'pathfinder', 'slow-diagonals', 'no-assists', 'no-assist-charge', 'no-start-of-turn', 'transforms', 'own-transform', 'refresher',
  'only-this-again', 'moves-first', 'counts-twice', 'snare', 'ignores-snare', 'keeps-bonuses', 'leap',
];

function checkMapProperty(c: Checker, e: unknown, path: string): void {
  if (!isObj(e)) return c.error(path, 'debe ser un objeto con "type"');
  if (PLAIN_PROPERTIES.includes(e.type)) return c.onlyKeys(e, ['type'], path);
  const ints = (keys: readonly string[], min: number, max: number) => {
    for (const k of keys) if (e[k] !== undefined) c.int(e[k], `${path}.${k}`, min, max);
  };
  const flags = (keys: readonly string[]) => {
    for (const k of keys) if (e[k] !== undefined) c.oneOf(e[k], [true], `${path}.${k}`);
  };
  switch (e.type) {
    case 'canto':
      if (e.to !== undefined) {
        c.onlyKeys(e, ['type', 'to'], path);
        if (e.to === 'origin') break;
        if (!isObj(e.to)) return c.error(`${path}.to`, 'debe ser "origin", { ally } o { square }');
        if (e.to.square !== undefined) {
          c.onlyKeys(e.to, ['square'], `${path}.to`);
          c.oneOf(e.to.square, [3, 5], `${path}.to.square`);
        } else {
          c.onlyKeys(e.to, ['ally', 'within'], `${path}.to`);
          c.int(e.to.ally, `${path}.to.ally`, 1, 9);
          if (e.to.within !== undefined) c.int(e.to.within, `${path}.to.within`, 1, 5);
        }
        break;
      }
      c.onlyKeys(e, ['type', 'spaces', 'plus', 'min', 'max'], path);
      if (e.spaces !== 'remaining' && e.spaces !== 'distance') c.int(e.spaces, `${path}.spaces`, 1, 5);
      ints(['plus', 'min', 'max'], 1, 5);
      break;
    case 'curb-canto':
      c.onlyKeys(e, ['type', 'within'], path);
      c.int(e.within, `${path}.within`, 1, 9);
      break;
    case 'canto-assist':
      c.onlyKeys(e, ['type', 'move', 'spaces', 'otherCanto'], path);
      c.oneOf(e.move, [...ASSIST_MOVES, 'sing'], `${path}.move`);
      if (e.otherCanto !== undefined) c.oneOf(e.otherCanto, [true], `${path}.otherCanto`);
      if (e.spaces !== undefined) c.int(e.spaces, `${path}.spaces`, 1, 5);
      if (e.spaces !== undefined && e.move !== 'swap') c.error(path, 'spaces solo vale con swap');
      break;
    case 'assist-move':
      c.onlyKeys(e, ['type', 'move'], path);
      c.oneOf(e.move, ASSIST_MOVES, `${path}.move`);
      break;
    case 'movement':
      c.onlyKeys(e, ['type', 'bonus'], path);
      c.oneOf(e.bonus, [1, 2], `${path}.bonus`);
      break;
    case 'gravity':
      c.onlyKeys(e, ['type', 'only'], path);
      if (e.only !== undefined) c.oneOf(e.only, ['stall'], `${path}.only`);
      break;
    case 'charge':
      c.onlyKeys(e, ['type', 'spaces', 'free'], path);
      c.int(e.spaces, `${path}.spaces`, 1, 9);
      flags(['free']);
      break;
    case 'approach':
      c.onlyKeys(e, ['type', 'foesWithin', 'fought'], path);
      c.int(e.foesWithin, `${path}.foesWithin`, 1, 16);
      flags(['fought']);
      break;
    case 'warp':
    case 'guide': {
      const group = e.type === 'warp' ? 'near' : 'who';
      c.onlyKeys(e, ['type', group, 'within', ...(e.type === 'guide' ? ['canto', 'free'] : [])], path);
      if (isObj(e[group])) checkMapGroup(c, e[group], `${path}.${group}`);
      else c.error(`${path}.${group}`, 'debe ser un grupo');
      c.int(e.within, `${path}.within`, 1, 5);
      flags(['canto', 'free']);
      break;
    }
    case 'obstruct':
      c.onlyKeys(e, ['type', 'range1', 'range2'], path);
      if (e.range1 === undefined && e.range2 === undefined) c.error(path, 'lleva range1, range2 o los dos');
      ints(['range1', 'range2'], 1, 5);
      break;
    case 'block-warps':
      c.onlyKeys(e, ['type', 'within', 'range'], path);
      c.int(e.within, `${path}.within`, 1, 9);
      if (e.range !== undefined) c.oneOf(e.range, [1, 2], `${path}.range`);
      break;
    case 'more-again':
      c.onlyKeys(e, ['type', 'status', 'times'], path);
      c.id(e, 'status', path);
      c.int(e.times, `${path}.times`, 2, 9);
      break;
    case 'lure':
      c.onlyKeys(e, ['type', 'within'], path);
      c.int(e.within, `${path}.within`, 1, 16);
      break;
    case 'immune':
      c.onlyKeys(e, ['type', 'penalties', 'statuses', 'rowsColumns'], path);
      c.list(e, 'statuses', path, (v) => typeof v === 'string' && ID_RE.test(v));
      if ((e.statuses === undefined) === (e.penalties === undefined)) c.error(path, 'lleva statuses o penalties');
      if (e.rowsColumns !== undefined) c.oneOf(e.rowsColumns, [1, 3, 5, 7], `${path}.rowsColumns`);
      flags(['penalties']);
      break;
    case 'guards-bonuses':
    case 'keeps-action':
      c.onlyKeys(e, ['type', 'within'], path);
      c.int(e.within, `${path}.within`, 0, 5);
      break;
    case 'warp-terrain':
      c.onlyKeys(e, ['type', 'has', 'reach', 'within'], path);
      c.list(e, 'has', path, (v) => WARP_SPOTS.includes(v as never), true);
      c.int(e.reach, `${path}.reach`, 1, 9);
      c.int(e.within, `${path}.within`, 0, 5);
      break;
    case 'style':
      c.onlyKeys(e, ['type', 'name', 'from', 'to', 'fromTurn', 'rest', 'usesUp', 'yields', 'ownPath', 'sharesUses', 'rowsColumns', 'still', 'alone', 'anyArmor', 'assist', 'restsIfGives'], path);
      c.string(e, 'name', path);
      if (e.restsIfGives !== undefined && !(typeof e.rest === 'number' && e.rest > 0)) c.error(`${path}.restsIfGives`, 'va con rest');
      if ((e.from === undefined) !== (e.to === undefined)) c.error(path, 'from y to van juntos');
      ints(['from', 'to', 'fromTurn', 'sharesUses'], 1, 9);
      ints(['rest'], 0, 9);
      if (e.usesUp !== undefined) c.id(e, 'usesUp', path);
      if (e.yields !== undefined) c.oneOf(e.yields, [true, 'skills'], `${path}.yields`);
      flags(['ownPath', 'still', 'alone', 'anyArmor', 'assist', 'restsIfGives']);
      if (e.rowsColumns !== undefined) c.oneOf(e.rowsColumns, [1, 3, 5, 7], `${path}.rowsColumns`);
      break;
    case 'assist-range':
      c.onlyKeys(e, ['type', 'spaces'], path);
      c.int(e.spaces, `${path}.spaces`, 1, 5);
      break;
    default:
      c.error(`${path}.type`, `propiedad de mapa desconocida ${describe(e.type)}`);
  }
}

function checkMapBlock(c: Checker, block: Obj, path: string): void {
  c.onlyKeys(block, ['when', 'at', 'assist', 'by', 'defends', 'if', 'then', 'limit'], path);
  c.list(block, 'at', path, (v) => MAP_MOMENTS.includes(v as never), true);
  const moments = Array.isArray(block.at) ? block.at : [];
  if (block.if !== undefined) checkMapCondition(c, block.if, `${path}.if`, moments.length !== 1 ? [] : moments[0] === 'after-combat' ? ['special-triggered'] : moments[0] === 'ally-fell' ? ['foe-initiates'] : []);
  if (block.assist !== undefined) {
    const p = `${path}.assist`;
    if (!isObj(block.assist)) c.error(p, 'debe ser { as?, kinds? }');
    else {
      c.onlyKeys(block.assist, ['as', 'kinds'], p);
      if (block.assist.as !== undefined) c.oneOf(block.assist.as, ['used', 'received'], `${p}.as`);
      c.list(block.assist, 'kinds', p, (v) => ASSIST_KINDS.includes(v as never));
    }
    if (moments.some((m) => m !== 'assist' && m !== 'ally-assist')) c.error(p, 'solo va con los momentos "assist" y "ally-assist"');
    if (moments.includes('ally-assist') && isObj(block.assist) && block.assist.as !== undefined) c.error(p, 'as no va con "ally-assist"');
  }
  if (block.by !== undefined) {
    if (moments.some((m) => m !== 'ally-combat' && m !== 'ally-assist' && m !== 'ally-acted')) c.error(`${path}.by`, 'solo va con los momentos "ally-combat", "ally-assist" y "ally-acted"');
    if (!Array.isArray(block.by) || block.by.length === 0) c.error(`${path}.by`, 'debe ser una lista de grupos');
    else block.by.forEach((g, i) => (isObj(g) ? checkMapGroup(c, g, `${path}.by[${i}]`) : c.error(`${path}.by[${i}]`, 'debe ser un grupo')));
  }
  if (block.defends !== undefined && (block.defends !== true || moments.some((m) => m !== 'ally-combat'))) c.error(`${path}.defends`, 'solo puede ser true, y con el momento "ally-combat"');
  if (block.limit !== undefined) {
    const p = `${path}.limit`;
    if (!isObj(block.limit)) c.error(p, 'debe ser { times, per, team? }');
    else {
      c.onlyKeys(block.limit, ['times', 'per', 'team', 'ifReached'], p);
      if (block.limit.ifReached !== undefined) c.oneOf(block.limit.ifReached, [true], `${p}.ifReached`);
      c.int(block.limit.times, `${p}.times`, 1, 9);
      c.oneOf(block.limit.per, ['turn', 'map', 'rest'], `${p}.per`);
      if (block.limit.team !== undefined) c.oneOf(block.limit.team, [true], `${p}.team`);
    }
  }
  (block.then as unknown[]).forEach((e, j) => checkMapEffect(c, e, `${path}.then[${j}]`, moments));
}

function checkEffectBlocks(c: Checker, blocks: unknown, path: string): void {
  if (!Array.isArray(blocks)) {
    c.error(path, 'debe ser una lista de bloques (puede estar vacía)');
    return;
  }
  blocks.forEach((block, i) => {
    const p = `${path}[${i}]`;
    if (!isObj(block)) {
      c.error(p, 'debe ser un objeto con when, if (opcional) y then');
      return;
    }
    if (!Array.isArray(block.then) || block.then.length === 0) {
      c.error(`${p}.then`, 'debe ser una lista no vacía de efectos');
      return;
    }
    if (block.then.some((e) => isObj(e) && e.ownerMax !== undefined) && block.aura === undefined) c.error(`${p}.then`, 'ownerMax solo vale en un aura');
    if (block.when === 'on-map') return checkMapBlock(c, block, p);
    if (block.when === 'always') {
      c.onlyKeys(block, ['when', 'if', 'then'], p);
      if (block.if !== undefined) checkMapCondition(c, block.if, `${p}.if`);
      block.then.forEach((e, j) => checkMapProperty(c, e, `${p}.then[${j}]`));
      return;
    }
    c.onlyKeys(block, ['when', 'aura', 'if', 'limit', 'teamLimit', 'times', 'afterStats', 'then'], p);
    if (block.times !== undefined && (block.times !== 2 || block.teamLimit !== true || block.limit !== 'turn')) c.error(`${p}.times`, 'solo 2, con limit "turn" y teamLimit');
    if (block.afterStats !== undefined && (block.afterStats !== true || block.when !== 'during-combat')) c.error(`${p}.afterStats`, 'solo true, y en during-combat');
    if (block.limit !== undefined) c.oneOf(block.limit, ['turn', 'rest', 'map', 'triangle'], `${p}.limit`);
    if (block.teamLimit !== undefined && (block.teamLimit !== true || block.limit === undefined || block.when !== 'during-combat')) c.error(`${p}.teamLimit`, 'solo true, con limit y en during-combat');
    if (block.aura !== undefined) checkAura(c, block.aura, `${p}.aura`);
    if (block.if !== undefined) checkCondition(c, block.if, `${p}.if`);
    if (block.when === 'during-combat') {
      if ((block.if !== undefined || block.aura !== undefined) && Array.isArray(block.then) && block.then.some((e) => isObj(e) && e.type === 'disable-support')) {
        c.error(`${p}.then`, 'disable-support va en un bloque sin condición ni aura');
      }
      if (hasOutcomeCondition(block.if)) {
        c.error(`${p}.if`, 'special-triggered, survived y attacked solo se pueden usar en bloques after-combat');
      }
      block.then.forEach((e, j) => checkCombatEffect(c, e, `${p}.then[${j}]`));
      // Se decide antes que lo demás: no puede ir mezclado con otros efectos.
      const disables = block.then.filter((e) => isObj(e) && (e.type === 'disable-ally-skills' || e.type === 'disable-statuses')).length;
      if (disables > 0 && disables < block.then.length) {
        c.error(`${p}.then`, 'disable-ally-skills y disable-statuses van en un bloque propio');
      }
    } else if (block.when === 'after-combat') {
      block.then.forEach((e, j) => checkAfterCombatEffect(c, e, `${p}.then[${j}]`));
    } else {
      c.error(`${p}.when`, `momento no válido ${describe(block.when)}; se esperaba during-combat, after-combat, on-map o always`);
    }
  });
}

// ── Skills ───────────────────────────────────────────────────────────────

const SKILL_BASE_KEYS = [
  'id',
  'name',
  'wikiPage',
  'description',
  'slot',
  'exclusive',
  'canUseWeapon',
  'canUseMove',
  'statModifiers',
  'specialCooldownChange',
  'effects',
  'savior',
  'targetAlly',
  'marks',
  'mapPart',
  'otherModes',
  'pending',
] as const;
const PASSIVE_KEYS = [...SKILL_BASE_KEYS, 'sacredSeal'];
const EMBLEM_KEYS = [...SKILL_BASE_KEYS, 'emblemUnit'];
const ASSIST_KEYS = [...SKILL_BASE_KEYS, 'assistKind'];
const WEAPON_KEYS = [...SKILL_BASE_KEYS, 'might', 'range', 'effectiveAgainst', 'refineEffects', 'refineSavior'];
const SPECIAL_KEYS = [...SKILL_BASE_KEYS, 'cooldown', 'special'];

const DAMAGE_FORMULA_FIELDS: Readonly<Record<string, readonly string[]>> = {
  'base-damage': ['from', 'percent'],
  'unit-stat': ['from', 'stat', 'percent'],
  'greatest-unit-stat': ['from', 'stats', 'percent'],
  'foe-mitigation': ['from', 'percent'],
  'missing-hp': ['from', 'percent'],
  'foe-stat': ['from', 'stat', 'percent', 'against'],
  'greatest-of-both': ['from', 'stat', 'percent'],
  flat: ['from', 'amount'],
};

/** Una fórmula de daño de un Special ofensivo (SpecialDamageFormula). */
function checkDamageFormula(c: Checker, dmg: unknown, path: string): void {
  const fields = isObj(dmg) && typeof dmg.from === 'string' ? DAMAGE_FORMULA_FIELDS[dmg.from] : undefined;
  if (!isObj(dmg) || !fields) {
    c.error(`${path}.from`, `debe ser uno de: ${Object.keys(DAMAGE_FORMULA_FIELDS).join(', ')}`);
    return;
  }
  c.onlyKeys(dmg, [...fields, 'if', 'step', 'hpAtLeast'], path);
  if (dmg.step !== undefined) checkStep(c, dmg.step, `${path}.step`);
  if (dmg.hpAtLeast !== undefined) c.int(dmg.hpAtLeast, `${path}.hpAtLeast`, 1, 100);
  if (dmg.if !== undefined) {
    checkCondition(c, dmg.if, `${path}.if`);
    if (hasOutcomeCondition(dmg.if)) c.error(`${path}.if`, 'se mira durante el combate: no puede depender de su resultado');
  }
  if (dmg.from === 'flat') {
    checkAmount(c, dmg.amount, `${path}.amount`, 1, 99);
    return;
  }
  if (dmg.from === 'unit-stat') checkAmount(c, dmg.percent, `${path}.percent`, 1, 500);
  else c.int(dmg.percent, `${path}.percent`, 1, 500);
  if (dmg.from === 'greatest-unit-stat') {
    c.list(dmg, 'stats', path, isCombatStat, true);
  }
  if (dmg.from === 'unit-stat' || dmg.from === 'foe-stat' || dmg.from === 'greatest-of-both') c.oneOf(dmg.stat, ['atk', 'spd', 'def', 'res'], `${path}.stat`);
  if (dmg.against !== undefined) {
    const against = dmg.against;
    if (!isObj(against)) {
      c.error(`${path}.against`, 'debe ser un objeto con families y percent');
      return;
    }
    c.onlyKeys(against, ['families', 'percent'], `${path}.against`);
    c.list(against, 'families', `${path}.against`, (v) => WEAPON_FAMILIES.includes(v as never), true);
    c.int(against.percent, `${path}.against.percent`, 1, 500);
  }
}

/** Comprueba el campo `special` de un Special (tipo SpecialEffect). */
function checkSpecialEffect(c: Checker, value: unknown, path: string): void {
  if (!isObj(value)) {
    c.error(path, 'es obligatorio en los Specials (qué hace y cuándo se activa)');
    return;
  }
  switch (value.trigger) {
    case 'offensive': {
      c.onlyKeys(value, ['trigger', 'damage', 'healPercent'], path);
      if (value.damage === undefined && value.healPercent === undefined) {
        c.error(path, 'un Special ofensivo necesita damage, healPercent o los dos');
      }
      if (value.healPercent !== undefined) c.int(value.healPercent, `${path}.healPercent`, 1, 100);
      if (Array.isArray(value.damage)) {
        if (value.damage.length < 2) c.error(`${path}.damage`, 'una lista de fórmulas necesita al menos 2');
        value.damage.forEach((f, i) => checkDamageFormula(c, f, `${path}.damage[${i}]`));
      } else if (value.damage !== undefined) {
        checkDamageFormula(c, value.damage, `${path}.damage`);
      }
      break;
    }
    case 'defensive':
      c.onlyKeys(value, ['trigger', 'reducePercent', 'distance', 'againstRange'], path);
      c.int(value.reducePercent, `${path}.reducePercent`, 1, 100);
      if (value.distance !== undefined) c.oneOf(value.distance, [1, 2], `${path}.distance`);
      if (value.againstRange !== undefined) {
        const other = value.againstRange;
        if (!isObj(other)) c.error(`${path}.againstRange`, 'debe ser { range, reducePercent }');
        else {
          c.onlyKeys(other, ['range', 'reducePercent'], `${path}.againstRange`);
          c.oneOf(other.range, [1, 2], `${path}.againstRange.range`);
          c.int(other.reducePercent, `${path}.againstRange.reducePercent`, 1, 100);
        }
      }
      break;
    case 'miracle':
      c.onlyKeys(value, ['trigger', 'nullifyDamage'], path);
      if (value.nullifyDamage !== undefined) c.boolean(value, 'nullifyDamage', path);
      break;
    case 'after-combat':
    case 'map':
      c.onlyKeys(value, ['trigger'], path);
      break;
    case 'before-combat':
      c.onlyKeys(value, ['trigger', 'multiplierPercent', 'area'], path);
      checkSpecialArea(c, value.area, `${path}.area`);
      c.int(value.multiplierPercent, `${path}.multiplierPercent`, 1, 500);
      break;
    default:
      c.error(`${path}.trigger`, `debe ser ${SPECIAL_TRIGGERS.join(', ')}`);
  }
}

/**
 * Ids de estados que nombran unos bloques, en cualquier nivel: condiciones
 * `has-status`, filtros de unidades cercanas y estados que se dejan al rival.
 */
export function referencedStatusIds(blocks: readonly SkillEffectBlock[]): string[] {
  const ids: string[] = [];
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) value.forEach(walk);
    else if (isObj(value)) {
      // neutralize-status nombra una clase de estado ("panic"), no un id.
      if (typeof value.status === 'string' && value.type !== 'neutralize-status') ids.push(value.status);
      if ((value.type === 'disable-statuses' || value.type === 'resist') && Array.isArray(value.statuses)) ids.push(...(value.statuses as string[]));
      if (value.type === 'share-bonuses' && Array.isArray(value.except)) ids.push(...(value.except as string[]));
      for (const key of ['lacks', 'orStatus']) if (typeof value[key] === 'string') ids.push(value[key] as string);
      if (typeof value.vein === 'string') ids.push(value.vein);
      if (typeof value.usesUp === 'string') ids.push(value.usesUp);
      Object.values(value).forEach(walk);
    }
  };
  walk(blocks);
  return ids;
}

/** Todos los bloques de una skill, también los de sus refinados. */
export function allEffectBlocks(skill: SkillData | StatusData): SkillEffectBlock[] {
  const refine = 'refineEffects' in skill ? skill.refineEffects : undefined;
  return [...skill.effects, ...(refine?.any ?? []), ...(refine?.skill1 ?? []), ...(refine?.skill2 ?? [])];
}

// ── Estados ──────────────────────────────────────────────────────────────

const STATUS_KEYS = ['id', 'name', 'wikiPage', 'kind', 'combat', 'order', 'description', 'pending', 'effects', 'savior', 'silencesAuras'] as const;

/** Valida data/statuses.json (tipo StatusData, docs/mecanicas/estados.md). */
export function validateStatuses(input: unknown): ValidationResult<StatusData> {
  const c = new Checker();
  if (!Array.isArray(input)) {
    c.error('(raíz)', 'debe ser una lista de estados');
    return c.result(input);
  }
  input.forEach((status, i) => {
    const path = `[${i}]`;
    if (!isObj(status)) {
      c.error(path, 'debe ser un objeto');
      return;
    }
    c.onlyKeys(status, STATUS_KEYS, path);
    c.id(status, 'id', path);
    c.string(status, 'name', path);
    c.string(status, 'wikiPage', path);
    c.string(status, 'description', path);
    c.oneOf(status.kind, ['bonus', 'penalty', 'vein'], `${path}.kind`);
    c.oneOf(status.combat, ['none', 'implemented', 'pending'], `${path}.combat`);
    if (status.order !== undefined) c.int(status.order, `${path}.order`, 1, 200);
    checkEffectBlocks(c, status.effects, `${path}.effects`);
    if (status.savior !== undefined) checkSavior(c, status.savior, `${path}.savior`);
    if (status.silencesAuras !== undefined) c.oneOf(status.silencesAuras, [true], `${path}.silencesAuras`);
    const effects = Array.isArray(status.effects) ? status.effects : [];
    if (status.combat === 'pending') c.string(status, 'pending', path);
    else if (status.pending !== undefined) c.error(`${path}.pending`, 'solo va con combat "pending"');
    if (status.combat === 'implemented' && effects.length === 0) {
      c.error(`${path}.effects`, 'un estado implementado necesita al menos un bloque de efectos');
    }
    if (status.combat === 'none' && effects.some((b) => isObj(b) && b.when !== 'on-map' && b.when !== 'always')) {
      c.error(`${path}.effects`, 'un estado sin efecto en combate solo lleva bloques de mapa');
    }
  });
  c.uniqueField(input, 'id', 'id');
  c.uniqueField(input, 'name', 'name');
  return c.result(input);
}

/**
 * @param allowedSlots ranuras permitidas en este archivo (p. ej. solo "weapon"
 *   en weapons.json). Por defecto, cualquiera.
 */
export function validateSkills(
  input: unknown,
  allowedSlots: readonly SkillSlot[] = SKILL_SLOTS,
): ValidationResult<SkillData> {
  const c = new Checker();
  if (!Array.isArray(input)) {
    c.error('(raíz)', 'debe ser una lista de skills');
    return c.result(input);
  }
  input.forEach((skill, i) => {
    const path = `[${i}]`;
    if (!isObj(skill)) {
      c.error(path, 'debe ser un objeto');
      return;
    }
    c.oneOf(skill.slot, allowedSlots, `${path}.slot`);
    const slot = skill.slot;
    const keysBySlot: Readonly<Record<string, readonly string[]>> = {
      weapon: WEAPON_KEYS,
      special: SPECIAL_KEYS,
      assist: ASSIST_KEYS,
      emblem: EMBLEM_KEYS,
    };
    c.onlyKeys(skill, keysBySlot[String(slot)] ?? PASSIVE_KEYS, path);
    for (const k of ['mapPart', 'otherModes', 'pending'] as const) if (skill[k] !== undefined) c.string(skill, k, path);
    if (slot === 'assist' && Array.isArray(skill.assistKind)) c.list(skill, 'assistKind', path, (v) => ASSIST_KINDS.includes(v as never), true);
    else if (slot === 'assist') c.oneOf(skill.assistKind, ASSIST_KINDS, `${path}.assistKind`);
    if (slot === 'emblem') c.id(skill, 'emblemUnit', path);
    if (skill.refineEffects !== undefined) {
      const refine = skill.refineEffects;
      if (!isObj(refine) || Object.keys(refine).length === 0) c.error(`${path}.refineEffects`, 'debe tener any, skill1 o skill2');
      else {
        c.onlyKeys(refine, ['any', 'skill1', 'skill2'], `${path}.refineEffects`);
        for (const [k, blocks] of Object.entries(refine)) checkEffectBlocks(c, blocks, `${path}.refineEffects.${k}`);
      }
    }
    if (skill.sacredSeal !== undefined) {
      c.boolean(skill, 'sacredSeal', path);
      if (slot !== 'a' && slot !== 'b' && slot !== 'c') {
        c.error(`${path}.sacredSeal`, 'solo las skills A, B o C pueden ser también Sacred Seal');
      }
    }
    c.id(skill, 'id', path);
    c.string(skill, 'name', path);
    c.string(skill, 'wikiPage', path);
    c.boolean(skill, 'exclusive', path);
    c.list(skill, 'canUseWeapon', path, isWeaponTypeId, slot === 'weapon');
    c.list(skill, 'canUseMove', path, (v) => MOVE_TYPES.includes(v as never));
    if (skill.statModifiers !== undefined) {
      c.stats(skill.statModifiers, `${path}.statModifiers`, -99, 99, true);
    }
    checkEffectBlocks(c, skill.effects, `${path}.effects`);
    if (skill.description !== undefined) c.string(skill, 'description', path);
    for (const k of ['savior', 'refineSavior'] as const) if (skill[k] !== undefined) checkSavior(c, skill[k], `${path}.${k}`, k === 'refineSavior');
    if (skill.targetAlly !== undefined) c.oneOf(skill.targetAlly, STAT_KEYS, `${path}.targetAlly`);
    if (skill.marks !== undefined) c.oneOf(skill.marks, ALLY_MARKS, `${path}.marks`);
    if (skill.specialCooldownChange !== undefined) {
      c.int(skill.specialCooldownChange, `${path}.specialCooldownChange`, -3, 3);
      if (slot === 'special') c.error(`${path}.specialCooldownChange`, 'no va en un Special (usa cooldown)');
    }
    if (slot === 'weapon') {
      c.int(skill.might, `${path}.might`, 0, 99);
      // Como en la wiki, los statModifiers de un arma incluyen su poder en atk.
      const mods = skill.statModifiers;
      if (!isObj(mods)) {
        c.error(`${path}.statModifiers`, 'es obligatorio en las armas (incluye el poder en atk)');
      } else if (typeof mods.atk !== 'number' || typeof skill.might !== 'number' || mods.atk < skill.might) {
        c.error(`${path}.statModifiers.atk`, 'debe incluir el poder del arma (atk ≥ might)');
      }
      c.oneOf(skill.range, [1, 2], `${path}.range`);
      c.list(skill, 'effectiveAgainst', path, (v) => EFFECTIVENESS_TARGETS.includes(v as string));
    }
    if (slot === 'special') {
      c.int(skill.cooldown, `${path}.cooldown`, 1, 9);
      checkSpecialEffect(c, skill.special, `${path}.special`);
    }
  });
  c.uniqueField(input, 'id', 'id');
  return c.result(input);
}

// ── Botones Duo y Harmonized ─────────────────────────────────────────────

/** Valida data/buttons.json (tipo ButtonData). */
export function validateButtons(input: unknown): ValidationResult<ButtonData> {
  const c = new Checker();
  if (!Array.isArray(input)) {
    c.error('(raíz)', 'debe ser una lista de botones');
    return c.result(input);
  }
  input.forEach((button, i) => {
    const path = `[${i}]`;
    if (!isObj(button)) return c.error(path, 'debe ser un objeto');
    c.onlyKeys(button, ['unitId', 'description', 'recharge', 'if', 'effects'], path);
    c.id(button, 'unitId', path);
    c.string(button, 'description', path);
    if (button.recharge !== undefined) c.oneOf(button.recharge, ['odd-turns', 'every-third-turn'], `${path}.recharge`);
    if (button.if !== undefined) checkMapCondition(c, button.if, `${path}.if`);
    checkEffectBlocks(c, button.effects, `${path}.effects`);
    if (Array.isArray(button.effects)) {
      button.effects.forEach((b, j) => {
        if (!isObj(b) || b.when !== 'on-map' || !Array.isArray(b.at) || b.at.some((m) => m !== 'button')) c.error(`${path}.effects[${j}]`, 'solo lleva bloques del momento "button"');
      });
    }
  });
  c.uniqueField(input, 'unitId', 'unitId');
  return c.result(input);
}
