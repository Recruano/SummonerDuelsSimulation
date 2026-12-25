/**
 * Catálogo de todas las skills del juego (data/catalog/): datos de la base de
 * datos de la wiki y descripciones propias en español. Es solo información: el
 * motor únicamente ejecuta las skills de data/skills/, que tienen sus efectos
 * escritos como datos. Una skill del catálogo pasa a data/skills/ cuando se
 * implementa y se prueba.
 *
 * No se importa desde index.ts: son archivos grandes y la interfaz los cargará
 * solo cuando los necesite (loadCatalog, con import dinámico).
 */
import { isWeaponTypeId } from '../engine/weapons';
import { ASSIST_KINDS, MOVE_TYPES, STAT_KEYS } from '../engine/types';
import type { AssistKind, MoveType, Stats, WeaponTypeId } from '../engine/types';

export const CATALOG_CATEGORIES = ['weapon', 'assist', 'special', 'a', 'b', 'c', 'seal', 'x', 'captain'] as const;
export type CatalogCategory = (typeof CATALOG_CATEGORIES)[number];

/** Archivo de data/catalog/skills/ (y de data/catalog/descriptions/) de cada categoría. */
export const CATALOG_FILES: Readonly<Record<CatalogCategory, string>> = {
  weapon: 'weapons',
  assist: 'assists',
  special: 'specials',
  a: 'a',
  b: 'b',
  c: 'c',
  seal: 'seals',
  x: 'x',
  captain: 'captain',
};

export interface CatalogRefine {
  /** Ruta de refinado de la wiki: atk, spd, def, res, skill1 (efecto), skill2… */
  readonly path: string;
  /** Solo si cambia respecto al arma sin refinar. */
  readonly might?: number;
  readonly statModifiers?: Partial<Stats>;
  readonly specialCooldownChange?: number;
  readonly effectiveAgainst?: readonly string[];
}

export interface CatalogSkill {
  readonly id: string;
  readonly name: string;
  readonly wikiPage: string;
  readonly category: CatalogCategory;
  readonly exclusive: boolean;
  /**
   * Solo las exclusivas: ids de las unidades que la llevan en el juego. Vacía si solo la usan
   * enemigos o Kiran. La rellena scripts/wiki/apply-extras.mjs.
   */
  readonly owners?: readonly string[];
  /**
   * Sin el campo: cualquier arma. `null`: la tabla de la wiki lo deja en blanco
   * y falta leerlo en la página (scripts/wiki/apply-extras.mjs lo rellena).
   */
  readonly canUseWeapon?: readonly WeaponTypeId[] | null;
  /** Sin el campo: cualquier tipo de movimiento. */
  readonly canUseMove?: readonly MoveType[];
  readonly might?: number;
  readonly range?: number;
  /** Solo asistencias: su clase (dos si es de las dos). */
  readonly assistKind?: AssistKind | readonly AssistKind[];
  /** Skill A, B o C que existe también como Sacred Seal. */
  readonly sacredSeal?: boolean;
  /** Solo Specials. */
  readonly cooldown?: number;
  /** Armas y skills que cambian el cooldown del Special (p. ej. −1). */
  readonly specialCooldownChange?: number;
  readonly statModifiers?: Partial<Stats>;
  /** Tal como lo escribe la wiki: flying, armored, cavalry, dragon, beast… */
  readonly effectiveAgainst?: readonly string[];
  readonly refines?: readonly CatalogRefine[];
}

/**
 * Descripciones propias por clave: el id de la skill, o `id#ruta` para un
 * refinado (p. ej. "folkvangr#skill1").
 */
export type CatalogDescriptions = ReadonlyMap<string, string>;

const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SKILL_KEYS = new Set([
  'id', 'name', 'wikiPage', 'category', 'exclusive', 'canUseWeapon', 'canUseMove', 'might', 'range', 'cooldown',
  'specialCooldownChange', 'statModifiers', 'effectiveAgainst', 'refines', 'sacredSeal', 'assistKind',
  'owners',
]);
const REFINE_KEYS = new Set(['path', 'might', 'statModifiers', 'specialCooldownChange', 'effectiveAgainst']);

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => Number.isInteger(v);

function statProblems(value: unknown, path: string): string[] {
  if (value === undefined) return [];
  if (!isObj(value)) return [`${path}: debe ser un objeto de stats`];
  return Object.entries(value).flatMap(([k, v]) =>
    (STAT_KEYS as readonly string[]).includes(k) && isInt(v) && v !== 0 ? [] : [`${path}.${k}: stat o valor no válido`],
  );
}

