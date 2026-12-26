/**
 * El combate en el mapa: lo que el tablero le cuenta a runBattle (situación,
 * temporada, Savior y Specials de área) y lo que el combate deja en él.
 */
import { describe, expect, it } from 'vitest';
import {
  applyStep,
  createMatch,
  findSavior,
  matchUnit,
  prepareBattle,
  runBattle,
  specialAreaSquares,
  type AllySupportPair,
  type BattleOrder,
  type Match,
  type MatchSetup,
  type MatchState,
  type MatchStep,
  type PassiveSkillData,
  type SeasonElement,
  type SkillData,
  type SkillEffectBlock,
  type SpecialArea,
  type SpecialSkillData,
  type Square,
  type UnitBuild,
  type UnitChange,
} from '../../src/engine';
import { loadGameData } from '../../src/data';
import { neutralBuild, skill, unit } from './fixtures';

const data = loadGameData();

const INFANTRY = 'alfonse-prince-of-askr'; // espada, alcance 1
const ARCHER = 'norne-the-volunteer'; // arco, alcance 2
const ARMOR = 'hector-general-of-ostia';
const FLIER = 'altena-luminous-rider';
const LEGEND = 'dimitri-echoing-roar'; // Viento: HP +3 y Spd +3
const MYTHIC = 'alfador-celestial-king';
/** Todo llano menos agua en g5; las esquinas a9–b10 y g1–h2 quedan fuera. */
const ROWS = ['xx......', 'xx......', '........', '........', '........', '......W.', '........', '........', '......xx', '......xx'];

/** Un héroe de prueba: unidad, casilla y skills (por id o inventadas). */
interface Hero {
  readonly at: Square;
  readonly id?: string;
  readonly skills?: readonly (string | SkillData)[];
  readonly build?: Partial<UnitBuild>;
}

const passive = (id: string, more: Partial<PassiveSkillData>): PassiveSkillData => ({
  id, name: id, wikiPage: '(ficticio)', slot: 'c', exclusive: false, canUseWeapon: null, canUseMove: null, sacredSeal: false, effects: [], ...more,
}) as PassiveSkillData;
const effects = (id: string, ...blocks: SkillEffectBlock[]) => passive(id, { effects: blocks });
const after = (id: string, then: Extract<SkillEffectBlock, { when: 'after-combat' }>['then'], more: object = {}) => effects(id, { when: 'after-combat', then, ...more } as SkillEffectBlock);
const area = (shape: SpecialArea): SpecialSkillData => ({ ...(skill('rising-wind') as SpecialSkillData), id: 'test-area', special: { trigger: 'before-combat', multiplierPercent: 100, area: shape } });

const LEFT: readonly Square[] = ['a1', 'b1', 'c1', 'd1', 'e1'];
const RIGHT: readonly Square[] = ['h10', 'g10', 'f10', 'e10', 'd10'];

interface Options {
  readonly season?: readonly SeasonElement[];
  readonly blueSupports?: readonly AllySupportPair[];
}

/** Partida con esos héroes; los que falten hasta 5 van a sus salidas, lejos. */
function setUp(blue: readonly Hero[], red: readonly Hero[], { season = [], blueSupports = [] }: Options = {}): Match {
  const heroes = new Map<UnitBuild, { unit: ReturnType<typeof unit>; build: UnitBuild; skills: readonly SkillData[] }>();
  const team = (list: readonly Hero[], starts: readonly Square[]) =>
    starts.map((start, i) => {
      const { at = start, id = INFANTRY, skills = [], build: extra = {} } = list[i] ?? {};
      const data = unit(id);
      const build = { ...neutralBuild(data), ...extra };
      heroes.set(build, { unit: data, build, skills: skills.map((s) => (typeof s === 'string' ? skill(s) : s)) });
      return { build, square: at };
    });
  const setup: MatchSetup = { map: { rows: ROWS }, teams: { blue: team(blue, LEFT), red: team(red, RIGHT) }, season, supports: { blue: blueSupports } };
  return createMatch(setup, { hero: (b) => heroes.get(b)!, status: (id) => data.statusesById.get(id) });
}

