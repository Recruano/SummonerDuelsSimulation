/**
 * Movimiento: cuánto cuesta entrar en cada terreno y hasta dónde llega una
 * unidad. Reglas y fuentes en docs/mecanicas/mapa.md §3.
 */
import type { MoveType, WeaponRange } from '../types';
import { isPlayable, neighbors, tileAt, type Board, type Square, type TeamSide, type Tile } from './board';

/** Casillas que mueve cada tipo, sin efectos. */
export const BASE_MOVEMENT: Readonly<Record<MoveType, number>> = { infantry: 2, armored: 1, cavalry: 3, flying: 2 };

/**
 * Lo que cambia el movimiento de una unidad. Los cuatro primeros campos también
 * se pueden poner a mano; los demás los calcula la partida (mobility.ts).
 */
export interface MovementEffects {
  /** Casillas de más: 1 (Mobility Increased) o 2 (Gallop). No se suman entre sí: vale la mayor. */
  readonly bonus?: number;
  /** Gravity: 1 casilla, aunque tenga movimiento de más o el terreno frene. */
  readonly gravity?: boolean;
  /** Pass: atraviesa casillas con rivales (no puede acabar en ellas). */
  readonly pass?: boolean;
  /** Traverse Terrain: el terreno no la frena (lo que no puede pisar, sigue sin poder). */
  readonly unslowed?: boolean;
  /** Leap: cruza lo que solo pisan los voladores, si no son dos casillas seguidas. */
  readonly leap?: boolean;
  /** Casillas que la frenan: puede entrar en ellas, pero no seguir (Bulwark). */
  readonly stops?: ReadonlySet<Square>;
  /** Casillas que le cuestan 1 más (Piercing Glare, Divine Veins). */
  readonly slow?: ReadonlySet<Square>;
  /** Casillas de aliados por las que pasa sin gastar movimiento (Pathfinder). */
  readonly bypass?: ReadonlySet<Square>;
  /** Casillas a las que se puede teletransportar. */
  readonly warps?: ReadonlySet<Square>;
  /** Canto: puede gastar esto en lugar de su movimiento. */
  readonly limit?: number;
}

/** Una unidad puesta en el tablero: solo lo que necesitan el movimiento y el alcance. */
export interface BoardUnit {
  readonly id: string;
  readonly side: TeamSide;
  readonly square: Square;
  readonly moveType: MoveType;
  readonly range: WeaponRange;
  readonly movement?: MovementEffects;
}

export function movementOf(moveType: MoveType, effects: MovementEffects = {}): number {
  return effects.gravity ? 1 : BASE_MOVEMENT[moveType] + (effects.bonus ?? 0);
}

/** Movimiento que cuesta entrar en una casilla, o null si ese tipo no puede pisarla. */
export function entryCost(tile: Tile, moveType: MoveType): number | null {
  switch (tile.terrain) {
    case 'plain':
      return 1;
    case 'forest':
      if (moveType === 'cavalry') return null;
      return moveType === 'infantry' ? 2 : 1;
    case 'trench':
      return moveType === 'cavalry' ? 3 : 1;
    case 'water':
    case 'mountain':
      return moveType === 'flying' ? 1 : null;
    case 'wall':
    case 'outside':
      return null;
  }
}

export interface Step {
  /** Movimiento gastado para llegar. */
  readonly cost: number;
  /** Casilla anterior del camino (null en la de salida). */
  readonly from: Square | null;
  /** Puede quedarse aquí (no hay otra unidad). */
  readonly canStop: boolean;
}

/**
 * Casillas a las que llega una unidad con su movimiento normal, con el camino
 * más corto. Incluye la suya y las que solo cruza (`canStop: false`).
 * `others` son las demás unidades del tablero: los aliados dejan pasar y los
 * rivales no, salvo con Pass. Con Leap cruza también las que solo pisan los voladores.
 */
