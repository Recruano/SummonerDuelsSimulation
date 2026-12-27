import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { loadCatalog } from '../../src/data/catalog';
import { loadAllSkills } from '../../src/data/effects';
import { loadKits } from '../../src/data/kits';
import english from '../../data/en/skills.json';
import { computeBattle, defaultSide, newCalc, parseState, withKit, type CalcContext, type ReadyCalc, type SideState } from '../../src/ui/calculator/model';
import { ENEMY_PHASE_ONLY, ENEMY_PHASE_TOO, TURN_STARTS, inPhase } from '../../src/ui/calculator/phases';
import { gainsWithAlly, startTurn, turnGains } from '../../src/ui/calculator/turnStart';

const { skills, descriptions } = await loadCatalog();
const catalog = new Map(skills.map((s) => [s.id, s]));
const ctx: CalcContext = { game: await loadAllSkills(loadGameData(), catalog, descriptions), catalog, descriptions };
const kits = await loadKits();

const hero = (id: string, patch: Partial<SideState> = {}): SideState => ({ ...withKit(defaultSide(id), kits[id]!), ...patch });
const PLAIN = 'marth-altean-prince';
const plain = (patch: Partial<SideState> = {}): SideState => ({ ...defaultSide(PLAIN, { weapon: 'silver-sword-plus' }), ...patch });
const wearing = (worn: Partial<SideState['skills']>, patch: Partial<SideState> = {}): SideState => ({ ...plain(patch), skills: { ...plain().skills, ...worn } });
const calc = (attacker: SideState, defender: SideState, patch: Partial<ReadyCalc> = {}): ReadyCalc => ({ ...newCalc(attacker, defender), ...patch });
const start = (attacker: SideState, defender: SideState, patch: Partial<ReadyCalc> = {}) => startTurn(calc(attacker, defender, { turnStart: 'duel', ...patch }), ctx);

const MARTH = hero('marth-timeless-warmth');
const ALL_7 = { atk: 7, spd: 7, def: 7, res: 7 };

