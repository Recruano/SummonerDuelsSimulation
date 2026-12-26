/**
 * Camilla: Of Revelation, sus skills y su anillo. Los stats son los de su ficha del juego y los textos, los de la
 * wiki (páginas "Doting Axe", "Dark Inferno", "Trample Drift" y "Decisive Strike"); los números, hechos a mano.
 */
import { describe, expect, it } from 'vitest';
import { createMatch, runBattle, visibleStats, type BattleUnit, type Match, type SituationFlag, type Square } from '../../src/engine';
import type { UnitBuild } from '../../src/engine/types';
import kits from '../../data/catalog/kits.json';
import { ctx } from '../golden/gameData';
import { ALFONSE, fighter, neutralBuild, TEST_FLIER, unit } from './fixtures';
import { INFANTRY, LEFT, RIGHT, ROWS, adjust, at, attack, data, nextTurn, reaches, run } from './map-setup';
import { check, side, special } from './skill-check';

const CAMILLA = 'camilla-of-revelation';
const THEODORA = 'theodora-mighty-queen';
type Kit = UnitBuild['skills'];
const KIT: Kit = kits[CAMILLA];
type Extra = Partial<Omit<BattleUnit, 'unit' | 'skills'>>;
/** Una unidad con esas skills, tal como las lleva en la página (también las de data/effects/). */
const wearing = (id: string, skills: Kit, extra: Extra = {}): BattleUnit => {
  const build = { ...neutralBuild(unit(id)), skills };
  return { unit: unit(id), build, skills: ctx.lookup.hero(build).skills, ...extra };
};
const camilla = (extra: Extra = {}, skills = KIT) => wearing(CAMILLA, skills, extra);
const flags = (...list: SituationFlag[]) => ({ situation: { flags: list } });

describe('Camilla: Of Revelation', () => {
  it('su ficha a nivel 40 es la del juego', () => {
    const c = camilla();
    expect(visibleStats(c.unit, c.build, c.skills)).toEqual({ hp: 40, atk: 64, spd: 49, def: 47, res: 21 });
  });

  it('gana 4 de Spd con ventaja y pierde 4 de HP con desventaja; lo demás, 3', () => {
    const none = visibleStats(unit(CAMILLA), neutralBuild(unit(CAMILLA)), []);
    const change = (what: 'asset' | 'flaw') =>
      (['hp', 'atk', 'spd', 'def', 'res'] as const).map((k) => {
        const other = k === 'hp' ? 'res' : 'hp';
        const build = { ...neutralBuild(unit(CAMILLA)), asset: what === 'asset' ? k : other, flaw: what === 'flaw' ? k : other };
        return visibleStats(unit(CAMILLA), build, [])[k] - none[k];
      });
    expect(change('asset')).toEqual([3, 3, 4, 3, 3]);
    expect(change('flaw')).toEqual([-4, -3, -3, -3, -3]);
  });

  it('su equipo de serie es el de la ficha', () => {
    expect(KIT).toEqual({ weapon: 'doting-axe', special: 'dark-inferno', a: 'trample-drift', b: 'decisive-strike-4', c: 'null-uplift-a-s' });
    // Cooldown 3, y 2 con su arma: el que enseña el juego.
    expect(runBattle(camilla(), fighter(ALFONSE, [])).attacker.specialMaxCooldown).toBe(2);
  });
});

