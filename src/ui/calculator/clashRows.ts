/**
 * El resumen de un combate, con las filas del pronóstico del juego: los HP, el daño que hace cada
 * uno y, si algo más cambia sus HP, una fila que dice qué fue. Sin DOM (tests/ui/clash-rows.test.ts).
 */
import { t } from '../i18n';
import { explain, signed, SIDES, type Fact, type Lookups, type Outcome, type Side } from './explain';

export interface ClashCell {
  /** Lo que había antes, si es un cambio. */
  readonly from?: string;
  readonly value: string;
  readonly tone?: 'up' | 'down' | 'none';
  /** Quién lo da: con los nombres marcados, como en explain.ts. */
  readonly why?: string;
}

/** Una fila: qué es y lo de cada unidad (null: nada). */
export interface ClashRow {
  readonly key: 'hp' | 'area' | 'damage' | 'begins' | 'heal' | 'after' | 'special';
  readonly label: string;
  readonly cells: Readonly<Record<Side, ClashCell | null>>;
}

/** Los golpes seguidos iguales, juntos, como en el juego: 25 y 25 son "25 ×2". */
export function hitsText(damages: readonly number[]): string {
  const groups: { damage: number; times: number }[] = [];
  for (const damage of damages) {
    const last = groups.at(-1);
    if (last?.damage === damage) last.times++;
    else groups.push({ damage, times: 1 });
  }
  return groups.map(({ damage, times }) => (times > 1 ? `${damage} ×${times}` : `${damage}`)).join(' + ');
}

/** De dónde sale un cambio de HP. Si es de un solo sitio, el número ya está al lado. */
function whyText(facts: readonly Fact[]): { why?: string } {
  const why = facts.filter((f) => f.label === 'HP').flatMap((f) => f.why);
  const [only] = why;
  const text = why.length === 1 ? only!.replace(/^[+−]\d+ |: \d+$/g, '') : why.join(', ');
  return text === '' ? {} : { why: text };
}

const hpChange = (change: number, facts: readonly Fact[] = []): ClashCell | null =>
  change === 0 ? null : { value: `${signed(change)} HP`, tone: change > 0 ? 'up' : 'down', ...whyText(facts) };

export function clashRows(outcome: Outcome, lookups: Lookups): ClashRow[] {
  const { result } = outcome;
  const { combat, aoeDamage } = result;
  const e = explain(outcome, lookups);
  const row = (key: ClashRow['key'], label: string, of: (side: Side) => ClashCell | null): ClashRow => ({ key, label, cells: { attacker: of('attacker'), defender: of('defender') } });
  const strikes = (side: Side) => combat.strikes.filter((s) => s.side === side);
  const attacks = (side: Side): ClashCell => (strikes(side).length > 0 ? { value: hitsText(strikes(side).map((s) => s.damage)) } : { value: t('No attack', 'No ataca'), tone: 'none' });
  // Después de los HP, en el orden en que pasa. Los golpes salen siempre; lo demás, si hay algo que contar.
  const rows = [
    row('hp', 'HP', (side) => ({ from: `${result[side].hpStart}`, value: `${result[side].hpFinal}` })),
    row('area', t('Area Special', 'Special de área'), (side) => (side === 'attacker' && aoeDamage !== null && !result.area?.outOfArea ? { value: `${aoeDamage}` } : null)),
    row('begins', t('Start of combat', 'Al empezar'), (side) => hpChange(combat[side].combatBeginsHeal - combat[side].combatBeginsDamage, e.beginsOf(side))),
    row('damage', t('Damage', 'Daño'), attacks),
    row('heal', t('Healed by hits', 'Se cura al golpear'), (side) => hpChange(strikes(side).reduce((n, s) => n + s.heal, 0))),
    row('after', t('After combat', 'Tras el combate'), (side) => hpChange(result[side].hpFinal - result[side].hpAfterCombat, e.afterOf(side))),
  ].filter(({ cells }) => SIDES.some((side) => cells[side]));
  const special = row('special', 'Special', (side) => {
    const { specialCountStart: from, specialCountEnd: to } = result[side];
    return from === null ? { value: '—', tone: 'none' } : { from: `${from}`, value: `${to}` };
  });
  return [...rows, special];
}
