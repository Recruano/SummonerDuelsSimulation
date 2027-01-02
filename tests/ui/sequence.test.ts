import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { loadCatalog } from '../../src/data/catalog';
import { loadAllSkills } from '../../src/data/effects';
import { loadKits } from '../../src/data/kits';
import { runBattle, type SkillData, type StatusData } from '../../src/engine';
import { computeBattle, defaultSide, newCalc, type CalcContext } from '../../src/ui/calculator/model';
import { SIDES, otherSide, type Side } from '../../src/ui/calculator/explain';
import { sequenceSteps, sequenceTexts, type SequenceStep } from '../../src/ui/calculator/sequenceSteps';
import { ALFONSE, fighter } from '../engine/fixtures';
import { SWORD, combat } from '../engine/map-setup';

const { skills, descriptions } = await loadCatalog();
const catalog = new Map(skills.map((s) => [s.id, s]));
const ctx: CalcContext = { game: await loadAllSkills(loadGameData(), catalog, descriptions), catalog, descriptions };
const kits = await loadKits();
const lookups = { skillName: (id: string) => ctx.game.skillsById.get(id)?.name ?? id, statusName: (id: string) => ctx.game.statusesById.get(id)?.name ?? id };
const statuses = (...ids: string[]): StatusData[] => ids.map((id) => ctx.game.statusesById.get(id)!);

/** "atacante 5 (7)": de quién es el paso, su daño y lo que cura. */
const short = (s: SequenceStep) => `${s.side === 'attacker' ? 'A' : 'D'} ${s.damage ?? '–'}${s.heal > 0 ? ` (${s.heal})` : ''}`;
const order = (steps: readonly SequenceStep[]) => steps.map((s) => (s.kind === 'hit' ? s.side[0]!.toUpperCase() : `${s.kind} ${s.side[0]!.toUpperCase()}`)).join(' ');

/** Cinco golpes por lado: dos, dos del doble y el de Potent Follow. Daño y curación al empezar para los dos. */
const extreme = (id: string, more: readonly object[] = []): SkillData =>
  combat(id, {
    then: [
      { type: 'combat-begins-damage', target: 'foe', amount: 5 },
      { type: 'combat-begins-heal', amount: 20 },
      { type: 'attacks-twice' },
      { type: 'guarantee-follow-up' },
      { type: 'potent-follow', percent: 40 },
      { type: 'flat-damage-reduction', amount: 99 },
      ...more,
    ],
  });
const duel = (a: readonly SkillData[], d: readonly SkillData[], more: { a?: object; d?: object } = {}) =>
  runBattle(fighter(ALFONSE, [SWORD, ...a], more.a), fighter(ALFONSE, [SWORD, ...d], more.d), { summonerDuels: false });

const START = 'begins-damage D begins-damage A begins-heal A begins-heal D';