const run = (m: Match, steps: readonly MatchStep[], from: MatchState = m.start) => steps.reduce((s, step) => applyStep(m, s, step).state, from);
const adjust = (...changes: UnitChange[]): MatchStep => ({ type: 'adjust', changes });
const attack = (unitId: string, to: Square, target: string, more: object = {}): MatchStep => ({ type: 'attack', unit: unitId, to, target, free: true, ...more });
const prepare = (m: Match, order: BattleOrder, state = m.start) => prepareBattle(m, state, order);
const fight = (m: Match, order: BattleOrder, state = m.start) => {
  const p = prepare(m, order, state);
  return { ...p, battle: runBattle(p.attacker, p.defender, p.rules) };
};
const SWORD = 'silver-sword-plus';

describe('situación desde el tablero', () => {
  const order: BattleOrder = { unit: 'blue-0', to: 'c5', target: 'red-0' };

  it('las distancias se cuentan con quien ataca ya en su casilla', () => {
    const m = setUp([{ at: 'c4', skills: [SWORD] }, { at: 'b5' }, { at: 'a2' }], [{ at: 'c6' }, { at: 'd7' }]);
    const { attacker, defender } = prepare(m, order);
    expect(attacker.situation?.allies?.slice(0, 2)).toMatchObject([
      { id: 'blue-1', distance: 1, rowsColumns: 1, foeDistance: 2, foeRowsColumns: 3 },
      { id: 'blue-2', distance: 5, foeDistance: 6 },
    ]);
    expect(defender.situation?.allies?.[0]).toMatchObject({ id: 'red-1', distance: 2, foeDistance: 3 });
    expect(attacker.situation?.foes?.map((f) => f.id)).not.toContain('red-0');
    expect(attacker.situation).toMatchObject({ isCaptain: true, firstCombatThisTurn: true });
  });

  it('el aura de un aliado llega hasta su distancia', () => {
    const spur = effects('spur', { when: 'during-combat', aura: { to: 'allies', within: 2 }, then: [{ type: 'stat-boost', stats: { atk: 4 } }] });
    const atk = (at: Square) => fight(setUp([{ at: 'c4', skills: [SWORD] }, { at, skills: [spur] }], [{ at: 'c6' }]), order).battle.attacker.combatChanges.atk;
    expect([atk('b4'), atk('a4')]).toEqual([4, 0]); // a 2 y a 3 casillas de c5
  });

  it("Time's Grip calla las auras de quien lo sufre, y Anathema llega a los rivales de sus aliados", () => {
    const spur = effects('spur', { when: 'during-combat', aura: { to: 'allies', within: 2 }, then: [{ type: 'stat-boost', stats: { atk: 4 } }] });
    const m = setUp([{ at: 'c4', skills: [SWORD] }, { at: 'b5', skills: [spur] }], [{ at: 'c6' }]);
    const change = (status: string) => {
      const { battle } = fight(m, order, run(m, [adjust({ unit: 'blue-1', statuses: [status] })]));
      return [battle.attacker.combatChanges.atk, battle.defender.combatChanges.def];
    };
    expect(change('dodge')).toEqual([4, 0]);
    expect(change('times-grip')).toEqual([0, 0]);
    expect(change('anathema')).toEqual([4, -4]);
  });

  it('Ally Support mira la distancia de la pareja', () => {
    const support = (at: Square, rank: AllySupportPair['rank']) =>
      fight(setUp([{ at: 'c4', skills: [SWORD] }, { at }], [{ at: 'c6' }], { blueSupports: [{ heroes: [0, 1], rank }] }), order).battle.attacker.combatChanges;
    expect(support('b5', 'S')).toMatchObject({ atk: 2, spd: 2, def: 2, res: 2 });
    expect(support('a2', 'S')).toMatchObject({ atk: 0, spd: 0 });
    expect(support('a2', 'S+')).toMatchObject({ atk: 2, spd: 2 });
  });

  it('lo que ya pasó en el turno', () => {
    const m = setUp([{ at: 'c4', skills: [SWORD] }, { at: 'd6', skills: [SWORD] }], [{ at: 'c6', skills: [SWORD] }, { at: 'f6', skills: [SWORD] }]);
    const flags = (state: MatchState, o: BattleOrder) => {
      const p = prepare(m, o, state);
      return { attacker: p.attacker.situation?.flags ?? [], defender: p.defender.situation?.flags ?? [], first: p.defender.situation?.firstCombatThisTurn };
    };
    const second = { unit: 'blue-1', to: 'd6', target: 'red-0' } as const;
    const once = run(m, [attack('blue-0', 'c5', 'red-0')]);
    expect(flags(m.start, second).defender).not.toContain('fought');
    expect(flags(once, second).defender).toEqual(expect.arrayContaining(['fought', 'second-combat', 'team-fought']));
    expect(flags(once, second).first).toBe(false);
    expect(flags(once, second).attacker).toEqual(expect.arrayContaining(['team-fought', 'foe-in-line']));
    expect(flags(once, second).attacker).not.toContain('fought');
  });

  it('«ya actuó» sigue valiendo aunque recupere la acción, con lo que sea', () => {
    const m = setUp([{ at: 'c4', skills: [SWORD] }, { at: 'b5' }, { at: 'b4' }], [{ at: 'c6' }, { at: 'h9' }]);
    const wait = (id: string, to: Square): MatchStep => ({ type: 'move', unit: id, to });
    const acted = (state: MatchState) => prepare(m, order, state).attacker.situation?.allies?.find((a) => a.id === 'blue-1')?.acted;
    const waited = run(m, [wait('blue-1', 'b5')]);
    expect([acted(m.start), acted(waited)]).toEqual([false, true]);
    expect(acted(run(m, [adjust({ unit: 'blue-1', acted: false })], waited))).toBe(true);
    const danced = run(m, [wait('red-1', 'h9'), { type: 'assist', unit: 'blue-2', to: 'b4', target: 'blue-1', refresh: true }], waited);
    expect(matchUnit(danced, 'blue-1')).toMatchObject({ acted: false, hasActed: true });
    expect(acted(danced)).toBe(true);
  });

  it('una Divine Vein ayuda a quien la puso (Stone) o perjudica al rival (las demás)', () => {
    const m = setUp([{ at: 'c4', skills: [SWORD] }], [{ at: 'c6' }]);
    const def = (status: string, side: 'blue' | 'red') => {
      const state = run(m, [{ type: 'adjust', changes: [], veins: { c6: { status, side } } }]);
      return fight(m, order, state).battle.defender.combatChanges.def;
    };
    expect([def('divine-vein-stone', 'red'), def('divine-vein-stone', 'blue')]).toEqual([6, 0]);
    expect([def('divine-vein-haze', 'red'), def('divine-vein-haze', 'blue')]).toEqual([0, -5]);
  });
});