function skillProblems(skill: unknown, category: CatalogCategory, path: string): string[] {
  if (!isObj(skill)) return [`${path}: debe ser un objeto`];
  const p: string[] = [];
  for (const key of Object.keys(skill)) if (!SKILL_KEYS.has(key)) p.push(`${path}.${key}: campo desconocido`);
  if (typeof skill.id !== 'string' || !ID_RE.test(skill.id)) p.push(`${path}.id: debe estar en kebab-case`);
  for (const key of ['name', 'wikiPage'] as const) {
    if (typeof skill[key] !== 'string' || skill[key] === '') p.push(`${path}.${key}: debe ser un texto no vacío`);
  }
  if (skill.category !== category) p.push(`${path}.category: debe ser "${category}" en este archivo`);
  if (typeof skill.exclusive !== 'boolean') p.push(`${path}.exclusive: debe ser booleano`);
  const owners = skill.owners;
  if (owners !== undefined && !(skill.exclusive === true && Array.isArray(owners) && owners.every((id) => typeof id === 'string' && ID_RE.test(id)) && new Set(owners).size === owners.length)) {
    p.push(`${path}.owners: ids de unidades sin repetir, y solo en skills exclusivas`);
  }
  if (skill.sacredSeal !== undefined && (skill.sacredSeal !== true || !['a', 'b', 'c'].includes(category))) {
    p.push(`${path}.sacredSeal: solo true, y solo en skills A, B o C`);
  }
  const kinds = skill.assistKind;
  if (category === 'assist' ? ![kinds].flat().every((k) => (ASSIST_KINDS as readonly unknown[]).includes(k)) : kinds !== undefined) {
    p.push(`${path}.assistKind: en las asistencias (y solo en ellas), ${ASSIST_KINDS.join(', ')}`);
  }
  const weapons = skill.canUseWeapon;
  if (weapons !== undefined && weapons !== null && !(Array.isArray(weapons) && weapons.length > 0 && weapons.every(isWeaponTypeId))) {
    p.push(`${path}.canUseWeapon: lista de tipos de arma no válida`);
  }
  const moves = skill.canUseMove;
  if (moves !== undefined && !(Array.isArray(moves) && moves.length > 0 && moves.every((m) => (MOVE_TYPES as readonly unknown[]).includes(m)))) {
    p.push(`${path}.canUseMove: lista de movimientos no válida`);
  }
  for (const key of ['might', 'range', 'cooldown', 'specialCooldownChange'] as const) {
    if (skill[key] !== undefined && !isInt(skill[key])) p.push(`${path}.${key}: debe ser un entero`);
  }
  if (skill.cooldown !== undefined && category !== 'special') p.push(`${path}.cooldown: solo para Specials`);
  p.push(...statProblems(skill.statModifiers, `${path}.statModifiers`));
  const eff = skill.effectiveAgainst;
  if (eff !== undefined && !(Array.isArray(eff) && eff.every((e) => typeof e === 'string' && e !== ''))) {
    p.push(`${path}.effectiveAgainst: lista de textos no válida`);
  }
  if (skill.refines !== undefined) {
    if (category !== 'weapon' || !Array.isArray(skill.refines)) {
      p.push(`${path}.refines: solo armas, como lista`);
    } else {
      skill.refines.forEach((r, i) => {
        const rp = `${path}.refines[${i}]`;
        if (!isObj(r)) return p.push(`${rp}: debe ser un objeto`);
        for (const key of Object.keys(r)) if (!REFINE_KEYS.has(key)) p.push(`${rp}.${key}: campo desconocido`);
        if (typeof r.path !== 'string' || !/^[a-z0-9]+$/.test(r.path)) p.push(`${rp}.path: no válida`);
        for (const key of ['might', 'specialCooldownChange'] as const) if (r[key] !== undefined && !isInt(r[key])) p.push(`${rp}.${key}: debe ser un entero`);
        const against = r.effectiveAgainst;
        if (against !== undefined && !(Array.isArray(against) && against.length > 0 && against.every((e) => typeof e === 'string' && e !== ''))) p.push(`${rp}.effectiveAgainst: lista de textos no válida`);
        p.push(...statProblems(r.statModifiers, `${rp}.statModifiers`));
      });
    }
  }
  return p;
}

