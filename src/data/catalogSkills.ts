/**
 * Skills del catálogo como skills "solo stats": lo que se sabe de ellas por
 * datos (poder, alcance, stats, cooldown y eficacia), sin sus efectos. Sirven
 * para que la calculadora pueda equipar cualquier skill del juego aunque su
 * efecto aún no esté implementado; la interfaz avisa de ello.
 */
import type { CatalogDescriptions, CatalogSkill } from './catalog';
import type {
  EffectivenessTarget,
  PassiveSkillData,
  SkillEffectBlock,
  WeaponRange,
  WeaponSkillData,
} from '../engine/types';

/**
 * Eficacias del catálogo (texto de la wiki) que el motor entiende. "dragon" y
 * "dragonstone" son las unidades de aliento (breath): el texto de esas armas
 * dice lo mismo. "magic" son los tomos (página "Magic") y "melee", las
 * espadas, lanzas y hachas (texto de Feather Sword). Si aparece otra, se
 * ignora y se avisa.
 */
const EFFECTIVENESS: Readonly<Record<string, readonly EffectivenessTarget[]>> = {
  infantry: ['infantry'],
  armored: ['armored'],
  cavalry: ['cavalry'],
  flying: ['flying'],
  beast: ['beast'],
  dragon: ['breath'],
  dragonstone: ['breath'],
  magic: ['tome'],
  melee: ['sword', 'lance', 'axe'],
  'colorless bow': ['colorless-bow'],
};

export interface CatalogWeaponResult {
  readonly skill: WeaponSkillData;
  /** Eficacias del catálogo que el motor no entiende (se ignoran). */
  readonly ignoredEffectiveness: readonly string[];
}

/** Clave de la descripción propia de una skill o de uno de sus refinados. */
export function descriptionKey(id: string, refinePath: string | null): string {
  return refinePath ? `${id}#${refinePath}` : id;
}

/**
 * Descripción propia de una skill o de un refinado. Un refinado sin
 * descripción propia tiene en la wiki el mismo texto que el arma.
 */
export function describe(descriptions: CatalogDescriptions, id: string, refinePath: string | null): string | undefined {
  return descriptions.get(descriptionKey(id, refinePath)) ?? descriptions.get(id);
}

/** Lo que cambia un refinado respecto al arma (o el arma tal cual si no hay refinado). */
function refined(c: CatalogSkill, refinePath: string | null) {
  if (refinePath === null) return c;
  const r = c.refines?.find((x) => x.path === refinePath);
  if (!r) throw new Error(`${c.name} no tiene el refinado "${refinePath}"`);
  return {
    might: r.might ?? c.might,
    statModifiers: r.statModifiers ?? c.statModifiers,
    specialCooldownChange: r.specialCooldownChange ?? c.specialCooldownChange,
    effectiveAgainst: r.effectiveAgainst ?? c.effectiveAgainst,
  };
}

/** La efectividad como la escribe la wiki, en los tipos del motor. */
function effectiveness(against: readonly string[] = []) {
  const effective: EffectivenessTarget[] = [];
  const ignored: string[] = [];
  for (const e of against) {
    const targets = EFFECTIVENESS[e];
    if (targets) effective.push(...targets.filter((t) => !effective.includes(t)));
    else ignored.push(e);
  }
  return { effective, ignored };
}

/** Arma del catálogo, con o sin refinado, sin sus efectos. */
export function weaponFromCatalog(c: CatalogSkill, refinePath: string | null): CatalogWeaponResult {
  if (c.category !== 'weapon') throw new Error(`${c.id} no es un arma`);
  const range = c.range;
  if (range !== 1 && range !== 2) throw new Error(`${c.id}: alcance no válido (${range})`);
  const { might, statModifiers, specialCooldownChange, effectiveAgainst } = refined(c, refinePath);
  const { effective, ignored } = effectiveness(effectiveAgainst);
  const skill: WeaponSkillData = {
    id: descriptionKey(c.id, refinePath),
    name: c.name,
    wikiPage: c.wikiPage,
    slot: 'weapon',
    exclusive: c.exclusive,
    ...(c.canUseWeapon ? { canUseWeapon: c.canUseWeapon } : {}),
    ...(c.canUseMove ? { canUseMove: c.canUseMove } : {}),
    might: might ?? 0,
    range: range as WeaponRange,
    statModifiers: statModifiers ?? {},
    ...(specialCooldownChange ? { specialCooldownChange } : {}),
    ...(effective.length > 0 ? { effectiveAgainst: effective } : {}),
    effects: [],
  };
  return { skill, ignoredEffectiveness: ignored };
}

