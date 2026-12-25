/**
 * Zona de los Specials de área: qué casillas alcanza cada uno. El dibujo está en
 * los datos de la skill (SpecialArea); formas y fuentes en docs/mecanicas/mapa.md §5.
 */
import type { SkillData, SpecialArea } from '../types';
import { fromGrid, toGrid, type Square } from './board';

/** Separación respecto del rival atacado: columnas a la derecha y líneas hacia abajo. */
interface Offset {
  readonly x: number;
  readonly y: number;
}

/** Casillas dibujadas con 'x' o 't', contadas desde la 't'. */
function drawnOffsets(rows: readonly string[]): Offset[] {
  const line = rows.findIndex((row) => row.includes('t'));
  const column = rows[line]?.indexOf('t') ?? -1;
  if (column < 0) throw new Error('La zona del Special no tiene una casilla "t"');
  return rows.flatMap((row, y) => [...row].flatMap((c, x) => (c === 'x' || c === 't' ? [{ x: x - column, y: y - line }] : [])));
}

/** Gira o refleja un dibujo hecho para atacar hacia arriba (o hacia arriba a la derecha). */
function turn({ x, y }: Offset, dx: number, dy: number): Offset {
  if (dx !== 0 && dy !== 0) return { x: dx > 0 ? x : -x, y: dy < 0 ? y : -y };
  if (dx !== 0) return dx > 0 ? { x: -y, y: x } : { x: y, y: -x };
  return dy <= 0 ? { x, y } : { x: -x, y: -y };
}

/** Casillas de la zona al atacar desde `from` al rival que está en `target`. */
export function specialAreaSquares(area: SpecialArea, from: Square, target: Square): ReadonlySet<Square> {
  const a = toGrid(from);
  const t = toGrid(target);
  const dx = t.column - a.column;
  const dy = t.line - a.line;
  const offsets =
    'straight' in area ? drawnOffsets(dx !== 0 && dy !== 0 ? area.diagonal : area.straight).map((o) => turn(o, dx, dy)) : drawnOffsets(area);
  return new Set(offsets.map((o) => fromGrid(t.column + o.x, t.line + o.y)).filter((s) => s !== undefined));
}

/** El dibujo de la zona del Special de esas skills, si es de área. */
export function specialAreaOf(skills: readonly SkillData[]): SpecialArea | null {
  for (const s of skills) if (s.slot === 'special' && s.special.trigger === 'before-combat') return s.special.area;
  return null;
}
