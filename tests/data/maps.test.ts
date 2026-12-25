import { describe, expect, it } from 'vitest';
import { loadMaps, mapProblems } from '../../src/data/maps';
import { ALL_SQUARES, BOARD_ROW_COUNT, createBoard, fromGrid, tileAt, toGrid, type Square } from '../../src/engine/map/board';

const maps = loadMaps();

/** La casilla opuesta: girar el tablero 180°. */
const opposite = (square: Square): Square => {
  const { column, line } = toGrid(square);
  return fromGrid(7 - column, BOARD_ROW_COUNT - 1 - line)!;
};

describe('data/maps', () => {
  it('están los 21 mapas de Summoner Duels, de ZR001 a ZR021', () => {
    expect(maps.map((m) => m.wikiId)).toEqual(Array.from({ length: 21 }, (_, i) => `ZR0${String(i + 1).padStart(2, '0')}`));
    expect(new Set(maps.map((m) => m.id)).size).toBe(21);
  });

  it.each(maps.map((m) => [m.name, m] as const))('%s es igual para los dos equipos (girado 180°)', (_, map) => {
    const board = createBoard(map);
    for (const square of ALL_SQUARES) {
      const a = tileAt(board, square);
      const b = tileAt(board, opposite(square));
      expect({ square, terrain: a.terrain, bridge: a.bridge, hits: a.hits }).toEqual({ square, terrain: b.terrain, bridge: b.bridge, hits: b.hits });
    }
    expect(map.blue.map(opposite)).toEqual(map.red);
  });

  it('Underwater tiene su terreno', () => {
    const board = createBoard(maps.find((m) => m.id === 'underwater')!);
    const water = ALL_SQUARES.filter((s) => tileAt(board, s).terrain === 'water');
    const trenches = ALL_SQUARES.filter((s) => tileAt(board, s).terrain === 'trench');
    expect(water).toHaveLength(22);
    expect(trenches).toEqual(['b6', 'g5']);
  });
});

describe('mapProblems', () => {
  const ok = maps.find((m) => m.id === 'underwater')!;
  const file = 'zr012-underwater';

  it('acepta un mapa bien escrito', () => expect(mapProblems(ok, file)).toEqual([]));

  it.each([
    ['falta una fila', { rows: ok.rows.slice(1) }, 'deben ser 10 filas'],
    ['fila corta', { rows: ['xxWW', ...ok.rows.slice(1)] }, 'rows[0]: deben ser 8 letras'],
    ['letra desconocida', { rows: ['xxWW..W?', ...ok.rows.slice(1)] }, 'letra desconocida "?"'],
    ['esquina que falta', { rows: ['..WW..WW', ...ok.rows.slice(1)] }, 'a10: las casillas "x"'],
    ['salida en el agua', { blue: ['b4', 'b3', 'b2', 'c2', 'd1'] }, 'blue: b4 no es llano'],
    ['salida repetida', { blue: ['b3', 'b3', 'b2', 'c2', 'd1'] }, 'casilla de salida repetida'],
    ['salida que no existe', { red: ['z9', 'g8', 'g9', 'f9', 'e10'] }, 'casilla no válida "z9"'],
    ['faltan salidas', { red: ['h7'] }, 'red: deben ser 5'],
    ['ambiente desconocido', { theme: 'lava' }, 'theme:'],
    ['otro nombre de archivo', { id: 'under-water' }, 'el archivo debe llamarse "zr012-under-water.json"'],
    ['campo de más', { nota: '' }, 'nota: campo desconocido'],
  ])('rechaza: %s', (_, change, message) => {
    expect(mapProblems({ ...ok, ...change }, file).join('\n')).toContain(message);
  });
});
