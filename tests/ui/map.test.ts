import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { loadMaps } from '../../src/data/maps';
import {
  chooseTeam,
  duelTeams,
  emptyMapState,
  isReady,
  missingIn,
 
  moveUnit,
  occupant,
  parseMapState,
  placeUnit,
  plainBuild,
  replaceUnit,
  setMovement,
  toStarts,
  unitAt,
  type MapContext,
  type UnitRef,
} from '../../src/ui/map/model';

import { exampleMapState, exampleTeams } from './examples';

const { unitsById } = loadGameData();
const ctx: MapContext = { maps: loadMaps(), unitsById };
const teams = exampleTeams(ctx);
const start = exampleMapState(ctx);
const sigurd: UnitRef = { side: 'blue', index: 0 };
const elise: UnitRef = { side: 'blue', index: 1 };
const mapById = (id: string) => ctx.maps.find((m) => m.id === id)!;

describe('pantalla del mapa: estado', () => {
  it('la primera vez no hay ningún héroe puesto', () => {
    const empty = parseMapState(null, ctx);
    expect(empty.teams.blue.concat(empty.teams.red).map((u) => u.build)).toEqual(Array(10).fill(null));
    expect([isReady(empty), missingIn(empty, 'blue'), occupant(empty, 'a4')]).toEqual([false, 5, null]);
    expect(parseMapState(JSON.stringify(empty), ctx)).toEqual(empty);
  });

  it('se llena puesto a puesto, y un héroe se puede quitar', () => {
    const one = replaceUnit(emptyMapState(ctx), elise, plainBuild('elise-sincere-sister'), ctx);
    expect([missingIn(one, 'blue'), missingIn(one, 'red'), occupant(one, 'b3')]).toEqual([4, 5, elise]);
    expect(duelTeams(one, ctx).blue.map((b) => b?.unitId ?? null)).toEqual([null, 'elise-sincere-sister', null, null, null]);
    expect(parseMapState(JSON.stringify(one), ctx)).toEqual(one);
    const full = chooseTeam(chooseTeam(one, 'blue', teams[0]!, ctx), 'red', teams[1]!, ctx);
    expect(isReady(full)).toBe(true);
    expect(isReady(replaceUnit(full, elise, null, ctx))).toBe(false);
  });

  it('los equipos de ejemplo salen en Underwater en sus casillas', () => {
    expect(start.mapId).toBe('underwater');
    expect(start.teams.blue.map((u) => [u.build.unitId.split('-')[0], u.square])).toEqual([
      ['sigurd', 'a4'],
      ['elise', 'b3'],
      ['baldr', 'b2'],
      ['jormungandr', 'c2'],
      ['corrin', 'd1'],
    ]);
  });

  it('mueve solo adonde llega', () => {
    expect(unitAt(moveUnit(start, sigurd, 'a7', ctx), sigurd).square).toBe('a7');
    expect(moveUnit(start, sigurd, 'a8', ctx)).toBe(start);
    const gallop = setMovement(start, sigurd, { bonus: 2, gravity: false, pass: false });
    expect(unitAt(moveUnit(gallop, sigurd, 'b8', ctx), sigurd).square).toBe('b8');
  });

  it('coloca en cualquier casilla que pueda pisar, y se cambia el sitio con quien esté', () => {
    expect(unitAt(placeUnit(start, sigurd, 'f3', ctx), sigurd).square).toBe('f3');
    expect(placeUnit(start, sigurd, 'b4', ctx)).toBe(start); // agua
    const swapped = placeUnit(start, sigurd, 'b3', ctx);
    expect([unitAt(swapped, sigurd).square, unitAt(swapped, elise).square]).toEqual(['b3', 'a4']);
  });

  it('no cambia el sitio si el otro no puede pisar esa casilla', () => {
    const elincia: UnitRef = { side: 'red', index: 1 };
    const overWater = placeUnit(start, elincia, 'd3', ctx);
    expect(unitAt(overWater, elincia).square).toBe('d3');
    expect(placeUnit(overWater, elincia, 'a4', ctx)).toBe(overWater);
  });

  it('al cambiar de mapa, todos vuelven a las salidas de ese mapa', () => {
    const next = toStarts(moveUnit(start, sigurd, 'a7', ctx), mapById('bridges'));
    expect(next.mapId).toBe('bridges');
    expect(next.teams.blue.map((u) => u.square)).toEqual(mapById('bridges').blue);
    expect(next.teams.red.map((u) => u.square)).toEqual(mapById('bridges').red);
  });

  it('otro héroe ocupa el mismo sitio, o el más cercano que pueda pisar', () => {
    const elincia: UnitRef = { side: 'red', index: 1 };
    const overWater = placeUnit(start, elincia, 'd3', ctx);
    const next = replaceUnit(overWater, elincia, plainBuild('alfonse-prince-of-askr'), ctx);
    expect(['c3', 'd2', 'f3', 'd4']).toContain(unitAt(next, elincia).square);
    expect(occupant(next, unitAt(next, elincia).square)).toEqual(elincia);
    expect(unitAt(replaceUnit(start, sigurd, plainBuild('alfonse-prince-of-askr'), ctx), sigurd).square).toBe('a4');
  });

  it('cambia el equipo entero', () => {
    const next = chooseTeam(start, 'red', teams.find((t) => t.id === 'leonie')!, ctx);
    expect(next.teams.red.map((u) => u.build.unitId)[0]).toBe('leonie-relentless-rays');
    expect(next.teams.red.map((u) => u.square)).toEqual(start.teams.red.map((u) => u.square));
  });

  it('se guarda y se lee igual; lo que no vale, se descarta', () => {
    const moved = setMovement(moveUnit(start, sigurd, 'a7', ctx), elise, { bonus: 1, gravity: true, pass: true });
    expect(parseMapState(JSON.stringify(moved), ctx)).toEqual(moved);
    for (const bad of [null, 'x', '{}', '{"mapId":"nada"}', JSON.stringify({ ...start, teams: { blue: [], red: [] } })]) expect(parseMapState(bad, ctx)).toEqual(emptyMapState(ctx));
    // Dos en la misma casilla o en el agua: a las salidas.
    const twice = JSON.stringify(start).replace('"a4"', '"b3"');
    expect(parseMapState(twice, ctx)).toEqual(start);
    expect(parseMapState(JSON.stringify(start).replace('"a4"', '"b4"'), ctx)).toEqual(start);
  });
});