describe('la fila Sequence, como en el pronóstico del juego', () => {
  it('daño al empezar, curación al empezar y golpes, con el atacante primero', () => {
    // Igual que en el juego: Ivy contra Hector y Váli contra Váli, con los cinco golpes de cada lado.
    expect(order(sequenceSteps(duel([extreme('a')], [extreme('b')])))).toBe(`${START} A A D D A A A D D D`);
  });

  it('las skills cambian el orden de los golpes, pero no el de lo que pasa antes', () => {
    const a = duel([extreme('a', [{ type: 'desperation' }])], [extreme('b')]);
    expect(order(sequenceSteps(a))).toBe(`${START} A A A A A D D D D D`);
    const d = duel([extreme('a')], [extreme('b', [{ type: 'vantage' }])]);
    expect(order(sequenceSteps(d))).toBe(`${START} D D A A D D D A A A`);
  });

  it('enseña la curación entera, aunque pase de los HP máximos, y la de cada golpe', () => {
    const steps = sequenceSteps(duel([extreme('a')], [extreme('b', [{ type: 'heal-on-hit', amount: 7 }])]));
    expect(steps.filter((s) => s.kind === 'begins-heal').map(short)).toEqual(['A – (20)', 'D – (20)']);
    expect(steps.filter((s) => s.kind === 'hit' && s.side === 'defender').every((s) => s.heal === 7)).toBe(true);
    expect(steps.filter((s) => s.kind === 'hit' && s.side === 'attacker').every((s) => s.heal === 0)).toBe(true);
  });

  it('una casilla en llamas lleva su ícono, y su daño es del rival', () => {
    const steps = sequenceSteps(duel([], [extreme('b')], { d: { statuses: statuses('divine-vein-flame') } }));
    expect(steps.slice(0, 2).map((s) => [s.icon, short(s)])).toEqual([['swords', 'D 5'], ['flame', 'A 7']]);
  });

  it('el daño de una skill y el de las llamas a la misma unidad salen juntos, como en el juego: 8 y 7 son 15', () => {
    const eight = combat('eight', { then: [{ type: 'combat-begins-damage', target: 'foe', amount: 8 }] });
    const steps = sequenceSteps(duel([eight], [], { d: { statuses: statuses('divine-vein-flame') } }));
    expect(steps.filter((s) => s.kind === 'begins-damage').map((s) => [s.icon, short(s)])).toEqual([['swords', 'A 15']]);
  });

  it('a quien tiene 1 HP no le quita nada, pero enseña el daño entero, como el juego', () => {
    const nine = combat('nine', { then: [{ type: 'combat-begins-damage', target: 'foe', amount: 9 }] });
    const r = duel([nine], [], { d: { hp: 1 } });
    expect(r.combat.defender).toMatchObject({ combatBeginsDamage: 0, combatBeginsHit: 9 });
    expect(sequenceSteps(r).filter((s) => s.kind === 'begins-damage').map(short)).toEqual(['A 9']);
  });

  it('el ícono de Special es solo del de quien golpea: el defensivo actúa sin ícono, como en el juego', () => {
    const pavise = duel([], [ctx.game.skillsById.get('pavise')!], { d: { specialCount: 0 } });
    expect(pavise.combat.strikes[0]!.defensiveSpecial).toBe(true);
    expect(sequenceSteps(pavise).map((s) => s.icon)).toEqual(pavise.combat.strikes.map(() => undefined));
    const moonbow = duel([ctx.game.skillsById.get('moonbow')!], [], { a: { specialCount: 0 } });
    expect(sequenceSteps(moonbow)[0]!.icon).toBe('special');
  });

  it('con palabras: qué pasa, a quién y por qué', () => {
    const out = computeBattle(newCalc(defaultSide('abel-the-panther', kits['abel-the-panther']!), defaultSide('aelfric-custodian-monk', kits['aelfric-custodian-monk']!)), ctx);
    if (!out.ok) throw new Error(out.error);
    expect(sequenceTexts(out, lookups).map((s) => s.text)).toEqual(["Al empezar el combate, Abel recibe 10 de daño (Cardinal's Tome (Aelfric): 10)", 'Abel ataca: 25 de daño']);
  });

  it('explica todos los HP: paso a paso, dan los de después de los golpes', () => {
    const ids = Object.keys(kits).filter((id) => kits[id]?.weapon && ctx.game.unitsById.has(id));
    const kinds = new Set<string>();
    let checked = 0;
    for (let i = 0; i + 7 < ids.length; i += 3) {
      // Con el Special listo: así salen también los de área.
      const ready = (id: string) => ({ ...defaultSide(id, kits[id]!), specialCount: kits[id]!.special ? 0 : null });
      const out = computeBattle(newCalc(ready(ids[i]!), ready(ids[i + 7]!)), ctx);
      if (!out.ok) throw new Error(out.error);
      const { result } = out;
      const hp: Record<Side, number> = { attacker: result.attacker.hpStart, defender: result.defender.hpStart };
      for (const step of sequenceSteps(result)) {
        kinds.add(step.kind);
        // Ni el Special de área ni lo que pasa al empezar dejan a nadie en 0.
        const target = otherSide(step.side);
        hp[target] = Math.max(step.kind === 'hit' ? 0 : 1, hp[target] - (step.damage ?? 0));
        hp[step.side] = Math.min(result[step.side].maxHp, hp[step.side] + step.heal);
      }
      for (const side of SIDES) expect(hp[side], `${ids[i]} contra ${ids[i + 7]}, ${side}`).toBe(result[side].hpAfterCombat);
      checked++;
    }
    expect(checked).toBeGreaterThan(400);
    expect([...kinds].sort()).toEqual(['area', 'begins-damage', 'begins-heal', 'hit']);
  });
});