describe('Dark Inferno', () => {
  // Alfonse no lleva nada: su Def es la de su ficha.
  const foe = (extra: Partial<BattleUnit> = {}) => fighter(ALFONSE, [], extra);
  const def = visibleStats(ALFONSE, neutralBuild(ALFONSE), []).def;
  const base = Math.trunc((64 - def) * 1.5);

  it('el daño de área suma lo de su kit: 25 del hacha, 15 de Decisive Strike y 7 + 5 de Trample Drift', () => {
    expect(runBattle(camilla({ specialCount: 0 }), foe()).aoeDamage).toBe(base + 25 + 15 + 7 + 5);
    // Contra un volador sin terreno especial cerca no están los 5 últimos.
    const flier = visibleStats(TEST_FLIER, neutralBuild(TEST_FLIER), []).def;
    expect(runBattle(camilla({ specialCount: 0 }), fighter(TEST_FLIER, [])).aoeDamage).toBe(Math.trunc((64 - flier) * 1.5) + 47);
  });

  it('con el contador en 1 salta si se movió antes de atacar (Trample Drift)', () => {
    expect(runBattle(camilla({ specialCount: 1 }), foe(), { spacesMoved: 0 }).aoeDamage).toBeNull();
    expect(runBattle(camilla({ specialCount: 1 }), foe(), { spacesMoved: 1 }).aoeDamage).toBe(base + 52);
    expect(runBattle(camilla({ specialCount: 2 }), foe(), { spacesMoved: 3 }).aoeDamage).toBeNull();
  });

  it('se activa también con el Style del hacha, que solo cambia el alcance; con Cadenza, no', () => {
    const at2 = { distance: 2 };
    expect(runBattle(camilla({ specialCount: 0, ...flags('style') }), foe(), at2).aoeDamage).toBe(base + 52);
    expect(runBattle(camilla({ specialCount: 0, ...flags('cadenza') }), foe(), at2).aoeDamage).toBeNull();
    // Los Styles que atacan de lejos sin moverse sí lo impiden: lo dice su texto.
    const still = wearing(THEODORA, { weapon: 'mahadus-spear', special: 'blazing-flame' }, { specialCount: 0, ...flags('style') });
    expect(runBattle(still, foe(), { distance: 4 }).aoeDamage).toBeNull();
    expect(runBattle({ ...still, situation: {} }, foe()).aoeDamage).not.toBeNull();
    // Nine-Sky Strike trae su propio Style, que solo sirve con ese Special de área listo.
    const eshmel = wearing('eshmel-pale-raven-herald', kits['eshmel-pale-raven-herald'], { specialCount: 0, ...flags('style') });
    expect(runBattle(eshmel, foe(), { distance: 3 }).aoeDamage).not.toBeNull();
  });

  it('su primer doble suma el 60 % de su Spd si el Special estaba listo, se activó o es una Cadenza', () => {
    const kit = (ready: boolean, ...list: SituationFlag[]) =>
      runBattle(camilla({ specialCount: ready ? 0 : 2, ...flags(...list) }), foe({ hp: 40 })).attacker.skills.damage.boosts.filter((b) => b.on === 'first-follow-up');
    const spd = runBattle(camilla(), foe()).attacker.combatStats.spd;
    expect(kit(false)).toEqual([]);
    for (const list of [kit(true), kit(false, 'cadenza')]) expect(list).toMatchObject([{ amount: Math.trunc(spd * 0.6) * 100 }]);
  });
});

describe('Doting Axe', () => {
  it('el daño del combate cuenta los efectos del rival y los de quien está a 2 casillas de él, × 3 y mínimo 25', () => {
    const boosts = (own: string[], near: string[], distance = 2) => {
      const foe = fighter(ALFONSE, [], {
        statuses: own.map((id) => data.statusesById.get(id)!),
        situation: { allies: [{ distance, moveType: 'infantry', weaponType: 'red-sword', bonusEffects: near.length, penaltyEffects: 0 }] },
      });
      return runBattle(camilla({}, { weapon: 'doting-axe' }), foe).attacker.skills.damage.boosts.map((b) => b.amount / 100);
    };
    expect(boosts(['panic', 'dodge'], [])).toEqual([25]);
    expect(boosts(['panic', 'dodge', 'gravity', 'discord', 'incited'], ['a', 'b', 'c', 'd'])).toEqual([27]);
    expect(boosts(['panic', 'dodge', 'gravity', 'discord', 'incited'], ['a', 'b', 'c', 'd'], 3)).toEqual([25]);
  });

  it('los 25 del Special de área no suman a los golpes, y con el Style hace 10 más y usa la menor entre Def y Res', () => {
    const alone = runBattle(camilla({}, { weapon: 'doting-axe' }), fighter(ALFONSE, [])).attacker;
    expect(alone.combatChanges).toEqual({ atk: 15, spd: 15, def: 15, res: 15 });
    expect(alone.skills.damage.boosts.map((b) => [b.on, b.amount / 100])).toEqual([['all', 25]]);
    expect(alone.skills.damage.flatReductions.map((b) => [b.on, b.amount / 100])).toEqual([['all', 15], ['attacker-special', 15]]);
    const styled = runBattle(camilla(flags('style')), fighter(ALFONSE, []), { distance: 2 }).attacker.skills;
    expect(styled.damage.boosts.map((b) => b.amount / 100)).toContain(10);
    expect(styled.damage.lowerDefense).toBe(true);
    expect(runBattle(camilla(), fighter(ALFONSE, [])).attacker.skills.damage.lowerDefense).toBe(false);
  });
});

