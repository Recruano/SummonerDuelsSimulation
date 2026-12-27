/** Stats en pocas letras: los HP aparte y, juntos, los que cambian lo mismo («HP+6 Spd/Def+4»). */
import type { StatKey, Stats } from '../../engine';

const NAMES: readonly (readonly [StatKey, string])[] = [['atk', 'Atk'], ['spd', 'Spd'], ['def', 'Def'], ['res', 'Res']];

export function statGroups(stats: Partial<Stats>, sign: '+' | '−'): string[] {
  const changed = NAMES.filter(([stat]) => stats[stat]);
  const amounts = [...new Set(changed.map(([stat]) => stats[stat]!))];
  return [
    ...(stats.hp ? [`HP${sign}${stats.hp}`] : []),
    ...amounts.map((n) => `${changed.filter(([stat]) => stats[stat] === n).map(([, name]) => name).join('/')}${sign}${n}`),
  ];
}
