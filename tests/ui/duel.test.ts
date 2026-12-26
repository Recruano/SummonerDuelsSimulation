import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { loadCatalog } from '../../src/data/catalog';
import { loadAllSkills } from '../../src/data/effects';
import { loadMaps } from '../../src/data/maps';
import { TEAM_SIDES, matchUnit, type UnitBuild } from '../../src/engine';
import { buildFromSide, sideFromBuild, type CalcContext } from '../../src/ui/calculator/model';
import { MENU_ORDER, duelSetup, parsePreparation, repairBuilds, swapStarts, teamOf } from '../../src/ui/map/duel';
import { startRun, stateOf } from '../../src/ui/map/matchModel';
import { EMPTY_TEAM, chooseTeam, missingIn, pairOf, parseMapState, placeUnit, plainBuild, setBuild, setMovement, setPair, swapInMenu, toStarts, unitAt, type MapContext, type Slot } from '../../src/ui/map/model';
import { exampleMapState, exampleTeams } from './examples';

const { skills, descriptions } = await loadCatalog();
const catalog = new Map(skills.map((s) => [s.id, s]));
const game = await loadAllSkills(loadGameData(), catalog, descriptions);
const calc: CalcContext = { game, catalog, descriptions };
const ctx: MapContext = { maps: loadMaps(), unitsById: game.unitsById };
const teams = exampleTeams(ctx);
const start = exampleMapState(ctx);
const leonie = teams.find((t) => t.id === 'leonie')!;
const sigurd = { side: 'blue', index: 0 } as const;
const names = (state: typeof start) => state.teams.blue.map((u) => u.build.unitId.split('-')[0]);

describe('los equipos', () => {
  it('una build va al editor y vuelve igual', () => {
    for (const build of teams.flatMap((t) => t.units)) expect(buildFromSide(sideFromBuild(build))).toEqual(build);
    const full: UnitBuild = {
      ...plainBuild('sigurd-legacy-of-justice'),
      asset: 'atk',
      flaw: 'res',
      ascended: 'spd',
      merges: 10,
      vignettes: 2,
      aidesEssence: true,
      blessingBonus: { hp: 3, spd: 3 },
      engageMerges: 4,
      chosenMerges: 9,
    };
    expect(buildFromSide(sideFromBuild(full))).toEqual(full);
    const mythic: UnitBuild = { ...plainBuild('alfador-celestial-king'), blessing: 'wind' };
    expect(buildFromSide(sideFromBuild(mythic))).toEqual(mythic);
  });

  it('cambiar la build no mueve al héroe ni toca a los demás', () => {
    const { build, square } = unitAt(start, sigurd);
    const next = setBuild(start, sigurd, { ...build, merges: 3 }, ctx);
    expect(unitAt(next, sigurd)).toMatchObject({ square, build: { merges: 3 } });
    expect(next.teams.blue.slice(1)).toEqual(start.teams.blue.slice(1));
    expect(next.teams.red).toBe(start.teams.red);
    expect(parseMapState(JSON.stringify(next), ctx)).toEqual(next);
  });

  it('cambiar el orden del menú cambia al capitán', () => {
    const next = swapInMenu(start, 'blue', 0, 1);
    expect(names(next)).toEqual(['elise', 'sigurd', 'baldr', 'jormungandr', 'corrin']);
    const { match } = startRun(duelSetup(next, MENU_ORDER, ctx), { calc, maps: ctx });
    expect(match.heroes.get('blue-0')).toMatchObject({ isCaptain: true, unit: { name: 'Elise' } });
  });

  it('un equipo se puede vaciar y recuperar entero, con sus parejas', () => {
    const full = chooseTeam(start, 'blue', leonie, ctx);
    const empty = chooseTeam<Slot>(full, 'blue', EMPTY_TEAM, ctx);
    expect([missingIn(empty, 'blue'), missingIn(empty, 'red'), empty.supports.blue]).toEqual([5, 0, []]);
    expect(chooseTeam(empty, 'blue', teamOf(full, 'blue'), ctx)).toEqual(full);
  });

  it('si una skill guardada ya no existe, solo se pierde esa', () => {
    const { build } = unitAt(start, sigurd);
    const broken = setBuild(start, sigurd, { ...build, skills: { ...build.skills, a: 'no-existe' } }, ctx);
    const { state: fixed, lost } = repairBuilds(broken, calc);
    const { a: _a, ...rest } = build.skills;
    expect(unitAt(fixed, sigurd).build).toEqual({ ...build, skills: rest });
    expect(fixed.teams.red).toEqual(start.teams.red);
    expect(lost).toEqual(['la skill «no-existe» de Sigurd (A) ya no existe']);
    expect(repairBuilds(start, calc)).toEqual({ state: start, lost: [] });
  });
});

