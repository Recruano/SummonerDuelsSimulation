/**
 * Lo que corrigió el repaso contra la wiki, el 2026-12-26, de las 112 skills que no han salido en ninguna partida y
 * que más efectos poco comunes tienen. Cada prueba, con la skill de verdad.
 */
import { describe, expect, it } from 'vitest';
import { createMatch, runBattle, styleOf, type BattleUnit, type Match, type MatchEvent, type Square } from '../../src/engine';
import type { UnitBuild } from '../../src/engine/types';
import { applyStep } from '../../src/engine';
import { ctx } from '../golden/gameData';
import { neutralBuild, unit } from './fixtures';
import { INFANTRY, LEFT, RIGHT, ROWS, adjust, at, attack, move, nextTurn, over, run } from './map-setup';

type Skills = UnitBuild['skills'];
interface Hero {
  readonly at: Square;
  readonly id?: string;
  readonly skills?: Skills;
}

const fighter = (id: string, skills: Skills, situation: BattleUnit['situation'] = {}): BattleUnit => ({ ...ctx.lookup.hero({ ...neutralBuild(unit(id)), skills }), situation });

/** Partida con esas skills reales; los que falten hasta 5 van a sus salidas. */
function setUp(blue: readonly Hero[], red: readonly Hero[] = []): Match {
  const team = (list: readonly Hero[], starts: readonly Square[]) =>
    starts.map((start, i) => {
      const { at: square = start, id = INFANTRY, skills = {} } = list[i] ?? {};
      return { build: { ...neutralBuild(unit(id)), skills }, square };
    });
  return createMatch({ map: { rows: ROWS }, teams: { blue: team(blue, LEFT), red: team(red, RIGHT) } }, ctx.lookup);
}

describe('"Disables support effects" (Queensblade y Breezy Spear)', () => {
  const partner = { allies: [{ distance: 1, partner: true, allySupport: 'S+', bouquet: ['spd', 'def'] }] } as const;
  const changes = (weapon: string, own: BattleUnit['situation'], theirs: BattleUnit['situation']) => {
    const id = weapon === 'breezy-spear' ? 'lucia-loyalty-enrobed' : weapon === 'queensblade' ? 'lucia-tireless-advisor' : INFANTRY;
    const r = runBattle(fighter(id, { weapon }, own), fighter(INFANTRY, { weapon: 'silver-sword-plus' }, theirs));
    return [r.attacker.combatChanges, r.defender.combatChanges];
  };

  it.each(['queensblade', 'breezy-spear'])('%s: nadie tiene los stats de Ally Support', (weapon) => {
    // Las dos desactivan también las skills de los aliados, así que tener pareja no cambia nada.
    expect(changes(weapon, partner, partner)).toEqual(changes(weapon, {}, {}));
  });

  it('con otra arma, sí: +2 en todo y +2 más en los dos del ramo', () => {
    const [own, theirs] = changes('silver-sword-plus', partner, partner);
    const [plain, bare] = changes('silver-sword-plus', {}, {});
    for (const [with_, without] of [[own, plain], [theirs, bare]] as const) {
      expect((['atk', 'spd', 'def', 'res'] as const).map((k) => with_![k] - without![k])).toEqual([2, 4, 4, 2]);
    }
  });
});

describe('Styles de lejos: a qué acorazados les deja contraatacar cada texto', () => {
  const answers = (weapon: string, attacker: string, defender: string, theirs: string, distance: number) =>
    runBattle(fighter(attacker, { weapon }, { flags: ['style'] }), fighter(defender, { weapon: theirs }), { distance }).combat.plan.strikes.some((s) => s.side === 'defender');
  const ARMOR = 'hector-general-of-ostia';
  const ARMOR_BOW = 'claude-yuletide-schemer';

  it('Fell Surge, "foe is armored": los de cualquier alcance, estén donde estén', () => {
    const surge = (defender: string, theirs: string, distance: number) => answers('fell-surge', 'sombron-fell-dragon-king', defender, theirs, distance);
    expect([1, 2, 4, 5].map((d) => surge(ARMOR, 'silver-axe-plus', d))).toEqual([true, true, true, true]);
    expect([1, 2, 4, 5].map((d) => surge(ARMOR_BOW, 'silver-bow-plus', d))).toEqual([true, true, true, true]);
    // Quien no es acorazado, solo si la distancia es su alcance.
    expect([1, 2, 4].map((d) => surge(INFANTRY, 'silver-sword-plus', d))).toEqual([true, false, false]);
  });

  it('Dark Faith, "armored with Range = 2": los de alcance 1, solo al lado', () => {
    const faith = (defender: string, theirs: string, distance: number) => answers('dark-faith#skill1', 'salem-dark-sage', defender, theirs, distance);
    expect([1, 3, 5].map((d) => faith(ARMOR, 'silver-axe-plus', d))).toEqual([true, false, false]);
    expect([1, 3, 5].map((d) => faith(ARMOR_BOW, 'silver-bow-plus', d))).toEqual([true, true, true]);
  });
});

