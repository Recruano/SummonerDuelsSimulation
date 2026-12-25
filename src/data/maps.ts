/// <reference types="vite/types/importMeta.d.ts" />
/** Carga y valida los mapas de data/maps/ (formato en data/README.md). */
import {
  ALL_SQUARES,
  BOARD_COLUMNS,
  BOARD_ROW_COUNT,
  MAP_THEMES,
  TEAM_SIDES,
  TEAM_SIZE,
  TILE_CODES,
  createBoard,
  isSquare,
  tileAt,
  toGrid,
  type MapData,
  type Square,
} from '../engine/map/board';

const files = import.meta.glob<unknown>('../../data/maps/*.json', { eager: true, import: 'default' });

const KEYS = ['id', 'wikiId', 'name', 'theme', 'rows', 'blue', 'red'];

/** El marcador (arriba a la izquierda) y el tiempo (abajo a la derecha) tapan 2 × 2 casillas. */
export const OUTSIDE_SQUARES: ReadonlySet<Square> = new Set(
  ALL_SQUARES.filter((square) => {
    const { column, line } = toGrid(square);
    return (column < 2 && line < 2) || (column >= 6 && line >= 8);
  }),
);

/** Problemas de un mapa (vacío si está bien). `file` es su nombre sin ".json". */
export function mapProblems(input: unknown, file: string): string[] {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return ['debe ser un objeto'];
  const map = input as Record<string, unknown>;
  const problems: string[] = [];
  for (const key of Object.keys(map)) if (!KEYS.includes(key)) problems.push(`${key}: campo desconocido`);

  if (typeof map.name !== 'string' || map.name.trim() === '') problems.push('name: debe ser un texto no vacío');
  if (typeof map.wikiId !== 'string' || !/^ZR\d{3}$/.test(map.wikiId)) problems.push('wikiId: debe ser como "ZR012"');
  if (typeof map.id !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(map.id)) problems.push('id: debe estar en kebab-case');
  else if (`${String(map.wikiId).toLowerCase()}-${map.id}` !== file) problems.push(`id: el archivo debe llamarse "${String(map.wikiId).toLowerCase()}-${map.id}.json"`);
  if (!(MAP_THEMES as readonly unknown[]).includes(map.theme)) problems.push(`theme: se esperaba uno de ${MAP_THEMES.join(', ')}`);

  const rows = map.rows;
  if (!Array.isArray(rows) || rows.length !== BOARD_ROW_COUNT) return [...problems, `rows: deben ser ${BOARD_ROW_COUNT} filas`];
  rows.forEach((row: unknown, i) => {
    if (typeof row !== 'string' || row.length !== BOARD_COLUMNS.length) problems.push(`rows[${i}]: deben ser ${BOARD_COLUMNS.length} letras`);
    else for (const code of row) if (!Object.hasOwn(TILE_CODES, code)) problems.push(`rows[${i}]: letra desconocida "${code}"`);
  });
  if (problems.some((p) => p.startsWith('rows'))) return problems;

  const board = createBoard({ rows: rows as string[] });
  for (const square of ALL_SQUARES) {
    if ((tileAt(board, square).terrain === 'outside') !== OUTSIDE_SQUARES.has(square)) {
      problems.push(`${square}: las casillas "x" son a9, a10, b9, b10, g1, g2, h1 y h2`);
    }
  }

  const starts: unknown[] = [];
  for (const side of TEAM_SIDES) {
    const list = map[side];
    if (!Array.isArray(list) || list.length !== TEAM_SIZE) {
      problems.push(`${side}: deben ser ${TEAM_SIZE} casillas de salida`);
      continue;
    }
    starts.push(...list);
    for (const square of list as unknown[]) {
      if (!isSquare(square)) problems.push(`${side}: casilla no válida ${JSON.stringify(square)}`);
      else if (tileAt(board, square).terrain !== 'plain') problems.push(`${side}: ${square} no es llano`);
    }
  }
  if (new Set(starts).size !== starts.length) problems.push('blue/red: casilla de salida repetida');
  return problems;
}

/** Los mapas, por su código de la wiki (ZR001, ZR002…). */
export function loadMaps(): readonly MapData[] {
  const problems: string[] = [];
  const maps: MapData[] = [];
  for (const [path, json] of Object.entries(files)) {
    const file = path.split('/').pop()!.replace(/\.json$/, '');
    const found = mapProblems(json, file);
    problems.push(...found.map((p) => `${file}.json ${p}`));
    if (found.length === 0) maps.push(json as MapData);
  }
  if (problems.length > 0) throw new Error(`Mapas no válidos en data/maps/:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  return maps.sort((a, b) => a.wikiId.localeCompare(b.wikiId));
}
