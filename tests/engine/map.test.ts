import { describe, expect, it } from 'vitest';
import { ALL_SQUARES, CAPTURE_ZONE, createBoard, distance, fromGrid, isSquare, neighbors, toGrid, type Square } from '../../src/engine/map/board';
import { canStandOn, entryCost, moveSquares, movementOf, movementRange, pathTo, type BoardUnit } from '../../src/engine/map/movement';
import { attackSquares, dangerArea, threatSquares } from '../../src/engine/map/range';
import type { MoveType } from '../../src/engine/types';

const EMPTY = Array.from({ length: 10 }, () => '........');
/** Tablero llano con algunas casillas cambiadas: { d5: 'F' }. */
function boardWith(tiles: Partial<Record<Square, string>> = {}) {
  const rows = EMPTY.map((r) => [...r]);
  for (const [square, code] of Object.entries(tiles)) {
    const { column, line } = toGrid(square as Square);
    rows[line]![column] = code;
  }
  return createBoard({ rows: rows.map((r) => r.join('')) });
}

const unit = (square: Square, moveType: MoveType = 'infantry', more: Partial<BoardUnit> = {}): BoardUnit => ({
  id: square, side: 'blue', square, moveType, range: 1, ...more,
});
const sorted = (squares: Iterable<Square>) => [...squares].sort();

describe('casillas', () => {
  it('a1 es la de abajo a la izquierda, como en la wiki', () => {
    expect(ALL_SQUARES).toHaveLength(80);
    expect(ALL_SQUARES[0]).toBe('a10');
    expect(toGrid('a1')).toEqual({ column: 0, line: 9 });
    expect(fromGrid(7, 0)).toBe('h10');
    expect(fromGrid(8, 0)).toBeUndefined();
    expect(fromGrid(0, 10)).toBeUndefined();
    expect(isSquare('a0')).toBe(false);
  });

  it('distancia en cruz y vecinas', () => {
    expect(distance('a1', 'c4')).toBe(5);
    expect(neighbors('a1')).toEqual(['a2', 'b1']);
    expect(neighbors('d5')).toEqual(['d6', 'e5', 'd4', 'c5']);
  });

  it('la zona de captura es de b4 a g7 (6 × 4)', () => {
    expect(CAPTURE_ZONE.size).toBe(24);
    for (const s of ['b4', 'g4', 'b7', 'g7'] as const) expect(CAPTURE_ZONE.has(s)).toBe(true);
    for (const s of ['a4', 'h7', 'b3', 'g8'] as const) expect(CAPTURE_ZONE.has(s)).toBe(false);
  });
});

describe('coste del terreno', () => {
  const costs = (code: string) => {
    const tile = boardWith({ d5: code }).tiles.get('d5')!;
    return (['infantry', 'armored', 'cavalry', 'flying'] as const).map((m) => entryCost(tile, m));
  };
  it.each([
    ['llano', '.', [1, 1, 1, 1]],
    ['puente', 'H', [1, 1, 1, 1]],
    ['bosque', 'F', [2, 1, null, 1]],
    ['trinchera', 'T', [1, 1, 3, 1]],
    ['agua', 'W', [null, null, null, 1]],
    ['montaña', 'M', [null, null, null, 1]],
    ['muro', '#', [null, null, null, null]],
    ['muro que se rompe', '1', [null, null, null, null]],
    ['fuera', 'x', [null, null, null, null]],
  ])('%s: infantería, acorazado, jinete y volador', (_, code, expected) => expect(costs(code)).toEqual(expected));
});