describe('temporada y Pair Up', () => {
  const hp = (m: Match, id: string) => m.heroes.get(id)!.maxHp;
  const team = (dimitri: Partial<UnitBuild> = {}): Hero[] => [{ at: 'a1', id: LEGEND, build: dimitri }, { at: 'b1' }];

  it('un legendario de la temporada da sus stats a los demás, sin importar qué bendición lleven', () => {
    const [on, off] = [setUp(team(), [], { season: ['fire', 'wind'] }), setUp(team(), [], { season: ['water', 'earth'] })];
    expect(hp(on, 'blue-1') - hp(off, 'blue-1')).toBe(3);
    expect(on.heroes.get('blue-1')!.build.blessingBonus).toEqual({ hp: 3, spd: 3 });
    expect(hp(on, 'blue-0')).toBe(hp(off, 'blue-0')); // a él, no
    expect(hp(on, 'red-1')).toBe(hp(off, 'red-1')); // ni al otro equipo
  });

  it('dos legendarios de la temporada se suman', () => {
    const m = setUp([{ at: 'a1', id: LEGEND }, { at: 'b1', id: LEGEND }, { at: 'c1' }], [], { season: ['fire', 'wind'] });
    expect(m.heroes.get('blue-2')!.build.blessingBonus).toEqual({ hp: 6, spd: 6 });
    expect(m.heroes.get('blue-1')!.build.blessingBonus).toBeUndefined();
  });

  it('un mítico recibe los de su bendición, si es la del legendario y de la temporada; sin ella, nada', () => {
    const bonus = (blessing?: SeasonElement, season: readonly SeasonElement[] = ['fire', 'wind']) =>
      setUp([{ at: 'a1', id: LEGEND }, { at: 'b1', id: MYTHIC, build: { ...(blessing && { blessing }) } }], [], { season }).heroes.get('blue-1')!.build.blessingBonus;
    expect([bonus(), bonus('fire'), bonus('wind'), bonus('wind', ['fire', 'water'])]).toEqual([undefined, undefined, { hp: 3, spd: 3 }, undefined]);
  });

  it('los stats de Pair Up solo cuentan en su temporada', () => {
    const atk = (season: readonly SeasonElement[]) => setUp(team({ pairUp: { atk: 4 } }), [], { season }).heroes.get('blue-0')!.build.pairUp;
    expect([atk(['wind']), atk(['fire'])]).toEqual([{ atk: 4 }, undefined]);
  });

  it('cada héroe, una sola pareja de apoyo', () => {
    expect(() => setUp([], [], { blueSupports: [{ heroes: [0, 1], rank: 'S' }, { heroes: [1, 2], rank: 'S' }] })).toThrow('una sola pareja');
  });
});

