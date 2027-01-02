/**
 * Las skills de Fimbulvetr: Frigid Tidings, Jörmungandr: Sleepy Celebrant, Amber: Blazing Sunrise y Micaela:
 * Nurturing Spark. Los textos son los de la wiki; los números, hechos a mano.
 */
import { describe, expect, it } from 'vitest';
import { matchUnit, prepareBattle, runBattle, type BattleUnit, type SkillData, type Square } from '../../src/engine';
import type { UnitBuild } from '../../src/engine/types';
import kits from '../../data/catalog/kits.json';
import { ctx } from '../golden/gameData';
import { fighter, neutralBuild, unit } from './fixtures';
import { SWORD, adjust, at, attack, data, move, nextTurn, over, reaches, run, setUp, type Hero } from './map-setup';
import { all, check, foe, side } from './skill-check';

const FIMBULVETR = 'fimbulvetr-frigid-tidings';
const JORMUNGANDR = 'jormungandr-sleepy-celebrant';
const AMBER = 'amber-blazing-sunrise';
const MICAELA = 'micaela-nurturing-spark';
type Slot = keyof UnitBuild['skills'];
/** La skill tal como la lleva la página (también las de data/effects/). */
const real = (id: string, slot: Slot): SkillData => ctx.lookup.hero({ ...neutralBuild(unit(FIMBULVETR)), skills: { [slot]: id } }).skills[0]!;
const kitOf = (id: keyof typeof kits) => Object.entries(kits[id]).map(([slot, s]) => real(s, slot as Slot));
const near = (o: object) => ({ distance: 2, ...o });

describe('en combate', () => {
  it('Winter Camellia: la diferencia de Spd cambia en 10 y el doble de lo que su Def saca al rival', () => {
    const w = real('winter-camellia', 'weapon');
    const own = { stats: all(10), daño: ['all 25'], reduce: ['all 15'], potent: ['100/100/10'] };
    // Def 23 + 10 contra 20 − 5: 18 de diferencia, 10 + 36.
    check(side([w], { stats: { atk: 40, spd: 30, def: 23, res: 20 } }), foe(), { unit: { ...own, diferencia: -46 }, foe: { stats: all(-5), diferencia: 46 } });
    check(side([w], { stats: { atk: 40, spd: 30, def: 3, res: 20 } }), foe(), { unit: { ...own, diferencia: -10 }, foe: { stats: all(-5), diferencia: 10 } });
  });

  it('First Calligraphy: sin nadie al lado o en su primer combate de la fase, 15 de daño, 10 menos y contador −2', () => {
    const w = real('first-calligraphy', 'weapon');
    const more = { stats: all(15), daño: ['all 25', 'all 15'], reduce: ['all 15', 'attacker-special 15', 'all 10'], contador: ['unit-first-attack -2'] };
    check(side([w]), foe(), { unit: more });
    check(side([w], { allies: [near({ distance: 1 })], first: true }), foe(), { unit: more });
    check(side([w], { allies: [near({ distance: 1 })] }), foe(), { unit: { stats: all(15), daño: ['all 25'], reduce: ['all 15', 'attacker-special 15'] } });
  });

  it('Arcane Sheep: contraataca siempre y con su Style hace 10 más', () => {
    const w = real('arcane-sheep', 'weapon');
    const own = { stats: all(16), reduce: ['all 15'], después: ['heal 10'], contraataque: true };
    check(side([w]), foe(), { unit: { ...own, daño: ['all 25'] } });
    check(side([w], { flags: ['style'] }), foe(), { unit: { ...own, daño: ['all 25', 'all 10'] } });
  });

  it('Relaxation Fang: la mitad del daño si inicia, a 4 casillas o más, o en los dos primeros combates que recibe', () => {
    const jormungandr = (situation: object = {}): BattleUnit => ({ unit: unit(JORMUNGANDR), build: neutralBuild(unit(JORMUNGANDR)), skills: [real('relaxation-fang', 'weapon')], situation });
    const rival = fighter(unit('norne-the-volunteer'), ['firesweep-bow-plus'], { greatTalent: { atk: 60 } });
    const hit = (situation: object, distance = 2) => runBattle(rival, jormungandr(situation), { distance }).combat.strikes.find((s) => s.side === 'attacker')!.damage;
    const whole = hit({});
    const half = hit({ firstCombatThisTurn: true });
    expect(whole).toBeGreaterThan(0);
    expect(hit({ flags: ['second-combat'] })).toBe(half);
    expect(hit({}, 4)).toBe(half);
    // El 50 % va después de restar los 15 fijos.
    expect(half).toBe(Math.trunc(whole / 2));
  });

  it('Unwind, Sway Hymn y Demonic Specter', () => {
    check(side([real('unwind', 'a')]), foe(), {
      unit: { stats: [11, 0, 11, 11], daño: ['all 7'], reduce: ['all 7'], contador: ['foe-first-attack -2', 'foe-first-follow-up -2'], después: ['heal 10'] },
    });
    check(side([real('sway-hymn', 'a')]), foe(), { unit: { stats: all(10), daño: ['all 7'], reduce: ['first-attack 7'] } });
    check(side([real('demonic-specter', 'b')]), foe(), { unit: { daño: ['all 15'], reduce: ['all 15'] }, foe: { stats: [-9, -9, 0, -9] } });
  });

  it('Sway Hymn ayuda a los aliados de sus 3 filas o columnas solo si quien la lleva ya actuó', () => {
    const hymn = (o: object) => side([], { allies: [near({ rowsColumns: 3, skills: [real('sway-hymn', 'a')], ...o })] });
    check(hymn({ acted: true }), foe(), { unit: { stats: all(4) } });
    check(hymn({}), foe(), {});
  });

  it('Crafty Riposte: 25 % de la mayor entre Def y Res, y Potent Follow al defender', () => {
    const b = real('crafty-riposte', 'b');
    const stats = { atk: 40, spd: 30, def: 20, res: 41 };
    const both = { daño: ['all 10'], reduce: ['all 10'] };
    const weak = { foe: { stats: [-4, 0, -4, -4], carga: [-1, -1] } };
    check(side([b], { stats }), foe(), { unit: both, ...weak });
    check(side([b], { stats }), foe(), { unit: { ...both, potent: ['50/100/-'] }, ...weak }, { defends: true });
  });

  it('Loving Nurturer: el mayor Great Talent de los aliados en cada stat, hasta 12, y el contador según el de Res', () => {
    const c = real('loving-nurturer', 'c');
    const own = { daño: ['all 7'], reduce: ['all 7'], garantizado: 1 };
    const allies = (...list: object[]) => ({ allies: list.map((greatTalent) => near({ distance: 7, greatTalent })) });
    check(side([c], allies({ atk: 4, spd: 8, def: 14, res: 9 }, { atk: 6, res: 11 })), foe(), { unit: { ...own, stats: [6, 8, 12, 11], contador: ['unit-first-attack -2'] } });
    check(side([c], allies({ res: 20 })), foe(), { unit: { ...own, stats: [0, 0, 0, 12], contador: ['unit-first-attack -3'] } });
    check(side([c]), foe(), { unit: { ...own, tope: ['follow-up 1'] } }, { defends: true });
  });
});

