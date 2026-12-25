/**
 * Ayudantes para probar una skill suelta: `check` resuelve las skills de los
 * dos lados y compara solo lo que cambió, en texto corto.
 */
import { expect } from 'vitest';
import { loadGameData } from '../../src/data';
import type { CombatStats } from '../../src/engine/combat/simulate';
import { resolveSkills, type ResolvedSkills, type SkillSide } from '../../src/engine/skills/resolve';
import type { NearbyUnit, SituationFlag, SkillData, WeaponSkillData, WeaponTypeId } from '../../src/engine/types';
import { weaponTypeInfo } from '../../src/engine/weapons';
import { skill } from './fixtures';

export const data = loadGameData();
export const STATS: CombatStats = { atk: 40, spd: 30, def: 20, res: 20 };
export const st = (...ids: string[]) => ids.map((id) => data.statusesById.get(id)!);

export type SideOptions = Partial<Omit<SkillSide, 'weapon'>> & {
  weapon?: WeaponTypeId;
  allies?: NearbyUnit[];
  foes?: NearbyUnit[];
  flags?: SituationFlag[];
  first?: boolean;
};
export function side(skills: (string | SkillData)[], o: SideOptions = {}): SkillSide {
  const { weapon = 'red-sword', allies, foes, flags, first, ...rest } = o;
  return {
    skills: skills.map((s) => (typeof s === 'string' ? skill(s) : s)),
    weapon: weaponTypeInfo(weapon),
    range: 1,
    hp: 40,
    maxHp: 40,
    stats: STATS,
    situation: {
      ...(allies ? { allies } : {}),
      ...(foes ? { foes } : {}),
      ...(flags ? { flags } : {}),
      ...(first ? { firstCombatThisTurn: true } : {}),
    },
    ...rest,
  };
}
export const special = (trigger: 'offensive' | 'defensive' | 'before-combat', maxCooldown = 3, ready = false) => ({
  special: { trigger, maxCooldown, baseCooldown: maxCooldown, ready },
});
/** Un arma con los efectos de un refinado (refineEffects). */
export function refined(id: string, path: 'any' | 'skill1'): WeaponSkillData {
  const w = skill(id) as WeaponSkillData;
  const base = w.refineEffects?.any ?? w.effects;
  return { ...w, effects: path === 'any' ? base : [...base, ...(w.refineEffects?.skill1 ?? [])] };
}

const afterCombatText = (e: ResolvedSkills['afterCombat'][number]): string => {
  switch (e.type) {
    case 'damage':
    case 'heal':
      return `${e.type} ${e.amount}`;
    case 'inflict-status':
      return e.status;
    case 'remove-status':
      return `quita ${e.status}`;
    case 'special-count':
      return `contador ${e.change}`;
    case 'move':
      return e.move;
    // Lo que solo existe en el mapa.
    case 'great-talent':
      return `talento ${Object.entries(e.stats).map(([k, v]) => `${k} ${v}`).join(' ')} (máx. ${e.max})`;
    case 'neutralize-effects':
      return `anula ${e.count ?? 'todos los'} ${e.kind}`;
    case 'another-action':
      return 'otra acción';
    case 'renew-canto':
      return 'recupera Canto';
    case 'end-action':
      return 'acaba su acción';
    case 'divine-vein':
      return e.vein;
    case 'cadenza':
      return 'cadenza';
    case 'steal-bonuses':
      return 'roba los Bonus';
    case 'clear-vein':
      return 'quita su Divine Vein';
    case 'stat-bonus':
    case 'stat-penalty':
      return `${e.type === 'stat-bonus' ? '+' : '−'} ${Object.entries(e.stats).map(([k, v]) => `${k} ${v}`).join(' ')}`;
  }
};

/** Solo lo que cambió respecto a una unidad sin skills, en texto corto. */
export function changes(r: ResolvedSkills, base: CombatStats): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const delta = (['atk', 'spd', 'def', 'res'] as const).map((k) => r.stats[k] - base[k]);
  if (delta.some((d) => d !== 0)) out.stats = delta;
  const list = (key: string, items: readonly string[]) => {
    if (items.length > 0) out[key] = items;
  };
  const d = r.damage;
  list('daño', d.boosts.map((b) => `${b.on} ${b.amount / 100}`));
  list('reduce', d.flatReductions.map((b) => `${b.on} ${b.amount / 100}`));
  list('reduce%', d.percentReductions.map((p) => `${p.on} ${p.percent}${p.times ? ` x${p.times}` : ''}`));
  list('tope', d.caps.map((c) => `${c.on} ${c.max}`));
  // Visto desde la unidad que cambia su contador: 'unit' = antes de un golpe suyo.
  list('contador', r.specialCountChanges.map((c) => `${c.striker === 'self' ? 'unit' : 'foe'}-${c.which} ${c.change}`));
  list('potent', r.potent.map((p) => [p.percent, p.percentNoFollowUp ?? p.percent, p.spdMargin ?? '-'].join('/')));
  // Lo que llega a varias unidades se marca con quiénes son: "deep-wounds (foes a 2)".
  const others = (e: (typeof r.afterCombat)[number]) => ('target' in e && typeof e.target === 'object' ? ` (${e.target.who} a ${e.target.within ?? 'todas'})` : '');
  list('después', r.afterCombat.map((e) => afterCombatText(e) + others(e)));
  if (r.guaranteedFollowUps) out.garantizado = r.guaranteedFollowUps;
  if (r.preventedFollowUps) out.impedido = r.preventedFollowUps;
  if (r.followUpSpdDifference) out.diferencia = r.followUpSpdDifference;
  if (r.attacksTwice) out.dosVeces = true;
  if (r.desperation) out.desperation = true;
  if (r.vantage) out.vantage = true;
  if (r.counterAnyRange) out.contraataque = true;
  if (r.specialChargeOnAttack || r.specialChargeWhenAttacked) out.carga = [r.specialChargeOnAttack, r.specialChargeWhenAttacked];
  if (r.combatBeginsDamage) out.dañoInicial = r.combatBeginsDamage;
  if (r.healOnHit.length) out.cura = r.healOnHit.map((h) => h.fixed);
  if (r.survive) out.sobrevive = r.surviveNullifiesDamage ? 'y anula el daño' : true;
  return out;
}

export interface Expected {
  unit?: Record<string, unknown>;
  foe?: Record<string, unknown>;
}
export interface Ctx {
  /** La unidad con la skill inicia (por defecto) o defiende. */
  defends?: boolean;
  turn?: number;
  moved?: number;
}
export function check(unit: SkillSide, foe: SkillSide, expected: Expected, ctx: Ctx = {}) {
  const more = { turn: ctx.turn ?? 1, spacesMoved: ctx.moved ?? 0 };
  const r = ctx.defends ? resolveSkills(foe, unit, more) : resolveSkills(unit, foe, more);
  const [u, f] = ctx.defends ? [r.defender, r.attacker] : [r.attacker, r.defender];
  expect({ unit: changes(u, unit.stats), foe: changes(f, foe.stats) }).toEqual({ unit: expected.unit ?? {}, foe: expected.foe ?? {} });
}
export const foe = (o: SideOptions = {}) => side([], { weapon: 'blue-lance', ...o });
export const all = (n: number) => [n, n, n, n];