describe('Savior', () => {
  const near = passive('near-save', { savior: { protects: [{ within: 2, range: 1 }] } });
  const order: BattleOrder = { unit: 'blue-0', to: 'c5', target: 'red-0' };
  const guarded = (...savers: Hero[]) => setUp([{ at: 'c4', skills: [SWORD] }], [{ at: 'c6' }, ...savers]);
  const who = (m: Match, state = m.start, style = false) => findSavior(m, state, 'blue-0', 'red-0', style);

  it('protege a su distancia y contra su alcance', () => {
    expect(who(guarded({ at: 'd7', id: ARMOR, skills: [near] }))).toBe('red-1');
    expect(who(guarded({ at: 'd8', id: ARMOR, skills: [near] }))).toBeNull();
    const far = setUp([{ at: 'c4', id: ARCHER, skills: ['brave-bow-plus'] }], [{ at: 'c6' }, { at: 'd7', id: ARMOR, skills: [near] }]);
    expect(who(far)).toBeNull();
  });

  it('si dos pueden proteger al mismo, no lo protege ninguno', () => {
    expect(who(guarded({ at: 'd7', id: ARMOR, skills: [near] }, { at: 'b7', id: ARMOR, skills: [near] }))).toBeNull();
  });

  it('Undefended en el rival y Savior por un estado', () => {
    const m = guarded({ at: 'd7', id: ARMOR, skills: [near] }, { at: 'h3', id: ARMOR });
    expect(who(m, run(m, [adjust({ unit: 'red-0', statuses: ['undefended'] })]))).toBeNull();
    const byStatus = guarded({ at: 'd7', id: ARMOR });
    expect(who(byStatus, run(byStatus, [adjust({ unit: 'red-1', statuses: ['assign-decoy'] })]))).toBe('red-1');
  });

  it('combate quien protege, en la casilla del protegido, y nadie cambia de sitio', () => {
    const lunge = after('lunge', [{ type: 'move', move: 'swap' }]);
    const m = setUp([{ at: 'c4', skills: [SWORD, lunge] }], [{ at: 'c6' }, { at: 'd7', id: ARMOR, skills: [near, 'silver-axe-plus'] }, { at: 'c7' }]);
    const p = prepare(m, order);
    expect([p.defenderId, p.protectedId]).toEqual(['red-1', 'red-0']);
    expect(p.defender.situation?.flags).toContain('savior');
    // Junto al protegido y, desde su casilla, a 1 de c7.
    expect(p.defender.situation?.allies?.slice(0, 2)).toMatchObject([{ id: 'red-0', distance: 1 }, { id: 'red-2', distance: 1 }]);
    const s = run(m, [attack('blue-0', 'c5', 'red-0')]);
    expect(matchUnit(s, 'red-0').hp).toBe(m.heroes.get('red-0')!.maxHp);
    expect(matchUnit(s, 'red-1').hp).toBeLessThan(m.heroes.get('red-1')!.maxHp);
    expect(['blue-0', 'red-0', 'red-1'].map((id) => matchUnit(s, id).square)).toEqual(['c5', 'c6', 'd7']);
    expect(matchUnit(s, 'red-1').defenses).toBe(1);
  });

  it('el Special de área va antes: daña al protegido, y a quien protege solo si estaba en la zona', () => {
    const strike = (shape: SpecialArea) => {
      const m = setUp([{ at: 'c4', skills: [SWORD, area(shape)] }], [{ at: 'c6' }, { at: 'd7', id: ARMOR, skills: [near] }]);
      const state = run(m, [adjust({ unit: 'blue-0', specialCount: 0 })]);
      const event = applyStep(m, state, attack('blue-0', 'c5', 'red-0')).events.find((e) => e.type === 'combat')!;
      return { hits: event.area?.hits.map((h) => h.unit), aoe: event.battle.aoeDamage, flags: prepare(m, order, state).defender.situation?.flags };
    };
    const only = strike(['t']);
    expect(only).toMatchObject({ hits: ['red-0'], aoe: 0 });
    expect(only.flags).toContain('out-of-area');
    const both = strike(['.x', 't.']);
    expect(both.hits).toEqual(['red-0', 'red-1']);
    expect(both.aoe).toBeGreaterThan(0);
  });
});

