import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { loadCatalog } from '../../src/data/catalog';
import { loadAllSkills } from '../../src/data/effects';
import { loadMaps } from '../../src/data/maps';
import { cantoMoves, matchUnit, type MapProperty, type MatchStep, type SeasonElement, type SkillData } from '../../src/engine';
import { chooseTeam, placeUnit } from '../../src/ui/map/model';
import { neutralBuild, unit } from '../engine/fixtures';
import { SWORD, afterCombat, can, setUp } from '../engine/map-setup';
import { exampleMapState, exampleTeams } from './examples';
import {
  acrossSquare,
  addStep,
  areaHits,
  assistOptions,
  assistPlan,
  assistStep,
  assistTargets,
  cantoAssistOptions,
  draftChange,
  draftOf,
  eventLine,
  forecast,
  helpers,
  loadRun,
  pendingNotes,
  problemWith,
  reachOf,
  reachable,
  squareToAssist,
  squareToAttack,
  startRun,
  stateOf,
  toSaved,
  undo,
  waitStep,
  veinStep,
  type MatchContext,
  type MatchRun,
} from '../../src/ui/map/matchModel';

const { skills, descriptions } = await loadCatalog();
const catalog = new Map(skills.map((s) => [s.id, s]));
const game = await loadAllSkills(loadGameData(), catalog, descriptions);
const ctx: MatchContext = {
  calc: { game, catalog, descriptions },
  maps: { maps: loadMaps(), unitsById: game.unitsById },
};
// Azul: Sigurd a4, Elise b3, Baldr b2, Jörmungandr c2, Corrin d1. Rojo: Gullveig h7, Elincia g8, Rhea g9, Alfred f9, Ivy e10.
const setup = exampleMapState(ctx.maps);
const start = startRun(setup, ctx);
const play = (run: MatchRun, ...steps: MatchStep[]) => steps.reduce(addStep, run);
const lines = (run: MatchRun) => run.entries.flatMap((e) => e.events.flatMap((v) => eventLine(run, v, ctx)?.text ?? []));

/** Sigurd llega a Alfred, que no ha actuado. */
const fight = play(
  start,
  { type: 'move', unit: 'blue-4', to: 'd1' },
  { type: 'move', unit: 'red-4', to: 'e10' },
  { type: 'attack', unit: 'blue-0', to: 'f8', target: 'red-3', free: true, continues: true },
);

describe('partida en la pantalla', () => {
  it('empieza con los equipos del tablero y los HP de sus builds', () => {
    expect(stateOf(start).phase).toBe('blue');
    expect(matchUnit(stateOf(start), 'red-3')).toMatchObject({ square: 'f9', hp: 54 });
  });

  it('todos los equipos de ejemplo pueden empezar una partida', () => {
    for (const team of exampleTeams(ctx.maps)) {
      const teams = chooseTeam(chooseTeam(setup, 'blue', team, ctx.maps), 'red', team, ctx.maps);
      expect(startRun(teams, ctx).match.heroes.size).toBe(10);
    }
  });

  it('el capitán es el primero del menú, aunque salga en otra casilla', () => {
    const swapped = placeUnit(setup, { side: 'blue', index: 0 }, 'b3', ctx.maps);
    const { match } = startRun(swapped, ctx);
    expect([...match.heroes.values()].filter((h) => h.side === 'blue' && h.isCaptain).map((h) => h.unit.name)).toEqual(['Sigurd']);
    expect([matchUnit(match.start, 'blue-0').square, matchUnit(match.start, 'blue-1').square]).toEqual(['b3', 'a4']);
  });

  it('da pasos y los deshace', () => {
    const moved = addStep(start, { type: 'move', unit: 'blue-0', to: 'a7' });
    expect(matchUnit(stateOf(moved), 'blue-0').square).toBe('a7');
    expect(stateOf(undo(moved))).toBe(start.match.start);
    expect(undo(start).entries).toEqual([]);
  });

  it('guarda la partida y la recupera igual', () => {
    const saved = JSON.stringify(toSaved(fight));
    const loaded = loadRun(saved, ctx)!;
    expect(loaded.lost).toBe(0);
    expect(stateOf(loaded.run)).toEqual(stateOf(fight));
  });

  it('si un paso guardado ya no vale, se queda con los anteriores', () => {
    const { steps, ...rest } = toSaved(fight);
    const broken = { ...rest, steps: [steps[0], { type: 'move', unit: 'blue-1', to: 'h1' }, steps[1]] };
    const loaded = loadRun(JSON.stringify(broken), ctx)!;
    expect(loaded.lost).toBe(2);
    expect(loaded.run.entries).toHaveLength(1);
  });

  it('de una partida de antes de los efectos de mapa solo quedan los equipos', () => {
    const { rules: _rules, ...old } = toSaved(fight);
    const loaded = loadRun(JSON.stringify(old), ctx)!;
    expect([loaded.lost, loaded.run.entries.length]).toEqual([3, 0]);
  });

  it('sin partida guardada, o si no se entiende, no hay ninguna', () => {
    expect(loadRun(null, ctx)).toBeNull();
    expect(loadRun('{', ctx)).toBeNull();
    expect(loadRun(JSON.stringify({ setup: { mapId: 'no-existe' }, steps: [] }), ctx)).toBeNull();
  });
});