describe('movimiento', () => {
  it('en llano, un rombo con las casillas de cada tipo', () => {
    const count = (m: MoveType) => moveSquares(boardWith(), unit('d5', m), []).size;
    expect([count('armored'), count('infantry'), count('flying'), count('cavalry')]).toEqual([5, 13, 13, 25]);
  });

  it('Mobility Increased y Gallop suman; Gravity manda sobre los dos', () => {
    expect(movementOf('infantry', { bonus: 1 })).toBe(3);
    expect(movementOf('cavalry', { bonus: 2 })).toBe(5);
    expect(movementOf('cavalry', { bonus: 2, gravity: true })).toBe(1);
  });

  it('con Gravity entra en el bosque o la trinchera de al lado', () => {
    const gravity = { movement: { gravity: true } };
    expect(moveSquares(boardWith({ d6: 'F' }), unit('d5', 'infantry', gravity), []).has('d6')).toBe(true);
    expect(moveSquares(boardWith({ d6: 'T' }), unit('d5', 'cavalry', gravity), []).has('d6')).toBe(true);
    expect(moveSquares(boardWith({ d6: 'F' }), unit('d5', 'cavalry', gravity), []).has('d6')).toBe(false);
  });

  it('el bosque gasta todo el movimiento de la infantería', () => {
    const board = boardWith({ d6: 'F', c5: '#', e5: '#', d4: '#' });
    expect(sorted(moveSquares(board, unit('d5'), []))).toEqual(['d5', 'd6']);
    expect(moveSquares(board, unit('d5', 'infantry', { movement: { unslowed: true } }), []).has('d7')).toBe(true);
  });

  it('pasa por encima de los aliados, sin quedarse en su casilla', () => {
    const range = movementRange(boardWith(), unit('d5'), [unit('d6')]);
    expect(range.get('d6')).toMatchObject({ canStop: false });
    expect(range.get('d7')).toMatchObject({ cost: 2, canStop: true });
  });

  it('los rivales cortan el paso, salvo con Pass', () => {
    const board = boardWith({ c5: '#', e5: '#', d4: '#' });
    const foe = unit('d6', 'infantry', { side: 'red' });
    expect(sorted(moveSquares(board, unit('d5'), [foe]))).toEqual(['d5']);
    expect(sorted(moveSquares(board, unit('d5', 'infantry', { movement: { pass: true } }), [foe]))).toEqual(['c6', 'd5', 'd7', 'e6']);
  });

  it('da el camino más corto, rodeando lo que no puede pisar', () => {
    const board = boardWith({ d6: 'W' });
    const range = movementRange(board, unit('d5', 'cavalry', { movement: { bonus: 1 } }), []);
    const path = pathTo(range, 'd7')!;
    expect([path[0], path.at(-1), path.length]).toEqual(['d5', 'd7', 5]);
    expect(path).not.toContain('d6');
    expect(pathTo(range, 'a1')).toBeNull();
  });

  it('se puede colocar donde pisa y no hay nadie', () => {
    const board = boardWith({ d6: 'W', a10: 'x' });
    expect(canStandOn(board, unit('d5'), 'd6', [])).toBe(false);
    expect(canStandOn(board, unit('d5', 'flying'), 'd6', [])).toBe(true);
    expect(canStandOn(board, unit('d5', 'flying'), 'a10', [])).toBe(false);
    expect(canStandOn(board, unit('d5'), 'd7', [unit('d7')])).toBe(false);
  });
});

describe('alcance', () => {
  it('es exacto: rango 1 son las 4 vecinas y rango 2 las 8 a dos casillas', () => {
    expect(sorted(attackSquares(boardWith(), ['d5'], 1))).toEqual(['c5', 'd4', 'd6', 'e5']);
    expect(sorted(attackSquares(boardWith(), ['d5'], 2))).toEqual(['b5', 'c4', 'c6', 'd3', 'd7', 'e4', 'e6', 'f5']);
  });

  it('un muro solo es objetivo si se rompe; las esquinas, nunca', () => {
    const board = boardWith({ d6: '#', d4: '2', c5: 'x', e5: 'W' });
    expect(sorted(attackSquares(board, ['d5'], 1))).toEqual(['d4', 'e5']);
  });

  it('cuenta lo que alcanza después de moverse', () => {
    const threat = threatSquares(boardWith(), unit('d5', 'armored', { range: 2 }), []);
    expect(threat.has('d8')).toBe(true);
    expect(threat.has('d9')).toBe(false);
    expect(threat.has('d6')).toBe(true); // desde d4
  });

  it('la zona de peligro junta las de todo el equipo', () => {
    const units = [unit('a1', 'armored'), unit('h10', 'armored'), unit('d5', 'armored', { side: 'red' })];
    const danger = dangerArea(boardWith(), units, 'blue');
    expect(danger.has('a3') && danger.has('h8')).toBe(true);
    expect(danger.has('d6')).toBe(false);
  });
});