/**
 * Skill A, B, C, X, sello o Captain Skill del catálogo, sin sus efectos. Si la wiki deja en
 * blanco con qué armas se puede usar (`null`), no se restringe.
 */
export function passiveFromCatalog(c: CatalogSkill): PassiveSkillData {
  const slot = c.category;
  if (slot === 'weapon' || slot === 'assist' || slot === 'special') throw new Error(`${c.id} no es una skill A, B, C, X, un sello ni una Captain Skill`);
  return {
    id: c.id,
    name: c.name,
    wikiPage: c.wikiPage,
    slot,
    exclusive: c.exclusive,
    ...(c.canUseWeapon ? { canUseWeapon: c.canUseWeapon } : {}),
    ...(c.canUseMove ? { canUseMove: c.canUseMove } : {}),
    ...(c.statModifiers ? { statModifiers: c.statModifiers } : {}),
    ...(c.specialCooldownChange ? { specialCooldownChange: c.specialCooldownChange } : {}),
    effects: [],
  };
}

/**
 * Un arma implementada con un refinado. Si el refinado no cambia el texto del
 * arma (no tiene descripción propia), valen sus efectos; si lo cambia, los de
 * `refineEffects`: `any` en cualquier refinado, más `skill1` o `skill2` en los
 * de efecto. Sin esos datos devuelve null: hay que tratarla como arma del
 * catálogo sin efectos.
 */
export function refineImplementedWeapon(
  weapon: WeaponSkillData,
  c: CatalogSkill,
  refinePath: string,
  descriptions: CatalogDescriptions,
): WeaponSkillData | null {
  const effects = refinedEffects(weapon, refinePath, descriptions.has(descriptionKey(c.id, refinePath)));
  if (!effects) return null;
  const { might, statModifiers } = refined(c, refinePath);
  // Unas pocas armas solo aceleran el Special o son efectivas al refinarlas (Light Brand, Binding Blade).
  const own = c.refines?.find((x) => x.path === refinePath);
  const { refineSavior, ...base } = weapon;
  const { any: always, ...changed } = refineSavior ?? {};
  const savior = refineSavior && (always || refinePath.startsWith('skill1')) ? changed : base.savior;
  return {
    ...base,
    id: descriptionKey(c.id, refinePath),
    might: might ?? weapon.might,
    statModifiers: statModifiers ?? weapon.statModifiers,
    ...(own?.specialCooldownChange === undefined ? {} : { specialCooldownChange: own.specialCooldownChange }),
    ...(own?.effectiveAgainst ? { effectiveAgainst: effectiveness(own.effectiveAgainst).effective } : {}),
    effects,
    ...(savior ? { savior } : {}),
  };
}

function refinedEffects(weapon: WeaponSkillData, refinePath: string, ownText: boolean): readonly SkillEffectBlock[] | null {
  const path = /^skill[12]/.exec(refinePath)?.[0] as 'skill1' | 'skill2' | undefined;
  const { any, skill1, skill2 } = weapon.refineEffects ?? {};
  const base = any ?? weapon.effects;
  if (path) {
    const own = path === 'skill1' ? skill1 : skill2;
    if (own) return [...base, ...own];
  } else if (any) return any;
  return ownText ? null : base;
}

/**
 * La descripción solo dice cosas que el catálogo ya tiene como datos (poder,
 * alcance, cooldown −1, eficacia): la skill "solo stats" es completa.
 */
export function effectFullyInData(description: string | undefined): boolean {
  if (description === undefined) return true;
  return /^(Sin efecto propio: solo da su poder y su alcance\.|Cooldown del Special −1\.|Efectiva contra (acorazados|jinetes|voladores|acorazados y jinetes)\.| )+$/.test(description);
}

