/**
 * El combate paso a paso, como la fila «Sequence» del pronóstico del juego: cada daño y cada
 * curación en el orden en que pasan. Sin DOM (tests/ui/sequence.test.ts).
 *
 * El orden es siempre el mismo hasta los golpes: Special de área, daño al empezar el combate (primero
 * el que recibe quien ataca), curación al empezar (igual) y, después, los golpes en el orden que
 * decidan las skills. Lo de después del combate no sale, como en el juego.
 */
import type { BattleResult } from '../../engine';
import { t } from '../i18n';
import { explain, nameParts, otherSide, SIDES, type Lookups, type Outcome, type Side } from './explain';

export interface SequenceStep {
  readonly kind: 'area' | 'begins-damage' | 'begins-heal' | 'hit';
  /** De quién es el paso y su color: quien hace el daño o, en una curación, quien se cura. */
  readonly side: Side;
  /** El daño; null en una curación. */
  readonly damage: number | null;
  /** Lo que cura, aunque pase de sus HP máximos: así lo enseña el juego. */
  readonly heal: number;
  readonly icon?: 'special' | 'swords' | 'flame' | 'heal';
  /** Golpes: su lugar en `combat.strikes`. */
  readonly strike?: number;
}

/** El daño al empezar viene solo de una casilla en llamas. */
const onlyFlames = (result: BattleResult, side: Side): boolean => {
  const from = result[side].skills.facts.filter((f) => f.type === 'begins-damage').map((f) => f.from.id);
  return from.length > 0 && from.every((id) => id === 'divine-vein-flame');
};

export function sequenceSteps(result: BattleResult): SequenceStep[] {
  const { combat, aoeDamage, area } = result;
  const hitsArea = aoeDamage !== null && !area?.outOfArea;
  const hp: Record<Side, number> = { attacker: result.attacker.hpStart, defender: Math.max(1, result.defender.hpStart - (aoeDamage ?? 0)) };
  const steps: SequenceStep[] = hitsArea ? [{ kind: 'area', side: 'attacker', damage: aoeDamage, heal: 0, icon: 'special' }] : [];
  for (const side of SIDES) {
    // El juego enseña el daño entero, también contra quien ya tiene 1 HP.
    const damage = combat[side].combatBeginsHit;
    hp[side] -= combat[side].combatBeginsDamage;
    if (damage > 0) steps.push({ kind: 'begins-damage', side: otherSide(side), damage, heal: 0, icon: onlyFlames(result, side) ? 'flame' : 'swords' });
  }
  for (const side of SIDES) {
    hp[side] += combat[side].combatBeginsHeal;
    const heal = combat[side].combatBeginsHealing;
    if (heal > 0) steps.push({ kind: 'begins-heal', side, damage: null, heal, icon: 'heal' });
  }
  for (const [strike, s] of combat.strikes.entries()) {
    const foe = otherSide(s.side);
    steps.push({
      kind: 'hit',
      side: s.side,
      // De quien sobrevive con 1 HP, el juego enseña los HP que pierde.
      damage: s.survived || s.miracle ? hp[foe] - 1 : s.damage,
      heal: s.parts.heals.reduce((n, h) => n + h.amount, 0) - s.parts.healPrevented,
      // Solo el Special de quien golpea: el defensivo del rival no lleva ícono en el juego.
      ...(s.offensiveSpecial && { icon: 'special' as const }),
      strike,
    });
    hp.attacker = s.attackerHp;
    hp.defender = s.defenderHp;
  }
  return steps;
}

const plain = (text: string): string => nameParts(text).map((p) => p.text).join('');

/** Cada paso con palabras: qué pasa, a quién y por qué. */
export function sequenceTexts(outcome: Outcome, lookups: Lookups): { readonly step: SequenceStep; readonly text: string }[] {
  const { result } = outcome;
  const e = explain(outcome, lookups);
  const hits = e.hits();
  const why = (list: readonly string[]): string => {
    const from = list.filter(Boolean);
    return from.length > 0 ? ` (${from.map(plain).join(', ')})` : '';
  };
  return sequenceSteps(result).map((step) => {
    const me = e.names[step.side];
    const foe = e.names[otherSide(step.side)];
    switch (step.kind) {
      case 'area':
        return { step, text: t(`Area-of-effect Special: ${step.damage} damage to ${foe}`, `Special de área: ${step.damage} de daño a ${foe}`) };
      case 'begins-damage':
        return { step, text: t(`As combat begins, ${foe} takes ${step.damage} damage`, `Al empezar el combate, ${foe} recibe ${step.damage} de daño`) + why(e.beginsOf(otherSide(step.side)).filter((f) => f.value.startsWith('−')).flatMap((f) => f.why)) };
      case 'begins-heal':
        return { step, text: t(`As combat begins, ${me} heals ${step.heal} HP`, `Al empezar el combate, ${me} cura ${step.heal} HP`) + why([e.beginsHealer(step.side)]) };
      case 'hit': {
        const hit = hits[step.strike!]!;
        const s = result.combat.strikes[step.strike!]!;
        return {
          step,
          text: [
            t(`${hit.title}: ${step.damage} damage`, `${hit.title}: ${step.damage} de daño`),
            ...hit.tags.map(plain),
            s.survived || s.miracle ? t(`${foe} survives with 1 HP`, `${foe} sobrevive con 1 HP`) : '',
            step.heal > 0 ? t(`${me} heals ${step.heal} HP`, `${me} cura ${step.heal} HP`) : '',
          ]
            .filter(Boolean)
            .join(' · '),
        };
      }
    }
  });
}
