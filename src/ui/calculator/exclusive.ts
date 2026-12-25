/**
 * Skills exclusivas, sin DOM (se prueba en tests/ui/exclusive.test.ts). La página
 * deja ponérselas a cualquiera, para probar; aquí se sabe a quién se las deja el
 * juego, para avisar. De quién es cada una lo dice la wiki (`owners` del catálogo).
 */
import type { UnitData } from '../../engine';
import { PICK_SLOTS, type CalcContext, type PickSlot } from './model';
import { listed, t } from '../i18n';

/** Los héroes que llevan esa skill exclusiva; null si no es exclusiva. Sin ninguno: solo la usan enemigos o Kiran. */
export function ownersOf(id: string, ctx: CalcContext): readonly UnitData[] | null {
  const owners = ctx.catalog.get(id)?.owners;
  return owners ? owners.flatMap((unitId) => ctx.game.unitsById.get(unitId) ?? []) : null;
}

/** Una skill que en el juego esa unidad no puede llevar. */
export interface ForeignSkill {
  readonly slot: PickSlot;
  readonly name: string;
  readonly owners: readonly UnitData[];
}

/** De lo que lleva una unidad, lo que es exclusivo de otras. Vale para una build y para un lado de la calculadora. */
export function foreignSkills(side: { readonly unitId: string; readonly skills: Readonly<Partial<Record<PickSlot, string | null>>> }, ctx: CalcContext): ForeignSkill[] {
  return PICK_SLOTS.flatMap((slot) => {
    const [id] = (side.skills[slot] ?? '').split('#');
    const owners = id ? ownersOf(id, ctx) : null;
    if (!id || !owners || owners.some((u) => u.id === side.unitId)) return [];
    return [{ slot, name: ctx.catalog.get(id)!.name, owners }];
  });
}

// ── En palabras ──────────────────────────────────────────────────────────

const fullName = (unit: UnitData): string => `${unit.name} (${unit.title})`;

/** Sing y Dance son de decenas de héroes: con más de tres, solo se nombra a dos. */
const ownersText = (owners: readonly UnitData[]): string =>
  owners.length <= 3 ? listed(owners.map(fullName)) : listed([...owners.slice(0, 2).map(fullName), t(`${owners.length - 2} other Heroes`, `otros ${owners.length - 2} héroes`)]);

export function foreignText(unit: UnitData, { name, owners }: ForeignSkill): string {
  const why = owners.length > 0 ? t(`it is exclusive to ${ownersText(owners)}`, `es exclusiva de ${ownersText(owners)}`) : t('no Hero on this page has it', 'no es de ningún héroe de esta página');
  return t(`In the game, ${fullName(unit)} cannot equip ${name}: ${why}.`, `En el juego, ${fullName(unit)} no puede llevar ${name}: ${why}.`);
}

/** Lo que se lee al lado de la skill en la lista de elegir. */
export function exclusiveTag(id: string, unit: UnitData, ctx: CalcContext): string {
  const owners = ownersOf(id, ctx);
  if (!owners) return '';
  if (owners.some((u) => u.id === unit.id)) return t('its own exclusive', 'exclusiva suya');
  const names = [...new Set(owners.map((u) => u.name))];
  return names.length === 0 ? t('no Hero has it', 'de ningún héroe') : names.length <= 2 ? t(`exclusive to ${listed(names)}`, `exclusiva de ${listed(names)}`) : t('exclusive to others', 'exclusiva de otros');
}