describe('empezar el turno, como en Summoner Duels', () => {
  it('Marth: Timeless Warmth recibe todo lo que dicen sus skills, ataque o defienda', () => {
    const expected = ['air-orders', 'fire-emblem', 'future-witness', 'null-panic', 'spd-liberate'];
    for (const role of ['attacker', 'defender'] as const) {
      const after = (role === 'attacker' ? start(MARTH, plain()) : start(plain(), MARTH))[role];
      expect(after.bonuses).toEqual(ALL_7);
      expect([...after.statuses].sort()).toEqual(expected);
    }
  });

  it('también lo reciben los aliados que estén cerca, y no los que están lejos', () => {
    const { allies } = start({ ...MARTH, allies: [{ distance: 2 }, { distance: 5 }] }, plain()).attacker;
    expect(allies[0]).toMatchObject({ distance: 2, bonuses: ALL_7 });
    expect(allies[1]).toMatchObject({ distance: 5, bonuses: {}, statuses: [] });
  });

  it('las penalizaciones van al rival', () => {
    // Al empezar el turno, Spd −7 al rival con más Spd.
    const chill = wearing({ b: 'chill-spd-3' });
    expect(start(chill, plain()).defender.penalties).toEqual({ spd: 7 });
    expect(start(plain(), chill).attacker.penalties).toEqual({ spd: 7 });
  });

  it('lo escrito a mano manda, sea más o menos; en lo demás cuenta lo del turno', () => {
    const after = start({ ...MARTH, bonuses: { atk: 9, spd: 3 }, penalties: { def: 5 }, statuses: ['panic', 'fire-emblem'], hp: 20, specialCount: 1 }, plain()).attacker;
    expect(after.bonuses).toEqual({ atk: 9, spd: 3, def: 7, res: 7 });
    expect(after.penalties).toEqual({ def: 5 });
    expect(after.statuses.filter((s) => s === 'fire-emblem')).toHaveLength(1);
    expect(after.statuses).toContain('panic');
    expect([after.hp, after.specialCount]).toEqual([20, 1]);
  });

  it('un 0 escrito quita lo que daría el turno, también a un aliado', () => {
    const allies = [{ distance: 2, bonuses: { atk: 0, spd: 2 } }];
    const after = start({ ...MARTH, bonuses: { atk: 0 }, allies }, plain()).attacker;
    expect(after.bonuses).toEqual({ spd: 7, def: 7, res: 7 });
    expect(after.allies[0]!.bonuses).toEqual({ spd: 2, def: 7, res: 7 });
    expect(start(wearing({ b: 'chill-spd-3' }), plain({ penalties: { spd: 0 } })).defender.penalties).toEqual({});
  });

  it('ese 0 se guarda, y para el combate es no tener nada', () => {
    const zero = { atk: 0, res: 0 };
    const state = calc(plain({ bonuses: zero, penalties: zero, greatTalent: zero, allies: [{ distance: 1, bonuses: zero, penalties: zero, greatTalent: zero }] }), plain());
    expect(parseState(JSON.stringify(state), ctx)).toEqual(state);
    expect(computeBattle(state, ctx)).toMatchObject({ ok: true, attacker: { allies: [{ distance: 1 }] } });
    const none = computeBattle(calc(plain({ allies: [{ distance: 1 }] }), plain()), ctx);
    expect(computeBattle(state, ctx)).toEqual(none);
  });

  it('mira el turno que está puesto', () => {
    const wave = wearing({ c: 'odd-atk-wave-3' });
    expect(start(wave, plain(), { turn: 1 }).attacker.bonuses).toEqual({ atk: 6 });
    expect(start(wave, plain(), { turn: 2 }).attacker.bonuses).toEqual({});
    expect(start(wave, plain(), { turn: 3 }).attacker.bonuses).toEqual({ atk: 6 });
  });

  it('las bestias se transforman si no tienen al lado a nadie que no sea bestia o dragón', () => {
    const beast = hero('yarne-timid-taguel');
    expect(start(beast, plain()).attacker.flags).toContain('transformed');
    expect(start({ ...beast, allies: [{ distance: 1 }] }, plain()).attacker.flags).not.toContain('transformed');
    expect(start({ ...beast, allies: [{ distance: 1, weaponType: 'blue-beast' }] }, plain()).attacker.flags).toContain('transformed');
  });

  it('avisa de lo que recibiría con un aliado cerca, si no hay ninguno escrito', () => {
    const tactic = wearing({ c: 'spur-atk-3' });
    const duel = { turnStart: 'duel' } as const;
    const state = calc(tactic, plain(), duel);
    expect(gainsWithAlly(state, startTurn(state, ctx), 'attacker', ctx)).toBeNull();
    const helped = ctx.game.units.map((u) => calc(hero(u.id), plain(), duel)).find((s) => gainsWithAlly(s, startTurn(s, ctx), 'attacker', ctx) !== null)!;
    const more = gainsWithAlly(helped, startTurn(helped, ctx), 'attacker', ctx)!;
    const added = calc({ ...helped.attacker, allies: [{ distance: 2 }] }, plain(), duel);
    expect(gainsWithAlly(added, startTurn(added, ctx), 'attacker', ctx)).toBeNull();
    for (const s of more.statuses) expect(startTurn(added, ctx).attacker.statuses).toContain(s);
  });

  it('dice qué cambió', () => {
    const gains = turnGains(MARTH, start(MARTH, plain()).attacker);
    expect(gains).toMatchObject({ bonuses: ALL_7, penalties: {}, transformed: false, hp: null, specialCount: null });
    expect(gains.statuses).toHaveLength(5);
  });

  it('no cambia nada con unidades cuyas skills no hacen nada al empezar el turno', () => {
    const state = calc(plain(), plain());
    expect(startTurn(state, ctx)).toBe(state);
    for (const turnStart of TURN_STARTS) expect(startTurn({ ...state, turnStart }, ctx)).toEqual(state);
  });

  it('se guarda, y las de antes siguen sin marcar', () => {
    for (const turnStart of [...TURN_STARTS, null]) {
      const state = calc(MARTH, plain(), { turnStart });
      expect(parseState(JSON.stringify(state), ctx)).toEqual(state);
    }
    const { turnStart: _start, ...old } = calc(MARTH, plain());
    expect(parseState(JSON.stringify(old), ctx).turnStart).toBeNull();
  });

  it('se puede calcular el combate con cualquier héroe y con aliados sin más datos', () => {
    const broken = ctx.game.units.filter((u, i) => {
      const other = ctx.game.units[(i * 7 + 3) % ctx.game.units.length]!;
      const near = i % 2 === 0 ? { allies: [{ distance: 1 }, { distance: 2 }], foes: [{ distance: 3 }] } : {};
      return !computeBattle(start(hero(u.id, near), hero(other.id, i % 3 === 0 ? near : {}), { turn: (i % 5) + 1, turnStart: TURN_STARTS[i % 3]! }), ctx).ok;
    });
    expect(broken.map((u) => u.id)).toEqual([]);
  });
});