describe('Specials de área', () => {
  const CROSS: SpecialArea = ['.x.', 'xtx', '.x.'];
  const LINE: SpecialArea = { straight: ['x', 't', 'u'], diagonal: ['.x', 't.'] };
  const list = (squares: ReadonlySet<Square>) => [...squares].sort();

  it('la zona se dibuja alrededor del rival y no sale del tablero', () => {
    expect(list(specialAreaSquares(CROSS, 'c4', 'c5'))).toEqual(['b5', 'c4', 'c5', 'c6', 'd5']);
    expect(list(specialAreaSquares(CROSS, 'b1', 'a1'))).toEqual(['a1', 'a2', 'b1']);
  });

  it('las que dependen de la dirección giran con el ataque', () => {
    expect(list(specialAreaSquares(LINE, 'c4', 'c5'))).toEqual(['c5', 'c6']);
    expect(list(specialAreaSquares(LINE, 'c6', 'c5'))).toEqual(['c4', 'c5']);
    expect(list(specialAreaSquares(LINE, 'b5', 'c5'))).toEqual(['c5', 'd5']);
    expect(list(specialAreaSquares(LINE, 'd5', 'c5'))).toEqual(['b5', 'c5']);
    expect(list(specialAreaSquares(LINE, 'b4', 'c5'))).toEqual(['c5', 'd6']);
    expect(list(specialAreaSquares(LINE, 'd6', 'c5'))).toEqual(['b4', 'c5']);
  });

  it('daña a todos los rivales de la zona, cada uno con su Def, sin derrotarlos; a los aliados, no', () => {
    const m = setUp([{ at: 'c4', skills: [SWORD, area(CROSS)] }, { at: 'b6' }], [{ at: 'c6' }, { at: 'd6', id: ARMOR }, { at: 'c7' }, { at: 'f6' }]);
    const state = run(m, [adjust({ unit: 'blue-0', specialCount: 0 }, { unit: 'red-2', hp: 3 })]);
    const s = run(m, [attack('blue-0', 'c5', 'red-0')], state);
    const lost = (id: string) => matchUnit(state, id).hp - matchUnit(s, id).hp;
    const { atk } = fight(m, { unit: 'blue-0', to: 'c5', target: 'red-0' }).battle.attacker.statsBeforeCombat;
    const { def } = fight(m, { unit: 'blue-0', to: 'd5', target: 'red-1' }).battle.defender.statsBeforeCombat;
    expect(lost('red-1')).toBe(Math.max(0, atk - def));
    expect(matchUnit(s, 'red-2').hp).toBe(1);
    expect([lost('red-3'), lost('blue-1')]).toEqual([0, 0]);
    expect(matchUnit(s, 'blue-0').specialCount).toBeGreaterThan(0);
  });

  it('sin el Special listo no hay zona', () => {
    const m = setUp([{ at: 'c4', skills: [SWORD, area(CROSS)] }], [{ at: 'c6' }, { at: 'd6' }]);
    expect(prepare(m, { unit: 'blue-0', to: 'c5', target: 'red-0' }).area).toBeNull();
  });
});