describe('en el mapa', () => {
  const camellia = (more: Partial<Hero> = {}): Hero => ({ id: FIMBULVETR, skills: [real('winter-camellia', 'weapon')], ...more });

  it('Winter Camellia: hielo a 2 casillas justas del rival de menor Def entre los más cercanos y agua en lo demás', () => {
    const m = setUp([camellia({ at: 'd3' })], [{ at: 'd7' }]);
    const of = (id: string) => Object.entries(m.start.veins).filter(([, v]) => v.status === `divine-vein-${id}`).map(([square]) => square).sort();
    expect(of('ice')).toEqual(['b7', 'c6', 'c8', 'd5', 'd9', 'e6', 'e8', 'f7']);
    expect(of('water')).toEqual(['c7', 'd6', 'd7', 'd8', 'e7']);
  });

  it('Winter Camellia: va a las casillas con una Divine Vein a 5 o menos, y atraviesa a los rivales', () => {
    const m = setUp([camellia({ at: 'd3' })], [{ at: 'd7' }]);
    // d8 y c7 están a 5; e8 y b7, a 6.
    expect((['d5', 'c7', 'd8', 'b7', 'e8'] as Square[]).map((s) => reaches(m, 'blue-0', s))).toEqual([true, true, true, false, false]);
  });

  it('First Calligraphy: al empezar y otra vez después de actuar', () => {
    const m = setUp([{ id: AMBER, at: 'c3', skills: [real('first-calligraphy', 'weapon')] }], [{ at: 'c7' }, { at: 'd8' }]);
    const marked = { penalties: { atk: 7, def: 7 }, statuses: ['sabotage', 'exposure'] };
    expect(at(m, 'red-0')).toMatchObject(marked);
    expect(at(m, 'red-1')).toMatchObject(marked);
    const s = run(m, [adjust({ unit: 'red-0', penalties: {}, statuses: [] }), move('blue-0', 'c4')]);
    expect(at(m, 'red-0', s)).toMatchObject(marked);
  });

  it('Loving Nurturer da Great Talent +4 en los stats en que no le sacan más de 10, hasta 12', () => {
    const m = setUp([{ id: MICAELA, at: 'c3', skills: [real('loving-nurturer', 'c')] }, { at: 'c4' }]);
    const gained = at(m, 'blue-1').greatTalent;
    const gap = (['atk', 'spd', 'def', 'res'] as const).filter((k) => (gained[k] ?? 0) === 4);
    expect(gap).toContain('res');
    let s = m.start;
    for (let i = 0; i < 4; i++) s = nextTurn(m, s);
    expect(matchUnit(s, 'blue-1').greatTalent.res).toBe(12);
  });

  it('Loving Nurturer: el tope de 1 vale dos combates por turno entre todo el equipo, también para un aliado con Savior', () => {
    const c = real('loving-nurturer', 'c');
    const save = real('a-d-far-save-3', 'c');
    const m = setUp(
      [{ at: 'c4', skills: [SWORD] }, { at: 'e4', skills: [SWORD] }, { at: 'g4', skills: [SWORD] }],
      [{ id: MICAELA, at: 'c6', skills: [c] }, { id: 'hector-general-of-ostia', at: 'e6', skills: [save] }, { at: 'g6' }],
    );
    const s1 = run(m, [attack('blue-0', 'c5', 'red-0')]);
    expect(s1.sides.red.used).toEqual({ 'loving-nurturer#combat#x2': 1 });
    const s2 = run(m, [over, attack('blue-1', 'e5', 'red-1')], s1);
    expect(s2.sides.red.used).toEqual({ 'loving-nurturer#combat#x2': 2 });
    expect(nextTurn(m, s2).sides.red.used).toEqual({});
    // Gastados los dos, ya no protege, tampoco al aliado con Savior (el rival dobla por Spd).
    const doubles = (state: typeof s1) => {
      const { attacker, defender, rules } = prepareBattle(m, { ...state, phase: 'blue' }, { unit: 'blue-1', to: 'e5', target: 'red-1' });
      return runBattle({ ...attacker, greatTalent: { spd: 50 } }, defender, rules).combat.strikes.filter((k) => k.side === 'attacker' && k.followUp).map((k) => k.parts.cap?.max ?? null);
    };
    expect([doubles(s1), doubles(s2)]).toEqual([[1], [null]]);
    // Un aliado sin Savior no lo gasta.
    expect(run(m, [attack('blue-2', 'g5', 'red-2')]).sides.red.used).toEqual({});
  });
});