describe('Decisive Strike', () => {
  const against = (id: string, foeFlags: SituationFlag[], extra: Extra = {}, special?: string) =>
    runBattle(camilla(extra, { weapon: 'doting-axe', b: id, ...(special ? { special } : {}) }), fighter(ALFONSE, [], flags(...foeFlags))).attacker.skills;

  it('Potent Follow y el daño de más, solo si el rival ya combatió en el mapa o le alcanzó un Special de área', () => {
    const potent = (id: string, ...list: SituationFlag[]) => against(id, list).potent;
    expect(potent('decisive-strike-4')).toEqual([]);
    for (const flag of ['fought', 'fought-before', 'area-hit'] as const) {
      expect([1, 2, 3, 4].map((n) => potent(`decisive-strike-${n}`, flag)), flag).toMatchObject([
        [{ percent: 20, percentNoFollowUp: 40 }],
        [{ percent: 30, percentNoFollowUp: 60 }],
        [{ percent: 40, percentNoFollowUp: 80 }],
        [{ percent: 50, percentNoFollowUp: 100 }],
      ]);
    }
  });

  it('cuenta el Special de área que la unidad acaba de activar, salvo si quien defiende estaba fuera de la zona', () => {
    expect(against('decisive-strike-4', [], { specialCount: 0 }, 'blazing-flame').potent).toHaveLength(1);
    expect(against('decisive-strike-4', ['out-of-area'], { specialCount: 0 }, 'blazing-flame').potent).toEqual([]);
    expect(against('decisive-strike-4', [], { specialCount: 1 }, 'blazing-flame').potent).toEqual([]);
  });
});

describe('Emblem Camilla', () => {
  it('suma 4 por punto de cooldown a los Specials que se activan al atacar, y Atk/Spd +5 según el rival o el terreno', () => {
    const foe = (moveType: 'infantry' | 'armored' | 'cavalry' | 'flying') => side([], { moveType });
    const own = side(['emblem-camilla'], special('offensive', 4));
    for (const move of ['infantry', 'armored'] as const) check(own, foe(move), { unit: { stats: [5, 5, 0, 0], daño: ['attacker-special 16'] } });
    for (const move of ['cavalry', 'flying'] as const) check(own, foe(move), { unit: { daño: ['attacker-special 16'] } });
    check(side(['emblem-camilla'], { ...special('offensive', 4), flags: ['terrain-nearby'] }), foe('flying'), { unit: { stats: [5, 5, 0, 0], daño: ['attacker-special 16'] } });
  });
});

