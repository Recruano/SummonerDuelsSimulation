import type { Color, DamageType, EffectivenessTarget, MoveType, WeaponFamily, WeaponRange, WeaponTypeId } from './types';

export interface WeaponTypeInfo {
  readonly id: WeaponTypeId;
  readonly color: Color;
  readonly family: WeaponFamily;
  /** Físico → se defiende con Def; mágico → con Res. */
  readonly damage: DamageType;
  /** Nombre del tipo de arma en la base de datos de la wiki (campo WeaponType). */
  readonly wikiName: string;
}

/**
 * Daño físico o mágico por familia de arma.
 * Fuente: categorías "Physical weapons" (espadas, lanzas, hachas, arcos, dagas,
 * bestias) y "Magical weapons" (tomos, alientos de dragón, bastones) de la wiki.
 */
const DAMAGE_BY_FAMILY: Readonly<Record<WeaponFamily, DamageType>> = {
  sword: 'physical',
  lance: 'physical',
  axe: 'physical',
  bow: 'physical',
  dagger: 'physical',
  beast: 'physical',
  tome: 'magical',
  breath: 'magical',
  staff: 'magical',
};

const FAMILY_WIKI_NAME: Readonly<Record<WeaponFamily, string>> = {
  sword: 'Sword',
  lance: 'Lance',
  axe: 'Axe',
  tome: 'Tome',
  bow: 'Bow',
  dagger: 'Dagger',
  staff: 'Staff',
  breath: 'Breath',
  beast: 'Beast',
};

const COLOR_WIKI_NAME: Readonly<Record<Color, string>> = {
  red: 'Red',
  blue: 'Blue',
  green: 'Green',
  colorless: 'Colorless',
};

function info(color: Color, family: WeaponFamily): WeaponTypeInfo {
  return {
    id: `${color}-${family}` as WeaponTypeId,
    color,
    family,
    damage: DAMAGE_BY_FAMILY[family],
    wikiName: `${COLOR_WIKI_NAME[color]} ${FAMILY_WIKI_NAME[family]}`,
  };
}

const ALL_COLORS: readonly Color[] = ['red', 'blue', 'green', 'colorless'];

/** Los 24 tipos de arma que existen en el juego (lista de la wiki). */
export const WEAPON_TYPES: readonly WeaponTypeInfo[] = [
  info('red', 'sword'),
  info('blue', 'lance'),
  info('green', 'axe'),
  ...ALL_COLORS.map((c) => info(c, 'tome')),
  info('colorless', 'staff'),
  ...ALL_COLORS.map((c) => info(c, 'bow')),
  ...ALL_COLORS.map((c) => info(c, 'dagger')),
  ...ALL_COLORS.map((c) => info(c, 'breath')),
  ...ALL_COLORS.map((c) => info(c, 'beast')),
];

const BY_ID: ReadonlyMap<string, WeaponTypeInfo> = new Map(WEAPON_TYPES.map((w) => [w.id, w]));

export function isWeaponTypeId(value: unknown): value is WeaponTypeId {
  return typeof value === 'string' && BY_ID.has(value);
}

export function weaponTypeInfo(id: WeaponTypeId): WeaponTypeInfo {
  const found = BY_ID.get(id);
  if (!found) throw new Error(`Tipo de arma desconocido: ${id}`);
  return found;
}

/** Alcance de cada familia de arma: 2 en tomos, arcos, dagas y bastones; 1 en las demás. */
export function weaponRange(id: WeaponTypeId): WeaponRange {
  const { family } = weaponTypeInfo(id);
  return family === 'tome' || family === 'bow' || family === 'dagger' || family === 'staff' ? 2 : 1;
}

/** Stat con el que se defiende quien recibe un golpe de este tipo de arma. */
export function mitigatingStat(attackerWeapon: WeaponTypeId): 'def' | 'res' {
  return weaponTypeInfo(attackerWeapon).damage === 'physical' ? 'def' : 'res';
}

/**
 * Efectividad: si el arma es efectiva contra el tipo de movimiento o la familia
 * de arma del defensor. Ser efectiva por las dos cosas no suma más.
 * Lo que anula la efectividad (Fire Emblem, Iote's Shield) se quita antes de
 * la lista de tipos (battle.ts).
 */
export function isEffectiveAgainst(
  targets: readonly EffectivenessTarget[] | undefined,
  defenderMove: MoveType,
  defenderWeapon: WeaponTypeId,
): boolean {
  if (!targets) return false;
  return (
    targets.includes(defenderMove) ||
    targets.includes(weaponTypeInfo(defenderWeapon).family) ||
    (defenderWeapon === 'colorless-bow' && targets.includes('colorless-bow'))
  );
}
