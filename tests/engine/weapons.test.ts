import { describe, expect, it } from 'vitest';
import catalogWeapons from '../../data/catalog/skills/weapons.json';
import { WEAPON_TYPES, isWeaponTypeId, weaponRange, weaponTypeInfo } from '../../src/engine/weapons';

describe('tipos de arma', () => {
  it('hay 24 tipos, sin repetidos', () => {
    expect(WEAPON_TYPES).toHaveLength(24);
    expect(new Set(WEAPON_TYPES.map((w) => w.id)).size).toBe(24);
  });

  it('espadas, lanzas y hachas solo existen en su color; el bastón solo incoloro', () => {
    const families = (family: string) => WEAPON_TYPES.filter((w) => w.family === family).map((w) => w.id);
    expect(families('sword')).toEqual(['red-sword']);
    expect(families('lance')).toEqual(['blue-lance']);
    expect(families('axe')).toEqual(['green-axe']);
    expect(families('staff')).toEqual(['colorless-staff']);
    for (const f of ['tome', 'bow', 'dagger', 'breath', 'beast']) {
      expect(families(f)).toHaveLength(4);
    }
  });

  // Fuente: categorías "Physical weapons" y "Magical weapons" de la wiki.
  it.each([
    ['red-sword', 'physical'],
    ['blue-lance', 'physical'],
    ['green-axe', 'physical'],
    ['colorless-bow', 'physical'],
    ['red-dagger', 'physical'],
    ['green-beast', 'physical'],
    ['red-tome', 'magical'],
    ['colorless-tome', 'magical'],
    ['blue-breath', 'magical'],
    ['colorless-staff', 'magical'],
  ] as const)('%s hace daño %s', (id, damage) => {
    expect(weaponTypeInfo(id).damage).toBe(damage);
  });

  it('el nombre de la wiki coincide con el formato del campo WeaponType', () => {
    expect(weaponTypeInfo('red-sword').wikiName).toBe('Red Sword');
    expect(weaponTypeInfo('colorless-staff').wikiName).toBe('Colorless Staff');
    expect(weaponTypeInfo('green-breath').wikiName).toBe('Green Breath');
  });

  it('reconoce ids válidos y rechaza los inexistentes', () => {
    expect(isWeaponTypeId('blue-tome')).toBe(true);
    expect(isWeaponTypeId('red-lance')).toBe(false);
    expect(isWeaponTypeId('sword')).toBe(false);
    expect(isWeaponTypeId(42)).toBe(false);
  });

  it('el alcance sale de la familia: coincide con todas las armas del catálogo', () => {
    const wrong = (catalogWeapons as { id: string; range?: number; canUseWeapon?: string[] | null }[]).flatMap((w) =>
      (w.canUseWeapon ?? []).filter((id) => isWeaponTypeId(id) && w.range !== undefined && weaponRange(id) !== w.range).map((id) => `${w.id} (${id}): ${w.range}`),
    );
    expect(wrong).toEqual([]);
  });
});