it('Reflex y un Briar Save se suman: lo reducido y el 40 % del daño del rival', () => {
  const build = { ...neutralBuild(unit(JORMUNGANDR)), skills: { c: 'a-d-briar-n-save', weapon: 'relaxation-fang' } };
  const back = (statuses: string[], situation: object = {}) => {
    const defender: BattleUnit = { unit: unit(JORMUNGANDR), build, skills: ctx.lookup.hero(build).skills, statuses: statuses.map((s) => data.statusesById.get(s)!), situation };
    const r = runBattle(fighter(unit('alfonse-prince-of-askr'), [SWORD], { greatTalent: { atk: 60 } }), defender);
    const [first, second] = r.combat.strikes;
    return { before: first!.detail.beforeReductions, damage: first!.damage, returned: second!.parts.extra.flatMap((e) => ('kind' in e && e.kind === 'returned' ? [e.amount / 100] : [])) };
  };
  const plain = back([]);
  expect(plain.returned).toEqual([Math.floor(plain.before * 0.4)]);
  const both = back(['reflex']);
  expect(both.returned).toEqual([both.before - both.damage, Math.floor(both.before * 0.4)]);
  // Con el daño del rival al 50 % (Relaxation Fang), las dos cosas salen de la mitad.
  const half = back(['reflex'], { firstCombatThisTurn: true });
  expect(half.returned).toEqual([Math.floor(half.before / 2) - half.damage, Math.floor((half.before / 2) * 0.4)]);
});

it("Crusader's Heir: su Cadenza llega a la zona de su Special, también si otro protegió al rival con Savior", () => {
  const sigurd = ctx.lookup.hero({ ...neutralBuild(unit('sigurd-legacy-of-justice')), skills: { weapon: 'sacred-ambition', special: 'crusaders-heir' } }).skills;
  const save = real('a-d-far-save-3', 'c');
  const near = { ...save, savior: { protects: [{ within: 2, range: 1 }] } } as SkillData;
  const m = setUp([{ id: 'sigurd-legacy-of-justice', at: 'd3', skills: sigurd }], [{ at: 'd5' }, { at: 'e7' }, { at: 'b6' }, { id: 'hector-general-of-ostia', at: 'f5', skills: [near] }]);
  const s = run(m, [adjust({ unit: 'blue-0', specialCount: 0 }, { unit: 'red-3', greatTalent: { def: 90 } }), attack('blue-0', 'd4', 'red-0')]);
  expect([...(s.open?.cadenzaSquares ?? [])].sort()).toEqual(['c5', 'c6', 'c7', 'd5', 'd6', 'd7', 'e5', 'e6', 'e7']);
  expect(s.open?.cadenza).toEqual(['red-0', 'red-1']);
});

it('los cuatro llevan puestas todas sus skills de serie', () => {
  for (const id of [FIMBULVETR, JORMUNGANDR, AMBER, MICAELA] as const) for (const s of kitOf(id)) expect(s.effects.length + ('special' in s && s.special ? 1 : 0), s.id).toBeGreaterThan(0);
});
