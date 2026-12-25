import type { UnitData } from '../../engine';
import type { SearchOption } from './SearchSelect';

/** Todas las unidades, por nombre, para el selector con búsqueda. */
export function unitSearchOptions(units: readonly UnitData[]): SearchOption[] {
  return [...units]
    .sort((a, b) => a.name.localeCompare(b.name, 'en') || a.title.localeCompare(b.title, 'en'))
    .map((u) => ({ value: u.id, label: `${u.name}: ${u.title}`, keywords: u.weaponType }));
}
