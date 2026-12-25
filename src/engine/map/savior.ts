/**
 * Savior: quién combate en lugar del rival atacado. Reglas y fuentes en
 * docs/mecanicas/combate.md §11.
 */
import type { SaviorData, SaviorPrevention, SaviorRule, WeaponFamily } from '../types';
import { weaponTypeInfo } from '../weapons';
import { distance, tileAt } from './board';
import { entryCost } from './movement';
import { livingHeroes, matchBoard, matchHero, matchUnit, squareOf, type Match, type MatchHero, type MatchState } from './state';

/** Lo que dan o impiden sus skills. La Captain Skill solo cuenta si es el capitán. */
const fromSkills = (hero: MatchHero): SaviorData[] =>
  hero.skills.flatMap((s) => (s.savior && (s.slot !== 'captain' || hero.isCaptain) ? [s.savior] : []));

const fromStatuses = (match: Match, state: MatchState, id: string): SaviorData[] =>
  matchUnit(state, id).statuses.flatMap((s) => match.status(s)?.savior ?? []);

/** Lo impide alguno de esos efectos, si el rival atacado es `target`. */
function prevented(sources: readonly SaviorData[], who: SaviorPrevention['who'], target: MatchHero, style: boolean): boolean {
  return sources.some(({ prevents: p }) => {
    if (p?.who !== who || (p.style && !style)) return false;
    if (!p.families && !p.moveTypes) return true;
    const { weaponType, moveType } = target.unit;
    // TODO(verificar): Ornate Bow mira al rival atacado, no a quien lo protegería.
    return (p.families?.includes(weaponTypeInfo(weaponType).family) ?? false) || (p.moveTypes?.includes(moveType) ?? false);
  });
}

/** Lleva una skill que puede proteger a un aliado en combate (Savior). */
export const carriesSavior = (hero: MatchHero): boolean => fromSkills(hero).some((s) => s.protects !== undefined);

/** Armas contra las que protege P Save. */
const P_SAVE: readonly WeaponFamily[] = ['sword', 'lance', 'axe', 'bow', 'dagger', 'beast'];

/** Lleva una skill de Savior que también protege, o solo, de otras armas. Los estados no cuentan. */
export const carriesOtherSavior = (hero: MatchHero): boolean =>
  fromSkills(hero).some((s) => s.protects?.some((rule) => !rule.families || rule.families.some((f) => !P_SAVE.includes(f))));

/** Quién combate por el rival atacado; `null` si nadie. `style`: el ataque es con un Style. */
export function findSavior(match: Match, state: MatchState, attackerId: string, targetId: string, style = false): string | null {
  const attacker = matchHero(match, attackerId);
  const target = matchHero(match, targetId);
  const attackerData = [...fromSkills(attacker), ...fromStatuses(match, state, attackerId)];
  if (prevented(attackerData, 'foes', target, style)) return null;
  const targetData = [...fromSkills(target), ...fromStatuses(match, state, targetId)];
  if (prevented(targetData, 'ally', target, style) && !targetData.some((d) => d.allowsProtection)) return null;

  const at = squareOf(match, state, targetId);
  const tile = tileAt(matchBoard(match, state, target.side), at);
  const family = weaponTypeInfo(attacker.unit.weaponType).family;
  const able = livingHeroes(match, state, target.side).filter((h) => {
    if (h.id === targetId || entryCost(tile, h.unit.moveType) === null) return false;
    const skills = fromSkills(h);
    const statuses = fromStatuses(match, state, h.id);
    if (prevented([...skills, ...statuses], 'unit', target, style)) return false;
    const gap = distance(squareOf(match, state, h.id), at);
    const covers = (rule: SaviorRule) =>
      gap <= rule.within &&
      (!rule.families || rule.families.includes(family)) &&
      (rule.range === undefined || rule.range === attacker.range) &&
      (!rule.sameRange || attacker.range === h.range) &&
      (rule.ally !== 'target' || h.partner?.id === targetId || h.targets.includes(targetId));
    const rules = (sources: readonly SaviorData[]) => sources.flatMap((s) => (s.protects ? [s.protects] : []));
    const own = rules(skills);
    // Los estados que dan Savior solo actúan si la unidad no lleva una skill que
    // también lo dé, y si no tiene más de uno.
    if (own.length > 0) return own.flat().some(covers);
    const given = rules(statuses);
    return given.length === 1 && given[0]!.some(covers);
  });
  // Si varias unidades pueden proteger al mismo aliado, no lo protege ninguna.
  return able.length === 1 ? able[0]!.id : null;
}
