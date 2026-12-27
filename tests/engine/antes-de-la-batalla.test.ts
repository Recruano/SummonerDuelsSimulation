/**
 * Lo que un texto mira "at start of battle" o "before entering battle" no cuenta lo que se recibe al desplegarse, como los
 * stats de los legendarios de la temporada; una condición que decide cambios de stats mira los de antes del combate; y el
 * tope de Goddess of Fate solo protege a quien ataca. Los tres, vistos en el juego.
 */
import { describe, expect, it } from 'vitest';
import { runBattle, visibleStats, type BattleUnit, type Stats } from '../../src/engine';
import { ctx } from '../golden/gameData';
import { neutralBuild, unit } from './fixtures';

const FOE = 'alfonse-prince-of-askr';
/** Con `boosts` por la temporada. */
function hero(id: string, skills: object, boosts: Partial<Stats> = {}, extra: Partial<BattleUnit> = {}): BattleUnit {
  const h = ctx.lookup.hero({ ...neutralBuild(unit(id)), skills });
  return { unit: h.unit, build: { ...h.build, blessingBonus: boosts }, skills: h.skills, ...extra };
}
const foe = (extra: Partial<BattleUnit> = {}, skills: object = {}) => hero(FOE, { weapon: 'silver-sword-plus', ...skills }, {}, extra);

describe('al empezar la batalla no cuentan los stats de los legendarios', () => {
  it('Patience: Potent Follow necesita Spd 30 sin contarlos', () => {
    const [id, weapon] = ['alfonse-opening-miracle', 'silver-sword-plus'];
    const spd = visibleStats(unit(id), neutralBuild(unit(id)), []).spd;
    expect(spd).toBeLessThan(30);
    const hits = (boost: number) => runBattle(hero(id, { weapon, b: 'patience' }, { spd: boost }), foe({ bonuses: { spd: 30 } })).combat.plan.strikes.filter((s) => s.side === 'attacker').length;
    expect(hits(30 - spd)).toBe(1);
    // Lo que es de la ficha sí cuenta.
    const own = 30 - spd;
    const real = ctx.lookup.hero({ ...neutralBuild(unit(id)), skills: { weapon, b: 'patience' } });
    const faster = { ...hero(id, {}), skills: real.skills.map((s) => (s.slot === 'b' ? { ...s, statModifiers: { spd: own } } : s)) };
    expect(runBattle(faster, foe({ bonuses: { spd: 30 } })).combat.plan.strikes.filter((s) => s.side === 'attacker').length).toBe(2);
  });

  it('Resonance y Far Resound: el daño propio sale de los HP máximos sin contarlos', () => {
    const [id, weapon] = ['camilla-alluring-darkness', 'bewitching-tome'];
    for (const b of ['resonance-1', 'resonance-2', 'resonance-3', 'resonance-4', 'a-r-far-resound', 's-r-far-resound']) {
      const max = visibleStats(unit(id), neutralBuild(unit(id)), []).hp;
      const lost = (hp: number) => {
        const r = runBattle(hero(id, { weapon, b }, { hp }), foe({ hp: 1 })).attacker;
        return r.hpStart - r.hpAfterCombat;
      };
      const expected = Math.floor(((max - 20) * 20) / 100);
      expect([b, lost(0), lost(5), lost(10)]).toEqual([b, expected, expected, expected]);
    }
  });
});

describe('Goddess of Fate', () => {
  const hits = (mine: boolean) => {
    const holder = hero('fortuna-snowy-feathers', { weapon: 'fated-salvation', c: 'goddess-of-fate' }, {}, { penalties: { atk: 60 }, situation: { firstCombatThisTurn: true } });
    const other = foe({ situation: { firstCombatThisTurn: true } });
    const r = mine ? runBattle(holder, other) : runBattle(other, holder);
    return r.combat.strikes.filter((s) => s.side === (mine ? 'defender' : 'attacker')).map((s) => s.parts.cap?.max);
  };
  it('si ataca ella, el primer golpe del rival hace 1 como mucho; si atacan los demás, no', () => {
    expect(hits(true)[0]).toBe(1);
    expect(hits(false)[0]).toBeUndefined();
  });
});

describe('Diva-Pair Parasol', () => {
  it('compara la Def de antes del combate, aunque el rival gane Def en él', () => {
    const parasol = hero('goldmary-coy-beach-divas', { weapon: 'diva-pair-parasol' });
    const spd = (a: string) => runBattle(parasol, foe({ situation: {} }, { a })).defender.combatChanges.spd;
    expect(spd('steady-stance-4')).toBe(spd('fierce-stance-3'));
    expect(spd('steady-stance-4')).toBeLessThan(0);
  });
});