describe('la build llega entera al duelo', () => {
  it('con la bendición de un mítico, que recibe los stats del legendario de su elemento', () => {
    const [legendary, mythic] = [unit('alear-awoken-divinity'), unit('alfador-celestial-king')];
    const duel = (blessing?: SeasonElement) => {
      const builds = [neutralBuild(legendary), { ...neutralBuild(mythic), ...(blessing && { blessing }) }];
      const blue = setup.teams.blue.map((h, i) => ({ ...h, build: builds[i] ?? h.build }));
      const run = startRun({ ...setup, season: ['fire', 'water'], supports: { blue: [], red: [] }, teams: { ...setup.teams, blue } }, ctx);
      return run.heroes.get('blue-1')!.visible;
    };
    const plain = duel();
    expect(duel('fire')).toEqual({ ...plain, hp: plain.hp + 3, def: plain.def + 4 });
    expect(duel('water')).toEqual(plain);
  });
});

describe('partida en la pantalla: elegir una acción', () => {
  it('elige la casilla más cercana desde la que llega a atacar', () => {
    const squares = new Set(['c5', 'c4', 'd5'] as const);
    const at = (from: number, to = from) => ({ from, to });
    expect(squareToAttack('a4', squares, 'e5', at(2), null)).toBe('c5');
    expect(squareToAttack('a4', squares, 'e5', at(1), null)).toBe('d5');
    expect(squareToAttack('a4', squares, 'e5', at(1, 3), 'c4')).toBe('c4');
    expect(squareToAttack('a4', squares, 'h9', at(1), null)).toBeNull();
  });

  it('con teletransporte valen las casillas libres que pueda pisar', () => {
    expect(reachable(start, 'blue-0', false).has('f8')).toBe(false);
    expect(reachable(start, 'blue-0', true).has('f8')).toBe(true);
    expect(reachable(start, 'blue-0', true).has('g8')).toBe(false); // está Elincia
    expect(reachable(start, 'blue-0', true).has('f7')).toBe(false); // hielo de Gullveig (Emblem Corrin)
  });

  it('Swap cambia el sitio y Reposition lo pasa al otro lado', () => {
    const state = stateOf(start);
    expect(assistTargets(start.match, state, 'blue-0', 'a4')).toEqual([]); // Elise está en diagonal
    expect(assistTargets(start.match, state, 'blue-0', 'a4', true)).toEqual(['blue-1']);
    expect(assistTargets(start.match, state, 'blue-0', 'a3')).toEqual(['blue-1']);
    const swapped = addStep(start, assistStep(state, 'blue-0', 'a3', 'blue-1', null));
    expect([matchUnit(stateOf(swapped), 'blue-0').square, matchUnit(stateOf(swapped), 'blue-1').square]).toEqual(['b3', 'a3']);
    expect(acrossSquare('b3', 'c3')).toBe('d3');
    expect(acrossSquare('b3', 'a3')).toBeNull();
  });

  it('dice a qué aliados se puede tocar para asistirlos y desde dónde', () => {
    const state = stateOf(start);
    const plan = assistPlan(start.match, state, 'blue-0', false, false)!;
    const squares = reachable(start, 'blue-0', false);
    const options = assistOptions(start, 'blue-0', squares, plan);
    // Lo mismo que daría mirar casilla por casilla.
    const byHand = (ally: string) => [...squares].filter((s) => assistTargets(start.match, state, 'blue-0', s).includes(ally));
    expect(options.size).toBeGreaterThan(0);
    for (const ally of ['blue-1', 'blue-2', 'blue-3', 'blue-4']) expect(options.get(ally) ?? []).toEqual(byHand(ally));
    expect([...options.keys()].every((id) => id.startsWith('blue') && id !== 'blue-0')).toBe(true);
    // Cada casilla que ofrece sirve de verdad.
    for (const [ally, spots] of options) for (const s of spots) expect(problemWith(start, assistStep(state, 'blue-0', s, ally, null))).toBeNull();
  });

  it('asiste desde la casilla elegida si llega; si no, desde la más cercana', () => {
    expect(squareToAssist('a4', ['b5', 'a3', 'c3'], 'c3')).toBe('c3');
    expect(squareToAssist('a4', ['b5', 'a3', 'c3'], 'a5')).toBe('a3');
    expect(squareToAssist('a4', [], null)).toBeNull();
  });

  it('sin asistencia no hay aliados que tocar, salvo a mano', () => {
    const bare = { ...start.match, heroes: new Map([...start.match.heroes].map(([id, h]) => [id, id === 'blue-0' ? { ...h, skills: h.skills.filter((s) => s.slot !== 'assist') } : h])) };
    expect(assistPlan(bare, bare.start, 'blue-0', false, false)).toBeNull();
    expect(assistPlan(bare, bare.start, 'blue-0', true, false)).toMatchObject({ byHand: true, styled: false });
  });

  it('con un Canto que mueve a un aliado, dice a quién; con uno normal, a nadie', () => {
    const options = (then: readonly MapProperty[]) => {
      const match = setUp([{ at: 'c4', skills: [can('canto', then), SWORD] }, { at: 'c3' }, { at: 'a1' }], [{ at: 'c6', skills: [SWORD] }]);
      const open = addStep({ ...start, match, entries: [] }, { type: 'attack', unit: 'blue-0', to: 'c5', target: 'red-0' });
      return cantoAssistOptions(open, 'blue-0', cantoMoves(match, stateOf(open)));
    };
    const canto = { type: 'canto', spaces: 1 } as const;
    expect([...options([canto, { type: 'canto-assist', move: 'swap', spaces: 2 }])].map(([id, spots]) => [id, [...spots].sort()])).toEqual([['blue-1', ['c4', 'c5']]]);
    expect(options([canto]).size).toBe(0);
  });

  it('esperar donde está: solo a quien le toca, y con Canto pendiente acaba la acción', () => {
    const square = matchUnit(stateOf(start), 'blue-0').square!;
    expect(waitStep(start, 'blue-0')).toEqual({ type: 'move', unit: 'blue-0', to: square });
    expect(waitStep(start, 'red-0')).toBeNull();
    const after = addStep(start, waitStep(start, 'blue-0')!);
    expect(matchUnit(stateOf(after), 'blue-0')).toMatchObject({ square, acted: true });
    expect(stateOf(after).phase).toBe('red');
    expect(waitStep(after, 'blue-0')).toBeNull();

    const opened = (...skills: SkillData[]) => {
      const match = setUp([{ at: 'c4', skills: [SWORD, ...skills] }, { at: 'a1' }], [{ at: 'c6' }, { at: 'd6' }]);
      return addStep({ ...start, match, entries: [] }, { type: 'attack', unit: 'blue-0', to: 'c5', target: 'red-0' });
    };
    const canto = can('canto', [{ type: 'canto', spaces: 1 }]);
    expect(waitStep(opened(canto), 'blue-0')).toEqual({ type: 'done' });
    expect(waitStep(opened(canto), 'blue-1')).toBeNull();
    // Con Cadenza pendiente aún no ha acabado: primero se usa o se termina.
    expect(waitStep(opened(canto, afterCombat('cadenza', [{ type: 'cadenza', within: 2 }])), 'blue-0')).toBeNull();
  });

  it('dice por qué no se puede', () => {
    expect(problemWith(start, { type: 'move', unit: 'red-0', to: 'h7' })).toContain('No le toca');
    expect(problemWith(start, { type: 'move', unit: 'blue-0', to: 'a4' })).toBeNull();
  });

  it('el pronóstico es lo que luego pasa', () => {
    const before = undo(fight);
    const preview = forecast(before, { type: 'attack', unit: 'blue-0', to: 'f8', target: 'red-3', free: true });
    if (!preview.ok || !preview.outcome.ok) throw new Error('no se puede');
    const { attacker, result } = preview.outcome;
    expect(attacker.unit.name).toBe('Sigurd');
    expect(matchUnit(stateOf(fight), 'blue-0').hp).toBe(result.attacker.hpFinal);
    expect(matchUnit(stateOf(fight), 'red-3').hp).toBe(result.defender.hpFinal);
    expect(forecast(before, { type: 'attack', unit: 'blue-0', to: 'd9', target: 'red-3', free: true })).toMatchObject({ ok: false, error: expect.stringContaining('está a 2 casillas') });
  });

  it('dice quién ayuda, quién protege y a quién más alcanza el área', () => {
    const before = undo(fight);
    const preview = forecast(before, { type: 'attack', unit: 'blue-0', to: 'e9', target: 'red-4', free: true });
    if (!preview.ok) throw new Error(preview.error);
    const { event } = preview;
    expect([event.protected, event.defender]).toEqual(['red-4', 'red-3']);
    expect(eventLine(before, event, ctx)?.text).toContain('Sigurd ataca a Ivy; Alfred lo protege con Savior');
    expect([...event.area!.squares].sort()).toEqual(['d10', 'e10', 'f10']);
    expect(areaHits(before, event)).toEqual([{ name: 'Ivy', side: 'red', damage: expect.any(Number), hp: expect.any(Number) }]);
    // Un Style que solo cambia el alcance no impide los Specials de área.
    expect(forecast(before, { type: 'attack', unit: 'blue-0', to: 'd9', target: 'red-4', free: true, style: true })).toMatchObject({ ok: true, event: { area: { hits: [{ unit: 'red-3' }, { unit: 'red-4' }] } } });
    expect(helpers(before, event, 'defender', ctx).map((h) => h.name)).toEqual(['Elincia', 'Rhea', 'Ivy']);
  });

  it('avisa si Foresight Snare va a cancelar el ataque, y aun así se puede atacar', () => {
    const trap = addStep(undo(fight), { type: 'adjust', changes: [{ unit: 'red-3', statuses: ['foresight-snare'] }] });
    const step = { type: 'attack', unit: 'blue-0', to: 'f8', target: 'red-3', free: true } as const;
    expect(forecast(trap, step)).toEqual({ ok: false, snared: true, error: expect.stringContaining('Alfred tiene Foresight Snare') });
    expect(lines(addStep(trap, step)).at(-1)).toContain('Foresight Snare de Alfred cancela el ataque de Sigurd');
  });

  it('el hielo del rival no deja pasar, y al romperlo lo dice', () => {
    const near = addStep(start, veinStep(start.match, 'a5', 0, { status: 'divine-vein-ice', side: 'red' }));
    expect([reachable(start, 'blue-0', false).has('a5'), reachable(near, 'blue-0', false).has('a5')]).toEqual([true, false]);
    const broken = addStep(near, { type: 'break-wall', unit: 'blue-0', to: 'a4', wall: 'a5' });
    expect(lines(broken).at(-1)).toBe('Sigurd rompe el hielo de a5');
    expect(stateOf(broken).veins).not.toHaveProperty('a5');
  });

  it('una Divine Vein se pone y se quita por casillas', () => {
    const vein = { status: 'divine-vein-stone', side: 'red' } as const;
    const put = addStep(start, veinStep(start.match, 'd5', 1, vein));
    const stone = Object.entries(stateOf(put).veins).filter(([, v]) => v.status === vein.status);
    expect(stone.map(([s]) => s).sort()).toEqual(['c5', 'd4', 'd5', 'd6', 'e5']);
    expect(stateOf(addStep(put, veinStep(start.match, 'd5', 0, null))).veins).not.toHaveProperty('d5');
  });

  it('el Style dice a qué distancias llega; a mano, a cualquiera', () => {
    const state = stateOf(addStep(start, { type: 'adjust', changes: [{ unit: 'blue-0', statuses: ['range-2-style'] }] }));
    expect(reachOf(start.match, state, 'blue-0', false, false)).toEqual({ from: 1, to: 1 });
    expect(reachOf(start.match, state, 'blue-0', true, false)).toEqual({ from: 2, to: 2 }); // Range: 2 Style
    expect(reachOf(start.match, state, 'blue-4', true, true)).toEqual({ from: 1, to: 5 });
  });

  it('dice lo que podrá hacer después y lo que hay que poner a mano', () => {
    const weak = addStep(undo(fight), { type: 'adjust', changes: [{ unit: 'red-3', hp: 0 }, { unit: 'red-1', hp: 1, statuses: ['counterattacks-disrupted'] }] });
    const preview = forecast(weak, { type: 'attack', unit: 'blue-0', to: 'f8', target: 'red-1', free: true });
    if (!preview.ok) throw new Error(preview.error);
    expect(preview.next.join(' ')).toMatch(/Sigurd (podrá usar|recibe)/);
    for (const id of start.match.heroes.keys()) for (const n of pendingNotes(start, id)) expect(n.text).not.toBe('');
  });
});

