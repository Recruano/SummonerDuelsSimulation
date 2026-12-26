/**
 * Los combates del tráiler oficial de Camilla: Of Revelation (https://www.youtube.com/watch?v=yR5KwasUFlQ), leídos en
 * pantalla: el pronóstico, la secuencia de daño, los HP y a quién puede atacar con Cadenza. Todos van con sus skills de
 * serie, neutrales y sin mejoras. Son de Aether Raids, así que aquí:
 * - no hay +7 de rango 1, que es del modo de Summoner Duels;
 * - el equipo que defiende no ha tenido su "inicio de turno": solo cuenta lo de "fase del jugador o enemiga";
 * - los edificios y las trampas son del modo. Solo importan dos casillas, donde no se pone hielo.
 */
import { describe, expect, it } from 'vitest';
import kits from '../../data/catalog/kits.json';
import { applyStep, createMatch, matchUnit, prepareBattle, runBattle, visibleStats, type BattleOrder, type BattleResult, type Match, type MatchState, type SkillEffectBlock, type Square } from '../../src/engine';
import type { UnitBuild } from '../../src/engine/types';
import { neutralBuild, unit } from '../engine/fixtures';
import { ctx } from './gameData';

/** 6 columnas y 7 filas: lo que queda del tablero de Aether Raids sin la fila de edificios. */
const ROWS = ['xxxxxxxx', 'xxxxxxxx', 'xxxxxxxx', ...Array<string>(7).fill('......xx')];
/** Fila 1 = la de arriba; columna 1 = la de la izquierda. */
const at = (row: number, column: number) => `${'abcdef'[column - 1]}${8 - row}` as Square;
type Placed = readonly [id: keyof typeof kits, row: number, column: number];

const OWN_TURN = ['start-of-turn', 'after-start-of-turn', 'after-acting'];
const waits = (b: SkillEffectBlock) => b.when === 'on-map' && b.at.every((moment) => OWN_TURN.includes(moment));

function scene(blue: readonly Placed[], red: readonly Placed[], noIce: readonly Square[] = []): Match {
  const team = (list: readonly Placed[]) => list.map(([id, row, column]) => ({ build: { ...neutralBuild(unit(id)), skills: kits[id] as UnitBuild['skills'] }, square: at(row, column) }));
  const teams = { blue: team(blue), red: team(red) };
  const defends = new Set<UnitBuild>(teams.red.map((h) => h.build));
  const hero: typeof ctx.lookup.hero = (build) => {
    const h = ctx.lookup.hero(build);
    return defends.has(build) ? { ...h, skills: h.skills.map((s) => ({ ...s, effects: s.effects.filter((b) => !waits(b)) })) } : h;
  };
  const match = createMatch({ map: { rows: ROWS }, teams }, { ...ctx.lookup, hero });
  const veins = Object.fromEntries(Object.entries(match.start.veins).filter(([square]) => !noIce.includes(square as Square)));
  return { ...match, start: { ...match.start, veins } };
}

const fight = (match: Match, state: MatchState, order: BattleOrder): BattleResult => {
  const { attacker, defender, rules } = prepareBattle(match, state, order);
  return runBattle(attacker, defender, { ...rules, summonerDuels: false });
};

/** La secuencia de daño como la enseña el juego: de quien sobrevive con 1 HP, los HP que pierde. */
function sequence({ combat, aoeDamage }: BattleResult): number[] {
  const { hpBefore, combatBeginsHeal, combatBeginsDamage } = combat.defender;
  let hp = hpBefore + combatBeginsHeal - combatBeginsDamage;
  const hits = combat.strikes.map((s) => {
    const shown = s.survived ? hp - 1 : s.damage;
    hp = s.defenderHp;
    return shown;
  });
  return aoeDamage === null ? hits : [aoeDamage, ...hits];
}
const planned = (r: BattleResult) => (['attacker', 'defender'] as const).map((side) => r.combat.plan.strikes.filter((s) => s.side === side).length);
const hpOf = (match: Match, state: MatchState) => Object.fromEntries(Object.keys(match.start.units).filter((id) => id.startsWith('red')).map((id) => [id, matchUnit(state, id).hp]));