describe('temporada y parejas de apoyo', () => {
  const withLeonie = chooseTeam(start, 'blue', leonie, ctx);
  const first = { side: 'blue', index: 0 } as const;
  const pair = { heroes: [0, 1], rank: 'S+', bouquet: ['atk', 'spd'] } as const;

  it('el equipo trae su pareja, que sigue al héroe en el menú y se deshace si se cambia de héroe', () => {
    expect(pairOf(withLeonie, first)).toEqual(pair);
    const swapped = swapInMenu(withLeonie, 'blue', 1, 4);
    expect(pairOf(swapped, first)?.heroes).toEqual([0, 4]);
    expect(pairOf(swapped, { side: 'blue', index: 1 })).toBeUndefined();
    expect(setBuild(withLeonie, first, plainBuild('alfonse-prince-of-askr'), ctx).supports.blue).toEqual([]);
    expect(chooseTeam(withLeonie, 'blue', teams.find((t) => t.id === 'sigurd')!, ctx).supports.blue).toEqual([]);
  });

  it('cada héroe tiene una sola pareja', () => {
    const next = setPair(withLeonie, { side: 'blue', index: 2 }, { heroes: [0, 2], rank: 'A' });
    expect(next.supports.blue).toEqual([{ heroes: [0, 2], rank: 'A' }]);
    expect(setPair(next, first, null).supports.blue).toEqual([]);
  });

  it('llegan a la partida: HP de la temporada y pareja', () => {
    const run = (state: typeof start) => startRun(duelSetup(state, MENU_ORDER, ctx), { calc, maps: ctx });
    const { match, heroes } = run(withLeonie);
    expect(match.heroes.get('blue-0')).toMatchObject({ maxHp: 61, partner: { id: 'blue-1', rank: 'S+' } });
    expect(heroes.get('blue-0')!.visible.hp).toBe(61);
    // Edelgard es legendaria de Fuego: sin su temporada no da nada.
    expect(run({ ...withLeonie, season: ['water'] }).match.heroes.get('blue-0')!.maxHp).toBe(58);
  });

  it('se guardan; lo de antes de este paso sigue sirviendo', () => {
    const state = { ...withLeonie, season: ['earth'] } as const;
    expect(parseMapState(JSON.stringify(state), ctx)).toEqual(state);
    const { season: _season, supports: _supports, ...old } = withLeonie;
    expect(parseMapState(JSON.stringify(old), ctx)).toEqual({ ...withLeonie, supports: { blue: [], red: [] } });
  });
});

describe('las posiciones', () => {
  it('cada héroe sale en la casilla de su puesto en el menú', () => {
    for (const map of ctx.maps) {
      const setup = duelSetup(toStarts(start, map), MENU_ORDER, ctx);
      for (const side of TEAM_SIDES) expect(setup.teams[side].map((u) => u.square), map.id).toEqual(map[side]);
    }
  });

  it('dos héroes del mismo equipo se cambian el sitio y el capitán no cambia', () => {
    const order = swapStarts(MENU_ORDER, 'blue', 0, 1);
    const setup = duelSetup(start, order, ctx);
    expect(setup.teams.blue.map((u) => u.square)).toEqual(['b3', 'a4', 'b2', 'c2', 'd1']);
    expect(setup.teams.red.map((u) => u.square)).toEqual(ctx.maps.find((m) => m.id === 'underwater')!.red);
    const run = startRun(setup, { calc, maps: ctx });
    expect(run.match.heroes.get('blue-0')).toMatchObject({ isCaptain: true, unit: { name: 'Sigurd' } });
    expect(matchUnit(stateOf(run), 'blue-0').square).toBe('b3');
    expect(swapStarts(order, 'blue', 0, 1)).toEqual(MENU_ORDER);
  });

  it('el tablero libre no pasa al duelo ni se pierde', () => {
    const free = setMovement(placeUnit(start, sigurd, 'f3', ctx), sigurd, { bonus: 2, gravity: false, pass: true });
    const setup = duelSetup(free, MENU_ORDER, ctx);
    expect(unitAt(setup, sigurd)).toMatchObject({ square: 'a4', movement: { bonus: 0, pass: false } });
    expect(unitAt(free, sigurd)).toMatchObject({ square: 'f3', movement: { bonus: 2, pass: true } });
  });

  it('guarda el paso y las posiciones; lo que no vale, desde el principio', () => {
    const prep = { step: 'positions', order: swapStarts(MENU_ORDER, 'red', 1, 4) } as const;
    expect(parsePreparation(JSON.stringify(prep))).toEqual(prep);
    const first = { step: 'teams', order: MENU_ORDER };
    for (const bad of [null, '{', '3', '{"step":"nada"}', JSON.stringify({ step: 'teams', order: { blue: [0, 0, 1, 2, 3], red: [0, 1, 2, 3, 4] } })]) {
      expect(parsePreparation(bad)).toEqual(first);
    }
  });
});