describe('después del combate', () => {
  const near2 = { who: 'foes', around: 'foe', within: 2 } as const;
  const hit = attack('blue-0', 'c5', 'red-0');

  it('Smoke llega a los rivales cercanos del objetivo, no a él; el daño no derrota', () => {
    const smoke = after('smoke', [{ type: 'stat-penalty', target: near2, stats: { def: 7 } }, { type: 'damage', target: near2, amount: 7 }, { type: 'special-count', target: near2, change: 1 }]);
    const m = setUp([{ at: 'c4', skills: [SWORD, smoke] }], [{ at: 'c6' }, { at: 'd7', skills: ['moonbow'] }, { at: 'c9' }, { at: 'b6' }]);
    const s = run(m, [adjust({ unit: 'red-1', specialCount: 0 }, { unit: 'red-3', hp: 4, penalties: { def: 9 } }), hit]);
    expect(matchUnit(s, 'red-0').penalties).toEqual({});
    expect(matchUnit(s, 'red-1')).toMatchObject({ penalties: { def: 7 }, hp: m.heroes.get('red-1')!.maxHp - 7, specialCount: 1 });
    expect(matchUnit(s, 'red-2')).toMatchObject({ penalties: {}, hp: m.heroes.get('red-2')!.maxHp });
    expect(matchUnit(s, 'red-3')).toMatchObject({ penalties: { def: 9 }, hp: 1 }); // queda la mayor
  });

  it('un bonus a los aliados llega aunque la unidad caiga, si la skill lo dice', () => {
    const blessing = (always: boolean) => after('hone', [{ type: 'stat-bonus', target: { who: 'allies', around: 'unit', ...(always ? { evenIfDefeated: true } : {}) }, stats: { atk: 4 } }]);
    const bonuses = (always: boolean) => {
      const m = setUp([{ at: 'c4', skills: [SWORD, blessing(always)] }], [{ at: 'c6', skills: [SWORD] }]);
      const s = run(m, [adjust({ unit: 'blue-0', hp: 1 }), hit]);
      expect(matchUnit(s, 'blue-0').square).toBeNull();
      return matchUnit(s, 'blue-1').bonuses;
    };
    expect([bonuses(true), bonuses(false)]).toEqual([{ atk: 4 }, {}]);
  });

  it('se puede quitar un estado a varios', () => {
    const strip = after('strip', [{ type: 'remove-status', target: 'foe', status: 'imbue' }, { type: 'remove-status', target: near2, status: 'imbue' }]);
    const m = setUp([{ at: 'c4', skills: [SWORD, strip] }], [{ at: 'c6' }, { at: 'd6' }, { at: 'h3' }]);
    const s = run(m, [adjust(...['red-0', 'red-1', 'red-2'].map((id) => ({ unit: id, statuses: ['imbue', 'dodge'] }))), hit]);
    expect(['red-0', 'red-1', 'red-2'].map((id) => matchUnit(s, id).statuses)).toEqual([['dodge'], ['dodge'], ['imbue', 'dodge']]);
  });

  it('los movimientos: solo si los que se mueven pueden entrar', () => {
    const squares = (move: 'retreat' | 'drag-back' | 'swap' | 'push', others: { blue?: Square; red?: Square; from?: Square; foe?: Square; foeId?: string } = {}) => {
      const { from = 'c5', foe = 'c6', foeId = INFANTRY } = others;
      const m = setUp(
        [{ at: from, skills: [SWORD, after('move', [{ type: 'move', move }])] }, ...(others.blue ? [{ at: others.blue }] : [])],
        [{ at: foe, id: foeId }, ...(others.red ? [{ at: others.red }] : [])],
      );
      const s = run(m, [attack('blue-0', from, 'red-0')]);
      return [matchUnit(s, 'blue-0').square, matchUnit(s, 'red-0').square];
    };
    expect(squares('retreat')).toEqual(['c4', 'c6']);
    expect(squares('drag-back')).toEqual(['c4', 'c5']);
    expect(squares('swap')).toEqual(['c6', 'c5']);
    expect(squares('push')).toEqual(['c5', 'c7']);
    // Ocupadas, fuera del tablero, o terreno donde no puede estar.
    expect(squares('retreat', { blue: 'c4' })).toEqual(['c5', 'c6']);
    expect(squares('push', { red: 'c7' })).toEqual(['c5', 'c6']);
    expect(squares('retreat', { from: 'a5', foe: 'b5' })).toEqual(['a5', 'b5']);
    expect(squares('push', { from: 'g3', foe: 'g4' })).toEqual(['g3', 'g4']); // g5 es agua
    expect(squares('push', { from: 'g3', foe: 'g4', foeId: FLIER })).toEqual(['g3', 'g5']);
  });

  it('si el rival cae, quien ataca no se mueve', () => {
    for (const move of ['retreat', 'drag-back', 'swap'] as const) {
      const m = setUp([{ at: 'c5', skills: [SWORD, after('move', [{ type: 'move', move }])] }], [{ at: 'c6' }]);
      const s = run(m, [adjust({ unit: 'red-0', hp: 1 }), attack('blue-0', 'c5', 'red-0')]);
      expect([matchUnit(s, 'red-0').hp, matchUnit(s, 'blue-0').square]).toEqual([0, 'c5']);
    }
  });
});