describe('partida en la pantalla: ajustes y registro', () => {
  it('un ajuste lleva solo lo que cambió', () => {
    const unit = matchUnit(stateOf(start), 'blue-0');
    expect(draftChange('blue-0', unit, draftOf(unit))).toBeNull();
    expect(draftChange('blue-0', unit, { ...draftOf(unit), hp: 10, bonuses: { atk: 6 } })).toEqual({ unit: 'blue-0', hp: 10, bonuses: { atk: 6 } });
  });

  it('cuenta con palabras lo que pasó', () => {
    const run = play(start, { type: 'move', unit: 'blue-0', to: 'a7' }, { type: 'move', unit: 'red-3', to: 'f9' }, { type: 'end-turn' });
    expect(lines(run)).toEqual(expect.arrayContaining(['Sigurd: a4 → a7', 'Alfred espera', 'El equipo azul termina su turno']));
    const adjusted = addStep(start, { type: 'adjust', changes: [{ unit: 'red-0', hp: 0, by: 'blue-0' }] });
    expect(lines(adjusted)).toEqual(['Gullveig cae: +4 puntos para el equipo azul']);
  });

  it('cuenta lo que hacen las skills al empezar el turno, unidad por unidad', () => {
    const opening = start.match.opening.flatMap((e) => eventLine(start, e, ctx) ?? []);
    const many = opening.find((l) => l.text.startsWith('Al empezar el turno cambian'))!;
    expect(many.units!.find((u) => u.name === 'Sigurd')!.changes.join(' · ')).toMatch(/Def −7, Res −7.*Truly Incited/);
  });
});