describe('en el mapa', () => {
  interface Hero {
    readonly at: Square;
    readonly id?: string;
    readonly skills?: Kit;
  }
  /** Los que falten hasta 5 van a sus salidas. */
  const setUp = (blue: readonly Hero[], red: readonly Hero[] = [], rows: readonly string[] = ROWS): Match => {
    const team = (list: readonly Hero[], starts: readonly Square[]) =>
      starts.map((square, i) => {
        const { id = INFANTRY, skills = {}, ...own } = list[i] ?? { at: square };
        return { build: { ...neutralBuild(unit(id)), skills }, square: own.at };
      });
    return createMatch({ map: { rows }, teams: { blue: team(blue, LEFT), red: team(red, RIGHT) } }, ctx.lookup);
  };
  const lady = (square: Square): Hero => ({ at: square, id: CAMILLA, skills: KIT });

  it('al empezar el turno: contador, estados, Gallop, y Panic, Discord y Haze a los más cercanos', () => {
    const m = setUp([lady('a1'), { at: 'c1' }, { at: 'f1' }], [{ at: 'a6' }, { at: 'b7' }, { at: 'h10' }]);
    expect(at(m, 'blue-0').specialCount).toBe(1);
    expect([...at(m, 'blue-0').statuses].sort()).toEqual(['gallop', 'halves-non-special-damage-reduction', 'truly-incited']);
    expect([...at(m, 'blue-1').statuses].sort()).toEqual(['halves-non-special-damage-reduction', 'truly-incited']);
    expect(at(m, 'blue-2').statuses).toEqual([]);
    for (const id of ['red-0', 'red-1']) expect([...at(m, id).statuses].sort(), id).toEqual(['discord', 'panic']);
    expect(at(m, 'red-2').statuses).toEqual([]);
    expect(m.start.veins.a6).toMatchObject({ status: 'divine-vein-haze', side: 'blue' });
    expect([m.start.veins.a4 !== undefined, m.start.veins.b5 !== undefined, m.start.veins.d6 !== undefined]).toEqual([true, true, false]);
  });

  it('se quita las penalizaciones que traía al empezar el turno siguiente', () => {
    const m = setUp([lady('a1')], [{ at: 'h10' }]);
    const s = run(m, [adjust({ unit: 'blue-0', statuses: ['panic', 'gravity'], penalties: { atk: 7 } })]);
    const next = at(m, 'blue-0', nextTurn(m, s));
    expect(next.penalties).toEqual({});
    expect(next.statuses.filter((x) => x === 'panic' || x === 'gravity')).toEqual([]);
  });

  it('en el turno 1 puede moverse y activar el Special, que alcanza a los de alrededor y los deja listos para la Cadenza', () => {
    // Al lado del objetivo hay otro; el tercero está lejos de la zona.
    const m = setUp([lady('d2')], [{ at: 'd6' }, { at: 'e6' }, { at: 'd8' }]);
    const s = run(m, [adjust(...['red-0', 'red-1', 'red-2'].map((unit) => ({ unit, hp: 40 }))), attack('blue-0', 'd5', 'red-0')]);
    expect([at(m, 'red-0', s).areaHit, at(m, 'red-1', s).areaHit, at(m, 'red-2', s).areaHit]).toEqual([true, true, false]);
    expect([...at(m, 'red-1', s).statuses].sort()).toEqual(['discord', 'panic']);
    // red-1 está a 2 casillas y solo le alcanzó el área.
    expect(s.open?.cadenza).toContain('red-1');
    const cleared = nextTurn(m, run(m, [{ type: 'end-cadenza' }], s));
    expect(at(m, 'red-1', cleared).areaHit).toBe(false);
  });

  it('su Cadenza no llega a quien ni combatió ni recibió el área, aunque esté a 2 casillas', () => {
    const m = setUp([lady('d2')], [{ at: 'd6' }, { at: 'f5' }]);
    // Con el contador en 2 no hay Special de área: red-1, a 2 casillas, no entró en nada.
    const s = run(m, [adjust({ unit: 'blue-0', specialCount: 2 }), attack('blue-0', 'd5', 'red-0')]);
    expect([at(m, 'red-0', s).areaHit, at(m, 'red-1', s).areaHit]).toEqual([false, false]);
    expect(s.open?.cadenza ?? []).not.toContain('red-1');
    // Si ya había combatido, sí.
    const m2 = setUp([lady('d2'), { at: 'g4', skills: { weapon: 'silver-sword-plus' } }], [{ at: 'd6' }, { at: 'f5' }]);
    const s2 = run(m2, [attack('blue-1', 'g5', 'red-1'), { type: 'end-turn' }, adjust({ unit: 'blue-0', specialCount: 2 }), attack('blue-0', 'd5', 'red-0')]);
    expect(s2.open?.cadenza).toContain('red-1');
  });

  it('su anillo da Leap, 1 casilla más y terreno sin freno', () => {
    const ring = setUp([{ at: 'a1', skills: { emblem: 'emblem-camilla' } }]);
    const plain = setUp([{ at: 'a1' }]);
    expect([...at(ring, 'blue-0').statuses].sort()).toEqual(['mobility-increased', 'traverse-terrain']);
    expect([reaches(ring, 'blue-0', 'd1'), reaches(plain, 'blue-0', 'd1')]).toEqual([false, false]);
    expect([reaches(ring, 'blue-0', 'a4'), reaches(plain, 'blue-0', 'a4')]).toEqual([true, false]);
  });
});
