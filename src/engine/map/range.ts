/** Alcance de ataque y zona de peligro. Reglas y fuentes en docs/mecanicas/mapa.md §4. */
import { ALL_SQUARES, distance, rowsColumnsBetween, tileAt, type Board, type Square, type TeamSide } from './board';
import { moveSquares, type BoardUnit } from './movement';

/** En esta casilla puede haber algo que atacar: una unidad o un muro que se rompe. */
export function isTarget(board: Board, square: Square): boolean {
  const { terrain, hits } = tileAt(board, square);
  return terrain !== 'outside' && (terrain !== 'wall' || hits !== undefined);
}

/**
 * Casillas que alcanza un ataque desde cualquiera de `from`. El alcance es
 * exacto (un arco no llega a la casilla de al lado) y no lo corta nada, ni un muro.
 * Con `to`, llega a todas las distancias de `range` a `to` (Styles).
 */
export function attackSquares(board: Board, from: Iterable<Square>, range: number, to = range, rowsColumns = Infinity): ReadonlySet<Square> {
  const origins = [...from];
  return new Set(ALL_SQUARES.filter((square) => isTarget(board, square) && origins.some((o) => inReach(o, square, { from: range, to, rowsColumns }))));
}

/** A qué casillas llega un ataque: entre dos distancias y, algunos Styles, solo en N filas o N columnas. */
export interface Reach {
  readonly from: number;
  readonly to: number;
  readonly rowsColumns?: number;
}

export function inReach(origin: Square, target: Square, { from, to, rowsColumns = Infinity }: Reach): boolean {
  const gap = distance(origin, target);
  return gap >= from && gap <= to && rowsColumnsBetween(origin, target) <= rowsColumns;
}

/** Casillas que una unidad puede atacar este turno, moviéndose antes o sin moverse. */
export function threatSquares(board: Board, unit: BoardUnit, units: readonly BoardUnit[]): ReadonlySet<Square> {
  return attackSquares(board, moveSquares(board, unit, units), unit.range);
}

/** Zona de peligro: todo lo que puede atacar alguna unidad de ese equipo. */
export function dangerArea(board: Board, units: readonly BoardUnit[], side: TeamSide): ReadonlySet<Square> {
  const danger = new Set<Square>();
  for (const unit of units) if (unit.side === side) for (const square of threatSquares(board, unit, units)) danger.add(square);
  return danger;
}