export interface CatalogValidation {
  readonly problems: readonly string[];
  readonly skills: readonly CatalogSkill[];
  readonly descriptions: CatalogDescriptions;
}

/**
 * Valida los archivos del catálogo. `skillFiles` y `descriptionFiles` van por
 * categoría; las descripciones de una categoría solo pueden nombrar skills de
 * esa categoría (o sus refinados).
 */
export function validateCatalog(
  skillFiles: Readonly<Record<CatalogCategory, unknown>>,
  descriptionFiles: Readonly<Partial<Record<CatalogCategory, unknown>>>,
): CatalogValidation {
  const problems: string[] = [];
  const skills: CatalogSkill[] = [];
  const keysByCategory = new Map<CatalogCategory, Set<string>>();
  const ids = new Set<string>();
  for (const category of CATALOG_CATEGORIES) {
    const file = `catalog/skills/${CATALOG_FILES[category]}.json`;
    const list = skillFiles[category];
    const keys = new Set<string>();
    keysByCategory.set(category, keys);
    if (!Array.isArray(list)) {
      problems.push(`${file}: debe ser una lista`);
      continue;
    }
    list.forEach((skill, i) => {
      const found = skillProblems(skill, category, `${file}[${i}]`);
      problems.push(...found);
      if (found.length > 0) return;
      const s = skill as CatalogSkill;
      if (ids.has(s.id)) problems.push(`${file}[${i}].id: repetido (${s.id})`);
      ids.add(s.id);
      keys.add(s.id);
      for (const r of s.refines ?? []) keys.add(`${s.id}#${r.path}`);
      skills.push(s);
    });
  }
  const descriptions = new Map<string, string>();
  for (const category of CATALOG_CATEGORIES) {
    const texts = descriptionFiles[category];
    if (texts === undefined) continue;
    const file = `catalog/descriptions/${CATALOG_FILES[category]}.json`;
    if (!isObj(texts)) {
      problems.push(`${file}: debe ser un objeto { clave: texto }`);
      continue;
    }
    for (const [key, text] of Object.entries(texts)) {
      if (!keysByCategory.get(category)!.has(key)) problems.push(`${file}: "${key}" no es una skill de esta categoría`);
      else if (typeof text !== 'string' || text.trim() === '') problems.push(`${file}: "${key}" debe ser un texto no vacío`);
      else descriptions.set(key, text);
    }
  }
  return { problems, skills, descriptions };
}

/**
 * Carga el catálogo completo. Import dinámico: en la web, estos archivos se
 * descargan aparte y solo cuando se piden.
 */
export async function loadCatalog(): Promise<{ skills: readonly CatalogSkill[]; descriptions: CatalogDescriptions }> {
  const skillFiles: Record<CatalogCategory, unknown> = {
    weapon: (await import('../../data/catalog/skills/weapons.json')).default,
    assist: (await import('../../data/catalog/skills/assists.json')).default,
    special: (await import('../../data/catalog/skills/specials.json')).default,
    a: (await import('../../data/catalog/skills/a.json')).default,
    b: (await import('../../data/catalog/skills/b.json')).default,
    c: (await import('../../data/catalog/skills/c.json')).default,
    seal: (await import('../../data/catalog/skills/seals.json')).default,
    x: (await import('../../data/catalog/skills/x.json')).default,
    captain: (await import('../../data/catalog/skills/captain.json')).default,
  };
  const descriptionFiles: Record<CatalogCategory, unknown> = {
    weapon: (await import('../../data/catalog/descriptions/weapons.json')).default,
    assist: (await import('../../data/catalog/descriptions/assists.json')).default,
    special: (await import('../../data/catalog/descriptions/specials.json')).default,
    a: (await import('../../data/catalog/descriptions/a.json')).default,
    b: (await import('../../data/catalog/descriptions/b.json')).default,
    c: (await import('../../data/catalog/descriptions/c.json')).default,
    seal: (await import('../../data/catalog/descriptions/seals.json')).default,
    x: (await import('../../data/catalog/descriptions/x.json')).default,
    captain: (await import('../../data/catalog/descriptions/captain.json')).default,
  };
  const { problems, skills, descriptions } = validateCatalog(skillFiles, descriptionFiles);
  if (problems.length > 0) throw new Error(`Catálogo no válido:\n${problems.slice(0, 50).join('\n')}`);
  return { skills, descriptions };
}