describe('empezar una fase, como en los demás modos', () => {
  const wave = wearing({ c: 'odd-atk-wave-3' });
  const chill = wearing({ b: 'chill-spd-3' });
  const phase = (turnStart: 'player' | 'enemy', turn: number, attacker: SideState, defender: SideState) => {
    const after = start(attacker, defender, { turnStart, turn });
    return { attacker: after.attacker, defender: after.defender };
  };

  it('fase del jugador, turno 1: el enemigo aún no ha empezado el suyo', () => {
    const { attacker, defender } = phase('player', 1, wave, wave);
    expect([attacker.bonuses, defender.bonuses]).toEqual([{ atk: 6 }, {}]);
    expect(phase('player', 1, chill, chill).defender.penalties).toEqual({ spd: 7 });
    expect(phase('player', 1, chill, chill).attacker.penalties).toEqual({});
  });

  it('pero «al inicio de la fase del jugador o enemiga» actúa en los dos equipos', () => {
    for (const start of ['player', 'enemy'] as const) {
      expect(phase(start, 1, plain(), MARTH).defender.bonuses).toEqual(ALL_7);
      expect(phase(start, 1, MARTH, plain()).attacker.bonuses).toEqual(ALL_7);
    }
  });

  it('fase enemiga: empieza la de quien ataca, y quien defiende conserva lo de la suya', () => {
    const { attacker, defender } = phase('enemy', 1, wave, wave);
    expect([attacker.bonuses, defender.bonuses]).toEqual([{ atk: 6 }, { atk: 6 }]);
    expect(phase('enemy', 1, chill, chill).attacker.penalties).toEqual({ spd: 7 });
    expect(phase('enemy', 1, chill, chill).defender.penalties).toEqual({ spd: 7 });
  });

  it('desde el turno 2, en la fase del jugador el enemigo tiene lo que recibió en el turno anterior', () => {
    // Odd Atk Wave actúa en los turnos impares: el del jugador se le fue al empezar el turno 2.
    const second = phase('player', 2, wave, wave);
    expect([second.attacker.bonuses, second.defender.bonuses]).toEqual([{}, { atk: 6 }]);
    const third = phase('player', 3, wave, wave);
    expect([third.attacker.bonuses, third.defender.bonuses]).toEqual([{ atk: 6 }, {}]);
    expect(phase('player', 2, plain(), chill).attacker.penalties).toEqual({ spd: 7 });
  });

  it('lo escrito a mano no se va al empezar la fase', () => {
    const after = phase('player', 2, plain({ bonuses: { def: 5 }, statuses: ['dodge', 'panic'] }), plain()).attacker;
    expect(after.bonuses).toEqual({ def: 5 });
    expect(after.statuses).toEqual(['dodge', 'panic']);
  });

  it('las bestias se transforman al empezar su propia fase', () => {
    const beast = hero('yarne-timid-taguel');
    expect(phase('player', 1, plain(), beast).defender.flags).not.toContain('transformed');
    expect(phase('player', 1, beast, plain()).attacker.flags).toContain('transformed');
    expect(phase('player', 2, plain(), beast).defender.flags).toContain('transformed');
    expect(phase('enemy', 1, plain(), beast).defender.flags).toContain('transformed');
  });

  it('«al empezar la fase enemiga» es la del otro equipo: Piercing Glare protege a quien defiende', () => {
    const glare = hero('hector-general-of-ostia');
    const worn = { ...glare, skills: { ...glare.skills, a: 'piercing-glare-4' } };
    for (const start of ['player', 'enemy'] as const) {
      expect(phase(start, 1, plain(), worn).defender.statuses).toContain('null-undefended');
      expect(phase(start, 2, worn, plain()).attacker.statuses).not.toContain('null-undefended');
    }
    expect(startTurn(calc(worn, plain(), { turnStart: 'duel' }), ctx).attacker.statuses).toContain('null-undefended');
  });

  it('las tablas de la fase enemiga dicen lo mismo que las descripciones', () => {
    const both = /(at )?(the )?start of (the )?player phase (or|and) (at )?(the )?(start of )?(the )?enemy phase/gi;
    const named = new Set<string>();
    for (const [key, text] of Object.entries(english as Record<string, string>)) {
      for (const sentence of text.replace(both, '').split(/\.(?= |$)/)) {
        if (/start of (the )?enemy phase/i.test(sentence) && !/defending in Aether Raids/.test(sentence)) named.add(key.split('#')[0]!);
      }
    }
    // Estas dos dan otra cosa al defender en Aether Raids, y esto si no.
    const known = [...Object.keys(ENEMY_PHASE_ONLY), ...ENEMY_PHASE_TOO];
    expect([...named, 'mystic-gjallarhorn', 'new-years-fan'].sort()).toEqual(expect.arrayContaining(known.sort()));
    expect([...named].filter((id) => !known.includes(id))).toEqual([]);
  });

  it('cada una cambia de verdad una parte de su skill, y ninguna otra skill cambia', () => {
    for (const s of ctx.game.skills) {
      const variants = 'refineEffects' in s && s.refineEffects ? [s, ...Object.values(s.refineEffects).map((effects) => ({ ...s, effects }))] : [s];
      const changes = variants.some((v) => [true, false].some((own) => JSON.stringify(inPhase([v], own)[0]!.effects) !== JSON.stringify(v.effects)));
      expect([s.id, changes]).toEqual([s.id, s.id in ENEMY_PHASE_ONLY || ENEMY_PHASE_TOO.has(s.id)]);
    }
  });
});