describe('tráiler de Camilla: Of Revelation', () => {
  describe('contra Ike, Marth, Fimbulvetr y Váli (0:25 a 1:10)', () => {
    const match = scene(
      [['camilla-of-revelation', 7, 3], ['elise-budding-flower', 7, 2], ['xander-paragon-knight', 7, 4], ['leo-sorcerous-prince', 7, 5]],
      [['ike-full-tilt-merc', 2, 3], ['marth-timeless-warmth', 2, 2], ['fimbulvetr-the-bitter-end', 2, 4], ['vali-god-of-vengeance', 1, 3]],
      [at(5, 4), at(6, 3)],
    );
    const attack = { unit: 'blue-0', to: at(3, 3), target: 'red-0' } as const;

    it('las fichas, el hielo de Fimbulvetr y la Haze de Camilla son los del video', () => {
      expect(hpOf(match, match.start)).toEqual({ 'red-0': 50, 'red-1': 40, 'red-2': 41, 'red-3': 42 });
      const veins = (id: string, side: string) => Object.entries(match.start.veins).flatMap(([square, v]) => (v!.status === `divine-vein-${id}` && v!.side === side ? [square] : [])).sort();
      // En su propia casilla (2, 4), el hielo de The Human Heart tapa la Haze: va después de las del inicio de turno.
      expect(veins('ice', 'red')).toEqual([at(2, 4), at(6, 5), at(7, 6)].sort());
      expect(veins('haze', 'blue')).toEqual([at(1, 2), at(1, 3), at(1, 4), at(2, 1), at(2, 2), at(2, 3), at(2, 5), at(3, 2), at(3, 3), at(3, 4), at(4, 3)].sort());
    });

    it('a Ike: 52 del Special de área y 41 del primer golpe', () => {
      const r = fight(match, match.start, attack);
      expect(sequence(r)).toEqual([52, 41]);
      expect(planned(r)).toEqual([2, 3]);
      expect([r.attacker.hpFinal, r.defender.hpFinal]).toEqual([40, 0]);
    });

    it('la Cadenza deja elegir a los tres a los que solo les dio el Special de área; a Váli le hace 97', () => {
      const s = applyStep(match, match.start, { type: 'attack', ...attack }).state;
      expect(hpOf(match, s)).toMatchObject({ 'red-1': 1, 'red-2': 1, 'red-3': 1 });
      expect([...s.open!.cadenza].sort()).toEqual(['red-1', 'red-2', 'red-3']);
      const r = fight(match, s, { ...attack, target: 'red-3', cadenza: true, spacesMoved: 4 });
      expect(sequence(r)).toEqual([97]);
      expect(planned(r)).toEqual([2, 2]);
      expect(r.attacker.hpFinal).toBe(40);
    });
  });

  describe('contra Sombron, Fomortiis, Rhea y Alm, con el Bolt Axe Style (1:13 a 2:08)', () => {
    const match = scene(
      [['camilla-of-revelation', 7, 3], ['alear-dragon-child', 7, 2], ['corrin-of-fates', 7, 4], ['seadall-misfortune-teller', 7, 5]],
      [['sombron-fell-dragon-king', 1, 3], ['fomortiis-dark-of-night', 1, 2], ['rhea-the-final-child', 2, 4], ['alm-for-others-sake', 2, 5]],
    );
    const attack = { unit: 'blue-0', to: at(3, 3), target: 'red-0', style: true } as const;

    it('Camilla empieza con Atk y Res +6 de sus aliados', () => {
      expect(matchUnit(match.start, 'blue-0').bonuses).toEqual({ atk: 6, res: 6 });
    });

    it('a Sombron, a 2 casillas: el Special de área se activa con el Style, y 23, 26 y 30', () => {
      const r = fight(match, match.start, attack);
      // El 26 lo deja con 1 HP (empezaba con 50 por Imbue). Fell Barrier calcula el daño al 50 % después de las
      // reducciones y repite sin límite el 40 % de Armored Ice Cap.
      expect(sequence(r)).toEqual([19, 23, 26, 30]);
      expect(planned(r)).toEqual([3, 1]);
      expect([r.attacker.hpFinal, r.defender.hpFinal]).toEqual([40, 0]);
    });

    it('el Special deja a Fomortiis con 32 y a Rhea con 21, no llega a Alm, y la Cadenza solo llega a Rhea: 36 y 106', () => {
      const s = applyStep(match, match.start, { type: 'attack', ...attack }).state;
      expect(hpOf(match, s)).toEqual({ 'red-0': 0, 'red-1': 32, 'red-2': 21, 'red-3': 42 });
      expect(s.open!.cadenza).toEqual(['red-2']);
      const r = fight(match, s, { unit: 'blue-0', to: at(3, 3), target: 'red-2', cadenza: true, spacesMoved: 4 });
      // El 36 la deja con 1 HP; en el 106 está el 60 % de la Spd de Dark Inferno.
      expect(sequence(r)).toEqual([36, 106]);
      expect(planned(r)).toEqual([3, 1]);
      expect(r.attacker.hpFinal).toBe(40);
    });
  });

  it('Fogado con el anillo de Camilla contra un ladrón: 83 sin Special y 94 con Luna (2:30)', () => {
    const build = { ...neutralBuild(unit('fogado-affable-prince')), skills: { ...(kits['fogado-affable-prince'] as UnitBuild['skills']), emblem: 'emblem-camilla' } };
    const own = ctx.lookup.hero(build);
    expect(visibleStats(own.unit, build, own.skills)).toEqual({ hp: 38, atk: 59, spd: 47, def: 25, res: 30 });
    // La Def del ladrón no se ve: tiene que haber una que dé los dos números (Atk +5 en uno, y +8 más en el otro).
    const foe = { unit: unit('jaffar-angel-of-night'), build: neutralBuild(unit('jaffar-angel-of-night')), skills: [] };
    const { def } = runBattle(own, foe, { spacesMoved: 3 }).defender.combatStats;
    const fits = Array.from({ length: def }, (_, n) => n).filter((less) => {
      const first = (specialCount: number) => runBattle({ ...own, specialCount }, { ...foe, penalties: { def: less } }, { spacesMoved: 3 }).combat.strikes[0]!.damage;
      return first(2) === 83 && first(0) === 94;
    });
    expect(fits.map((less) => def - less)).toEqual([7]);
  });
});