describe('Isaach’s Brand: cuenta como verde en dos combates por turno, salvo a 4 casillas o más', () => {
  const lance = { id: 'nephenee-fierce-halberdier', skills: { weapon: 'firesweep-l-plus' } } as const; // sin contraataque, para que aguante los tres
  const m = setUp([{ at: 'c4', id: 'galzus-dark-blade-of-od', skills: { weapon: 'isaachs-brand#skill1' } }], [{ at: 'c6', ...lance }]);
  const again = adjust({ unit: 'red-0', acted: false, bonuses: { atk: 20 } }, { unit: 'blue-0', hp: at(m, 'blue-0').hp });
  /** El daño del primer golpe de la lanza en cada ataque seguido. */
  const hits = (times: number, state = run(m, [over])) => {
    const damage = Array.from({ length: times }, () => {
      state = applyStep(m, state, again).state;
      const result = applyStep(m, state, attack('red-0', 'c5', 'blue-0'));
      state = result.state;
      const e = result.events.find((x): x is Extract<MatchEvent, { type: 'combat' }> => x.type === 'combat')!;
      return e.battle.combat.strikes.find((s) => s.side === 'attacker')!.damage;
    });
    return { damage, state };
  };

  it('la tercera lanza azul ya no tiene desventaja contra ella', () => {
    const { damage: [first, second, third], state } = hits(3);
    expect(second).toBe(first);
    expect(third).toBeGreaterThan(first!);
    // Al turno siguiente vuelve a contar desde cero.
    expect([at(m, 'blue-0', state).used, at(m, 'blue-0', nextTurn(m, state)).used]).toEqual([{ '#triangle': 2 }, {}]);
  });
});

it('Kia Staff refinada: ya no da nada al aliado con menos HP que esté a 4 casillas', () => {
  const start = (weapon: string) => {
    const m = setUp([{ at: 'a1', id: 'sara-lady-of-loptr', skills: { weapon } }, { at: 'c3' }, { at: 'h3' }, { at: 'h4' }, { at: 'h5' }]);
    return at(m, 'blue-1').bonuses;
  };
  expect(start('kia-staff')).toEqual({ atk: 6, spd: 6 });
  expect(start('kia-staff#skill1')).toEqual({});
});

describe('Gautier Stone: su Style ataca a 3 casillas, solo transformada', () => {
  const m = setUp([{ at: 'c3', id: 'miklan-destitute-rebel', skills: { weapon: 'gautier-stone' } }], [{ at: 'c6' }]);
  const turn = (n: number) => Array.from({ length: n - 1 }).reduce<typeof m.start>((s) => nextTurn(m, s), m.start);

  it('se transforma desde el turno 3, y hasta entonces no lo tiene', () => {
    expect([1, 2, 3].map((n) => styleOf(m, turn(n), 'blue-0')?.style.name)).toEqual([undefined, undefined, 'Thorns of Ruin']);
  });

  it('usado en el turno 3, no está en el 4 y vuelve en el 5; el rival no contraataca', () => {
    const third = turn(3);
    const ready = third.phase === 'blue' ? third : run(m, [over], third);
    const s = run(m, [adjust({ unit: 'blue-0', square: 'c3' }, { unit: 'red-0', square: 'c6' }), attack('blue-0', 'c3', 'red-0', { style: true })], ready);
    expect(at(m, 'red-0', s).hp).toBeLessThan(at(m, 'red-0').hp);
    expect(at(m, 'blue-0', s).hp).toBe(at(m, 'blue-0').hp);
    const fourth = nextTurn(m, s);
    expect([styleOf(m, fourth, 'blue-0'), styleOf(m, nextTurn(m, fourth), 'blue-0')?.style.name]).toEqual([null, 'Thorns of Ruin']);
  });
});

it('Vengeful God habla de Miracle: con Invincible Sister solo actúa lo de ese Special', () => {
  const talent = (special: string) => {
    const m = setUp([{ at: 'c4', id: 'vali-god-of-vengeance', skills: { weapon: 'vengeful-god', special } }], [{ at: 'c6', id: 'norne-the-volunteer', skills: { weapon: 'silver-bow-plus' } }]);
    const dying = adjust({ unit: 'blue-0', hp: 20, specialCount: 0, penalties: { def: 40, res: 40 } }, { unit: 'red-0', bonuses: { atk: 60 } });
    const s = run(m, [move('blue-1', 'b1'), dying, attack('red-0', 'c6', 'blue-0')]);
    return Object.keys(at(m, 'blue-0', s).used).filter((k) => k.endsWith('#combat'));
  };
  expect(talent('miracle')).toEqual(['vengeful-god#combat']);
  expect(talent('invincible-sister')).toEqual(['invincible-sister#combat']);
});