export function movementRange(board: Board, unit: BoardUnit, others: readonly BoardUnit[]): ReadonlyMap<Square, Step> {
  const effects = unit.movement ?? {};
  const movement = movementOf(unit.moveType, effects);
  const limit = effects.limit ?? movement;
  const occupied = new Map(others.filter((o) => o.id !== unit.id).map((o) => [o.square, o.side]));
  const reached = new Map<Square, Step>([[unit.square, { cost: 0, from: null, canStop: true }]]);
  /** Las que cruza con Leap: desde ellas no puede pasar a otra así. */
  const leapt = new Set<Square>();
  // Los costes son enteros pequeños: se recorren las casillas por coste.
  const pending: Square[][] = [[unit.square]];
  for (let cost = 0; cost <= limit; cost++) {
    // La lista puede crecer mientras se recorre: pasar por un aliado con Pathfinder cuesta 0.
    for (const square of (pending[cost] ??= [])) {
      if (reached.get(square)!.cost !== cost) continue; // ya se llegó por menos
      if (square !== unit.square && effects.stops?.has(square)) continue;
      for (const next of neighbors(square)) {
        const occupant = occupied.get(next);
        if (occupant !== undefined && occupant !== unit.side && !effects.pass) continue;
        const onFoot = entryCost(tileAt(board, next), unit.moveType);
        // Leap: una casilla que solo pisan los voladores, y no dos seguidas (wiki, "Leap"). Los muros y
        // el hielo tampoco los pisan ellos. TODO(verificar): que cueste 1, como a un volador, y que
        // valga con el bosque para la caballería (sale del texto; la nota de la wiki no es clara).
        const terrainCost = onFoot ?? (effects.leap && !leapt.has(square) ? entryCost(tileAt(board, next), 'flying') : null);
        if (terrainCost === null) continue;
        if (onFoot === null) leapt.add(next);
        // El coste nunca supera el movimiento de la unidad: con Gravity, un
        // bosque o una trinchera cuestan 1.
        // TODO(verificar): que en Canto el tope siga siendo su movimiento normal.
        const slowed = terrainCost + (effects.slow?.has(next) ? 1 : 0);
        const free = effects.bypass?.has(next) && occupant === unit.side;
        const total = cost + (free ? 0 : effects.unslowed ? 1 : Math.min(slowed, movement));
        if (total > limit || total >= (reached.get(next)?.cost ?? Infinity)) continue;
        reached.set(next, { cost: total, from: square, canStop: occupant === undefined && onFoot !== null });
        (pending[total] ??= []).push(next);
      }
    }
  }
  return reached;
}

/** Casillas donde la unidad puede acabar su movimiento, incluida la suya. */
export function moveSquares(board: Board, unit: BoardUnit, others: readonly BoardUnit[]): ReadonlySet<Square> {
  const squares = new Set<Square>();
  for (const [square, step] of movementRange(board, unit, others)) if (step.canStop) squares.add(square);
  for (const square of unit.movement?.warps ?? []) if (canStandOn(board, unit, square, others)) squares.add(square);
  return squares;
}

/** Camino hasta una casilla, con la de salida y la de llegada, o null si no llega. */
export function pathTo(range: ReadonlyMap<Square, Step>, to: Square): Square[] | null {
  const path: Square[] = [];
  for (let square: Square | null = to; square !== null; ) {
    const step: Step | undefined = range.get(square);
    if (!step) return null;
    path.unshift(square);
    square = step.from;
  }
  return path;
}

/** Puede estar en esa casilla (al colocarla a mano): la pisa y no hay otra unidad. */
export function canStandOn(board: Board, unit: Pick<BoardUnit, 'id' | 'moveType'>, square: Square, others: readonly BoardUnit[]): boolean {
  return (
    isPlayable(board, square) &&
    entryCost(tileAt(board, square), unit.moveType) !== null &&
    !others.some((o) => o.id !== unit.id && o.square === square)
  );
}
