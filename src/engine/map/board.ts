/**
 * El tablero: casillas, terreno y lectura de los mapas de data/maps/.
 * Reglas y fuentes en docs/mecanicas/mapa.md.
 *
 * Las casillas se nombran como en la wiki: columna a-h de izquierda a derecha y
 * fila 1-10 de abajo arriba ("a1" es la de abajo a la izquierda).
 */

export const BOARD_COLUMNS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export type BoardColumn = (typeof BOARD_COLUMNS)[number];
export type BoardRow = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
export const BOARD_ROW_COUNT = 10;

export type Square = `${BoardColumn}${BoardRow}`;

/** Las 80 casillas, de arriba abajo y de izquierda a derecha (como se ven). */
export const ALL_SQUARES: readonly Square[] = Array.from({ length: BOARD_ROW_COUNT }, (_, i) => BOARD_ROW_COUNT - i).flatMap(
  (row) => BOARD_COLUMNS.map((column) => `${column}${row}` as Square),
);

const SQUARE_SET: ReadonlySet<string> = new Set(ALL_SQUARES);

export function isSquare(value: unknown): value is Square {
  return typeof value === 'string' && SQUARE_SET.has(value);
}

/** Posición en pantalla: columna 0-7 desde la izquierda y línea 0-9 desde arriba. */
export interface GridPosition {
  readonly column: number;
  readonly line: number;
}

export function toGrid(square: Square): GridPosition {
  return { column: BOARD_COLUMNS.indexOf(square[0] as BoardColumn), line: BOARD_ROW_COUNT - Number(square.slice(1)) };
}

/** Casilla de una posición, o undefined si cae fuera de las 8 × 10. */
export function fromGrid(column: number, line: number): Square | undefined {
  const name = `${BOARD_COLUMNS[column] ?? '?'}${BOARD_ROW_COUNT - line}`;
  return isSquare(name) ? name : undefined;
}

/** Casillas de distancia (pasos en cruz, sin contar obstáculos). */
export function distance(from: Square, to: Square): number {
  const a = toGrid(from);
  const b = toGrid(to);
  return Math.abs(a.column - b.column) + Math.abs(a.line - b.line);
}

// ── Terreno ──────────────────────────────────────────────────────────────

/** 'outside': las dos esquinas que ocupan el marcador y el tiempo; no se juega en ellas. */
export const TERRAINS = ['plain', 'forest', 'mountain', 'water', 'trench', 'wall', 'outside'] as const;
export type Terrain = (typeof TERRAINS)[number];

export interface Tile {
  readonly terrain: Terrain;
  /** Puente: es llano; solo cambia el dibujo (en qué dirección se cruza). */
  readonly bridge?: 'vertical' | 'horizontal';
  /** Golpes que aguanta un muro que se puede romper; sin este campo, el muro no se rompe. */
  readonly hits?: 1 | 2;
}

/** Letra de cada casilla en las `rows` de un mapa. */
export const TILE_CODES: Readonly<Record<string, Tile>> = {
  '.': { terrain: 'plain' },
  F: { terrain: 'forest' },
  M: { terrain: 'mountain' },
  W: { terrain: 'water' },
  T: { terrain: 'trench' },
  H: { terrain: 'plain', bridge: 'vertical' },
  '=': { terrain: 'plain', bridge: 'horizontal' },
  '#': { terrain: 'wall' },
  '1': { terrain: 'wall', hits: 1 },
  '2': { terrain: 'wall', hits: 2 },
  x: { terrain: 'outside' },
};

// ── Mapas (data/maps/*.json) ─────────────────────────────────────────────

export const MAP_THEMES = ['grass', 'desert', 'stone'] as const;
export type MapTheme = (typeof MAP_THEMES)[number];

export const TEAM_SIDES = ['blue', 'red'] as const;
export type TeamSide = (typeof TEAM_SIDES)[number];

export const TEAM_SIZE = 5;

export interface MapData {
  /** Identificador en kebab-case, p. ej. "underwater". */
  readonly id: string;
  /** Código del mapa en la wiki, p. ej. "ZR012". */
  readonly wikiId: string;
  readonly name: string;
  /** Solo para el dibujo. */
  readonly theme: MapTheme;
  /** Las 10 filas de arriba abajo, con una letra por casilla (TILE_CODES). */
  readonly rows: readonly string[];
  /** Casillas de salida, en el orden del equipo (la primera es la del capitán). */
  readonly blue: readonly Square[];
  readonly red: readonly Square[];
}

export interface Board {
  readonly tiles: ReadonlyMap<Square, Tile>;
}

export function createBoard(map: Pick<MapData, 'rows'>): Board {
  const tiles = new Map<Square, Tile>();
  for (const square of ALL_SQUARES) {
    const { column, line } = toGrid(square);
    const code = map.rows[line]?.[column];
    const tile = code === undefined ? undefined : TILE_CODES[code];
    if (!tile) throw new Error(`Mapa mal escrito: casilla ${square} con "${code ?? ''}"`);
    tiles.set(square, tile);
  }
  return { tiles };
}

export function tileAt(board: Board, square: Square): Tile {
  const tile = board.tiles.get(square);
  if (!tile) throw new Error(`Casilla desconocida: ${square}`);
  return tile;
}

export const isPlayable = (board: Board, square: Square): boolean => tileAt(board, square).terrain !== 'outside';

/** Casillas vecinas en cruz (de 2 a 4), jugables o no. */
export function neighbors(square: Square): Square[] {
  const { column, line } = toGrid(square);
  return [
    fromGrid(column, line - 1),
    fromGrid(column + 1, line),
    fromGrid(column, line + 1),
    fromGrid(column - 1, line),
  ].filter((s) => s !== undefined);
}

/** Zona de captura: la misma en todos los mapas (6 × 4 en el centro, de b4 a g7). */
/** Cuántas filas o columnas centradas en `a` hacen falta para que entre `b` (3 = "3 filas o 3 columnas"). */
export function rowsColumnsBetween(a: Square, b: Square): number {
  const [p, q] = [toGrid(a), toGrid(b)];
  return 2 * Math.min(Math.abs(p.line - q.line), Math.abs(p.column - q.column)) + 1;
}

export const CAPTURE_ZONE: ReadonlySet<Square> = new Set(
  ALL_SQUARES.filter((square) => {
    const { column, line } = toGrid(square);
    return column >= 1 && column <= 6 && line >= 3 && line <= 6;
  }),
);
