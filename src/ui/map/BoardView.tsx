/**
 * El tablero en SVG: terreno, zona de captura, zonas de peligro, adónde llega
 * la unidad elegida y las fichas. Se maneja con el ratón o el dedo y con el
 * teclado (flechas, Enter y Escape).
 */
import { useMemo, useState } from 'preact/hooks';
import { ACTIONS_PER_TURN, CAPTURE_ZONE, ICE_VEINS, fromGrid, isPlayable, tileAt, toGrid, weaponTypeInfo, type Board, type MapData, type Square, type TeamSide, type UnitData, type Vein } from '../../engine';
import { MoveIcon, WeaponIcon, moveName, weaponName } from '../components/icons';
import { initials } from '../components/UnitToken';
import { BOARD_HEIGHT, BOARD_WIDTH, CornerPlates, TILE, type PlateInfo, TerrainLayer, tileName } from './terrain';
import { t, table } from '../i18n';

export interface BoardToken {
  readonly key: string;
  readonly side: TeamSide;
  readonly square: Square;
  readonly unit: UnitData;
  readonly hp: number;
  readonly maxHp: number;
  readonly isCaptain: boolean;
  /** Ya actuó en este turno: sale en gris. */
  readonly acted?: boolean;
}

export interface BoardViewProps {
  readonly map: MapData;
  readonly board: Board;
  readonly tokens: readonly BoardToken[];
  readonly selected: string | null;
  readonly move: ReadonlySet<Square>;
  readonly attack: ReadonlySet<Square>;
  /** Zona de peligro de cada equipo, si se enseña. */
  readonly danger: Readonly<Partial<Record<TeamSide, ReadonlySet<Square>>>>;
  /** Casillas que alcanza el Special de área del ataque que se está mirando. */
  readonly strike?: ReadonlySet<Square>;
  readonly veins?: Readonly<Partial<Record<Square, Vein>>>;
  /** La zona de captura, si se ha movido de su sitio. */
  readonly capture?: ReadonlySet<Square>;
  /** Turno y acciones; sin partida, las placas van con el turno 1. */
  readonly plates?: PlateInfo;
  readonly showCapture: boolean;
  readonly showStarts: boolean;
  readonly showCoordinates: boolean;
  readonly onSquare: (square: Square) => void;
  readonly onCancel: () => void;
}

const SIDE_COLOR: Readonly<Record<TeamSide, string>> = { blue: '#35c3dc', red: '#ff5a6a' };
const DANGER_COLOR: Readonly<Record<TeamSide, string>> = { blue: '#1f7fd6', red: '#c0177f' };
const STRIKE_COLOR = '#ffa21f';
export const SIDE_NAME = table<TeamSide>({ blue: 'blue', red: 'red' }, { blue: 'azul', red: 'rojo' });

/** Sin partida: turno 1, con todas las acciones y sin fase. */
const NO_MATCH: PlateInfo = { turn: 1, phase: null, actionsLeft: { blue: ACTIONS_PER_TURN, red: ACTIONS_PER_TURN } };

const corner = (square: Square) => {
  const { column, line } = toGrid(square);
  return { x: column * TILE, y: line * TILE };
};

/** "divine-vein-stone" → "Divine Vein (Stone)", como lo llama el juego. */
export const veinName = (vein: Vein): string => {
  const kind = vein.status.replace('divine-vein-', '');
  return `Divine Vein (${kind[0]!.toUpperCase()}${kind.slice(1)})`;
};

/** Borde de un grupo de casillas: los lados que dan a una casilla de fuera. */
function outline(squares: ReadonlySet<Square>): string {
  let d = '';
  for (const square of squares) {
    const { column, line } = toGrid(square);
    const { x, y } = corner(square);
    const open = (c: number, l: number) => {
      const s = fromGrid(c, l);
      return !s || !squares.has(s);
    };
    if (open(column, line - 1)) d += `M${x} ${y}h${TILE}`;
    if (open(column, line + 1)) d += `M${x} ${y + TILE}h${TILE}`;
    if (open(column - 1, line)) d += `M${x} ${y}v${TILE}`;
    if (open(column + 1, line)) d += `M${x + TILE} ${y}v${TILE}`;
  }
  return d;
}

function Squares({ squares, fill, opacity }: { readonly squares: Iterable<Square>; readonly fill: string; readonly opacity: number }) {
  return (
    <g fill={fill} opacity={opacity}>
      {[...squares].map((s) => {
        const { x, y } = corner(s);
        return <rect key={s} x={x + 1} y={y + 1} width={TILE - 2} height={TILE - 2} rx="3" />;
      })}
    </g>
  );
}

function Token({ token, selected }: { readonly token: BoardToken; readonly selected: boolean }) {
  const { x, y } = corner(token.square);
  const color = SIDE_COLOR[token.side];
  const { color: weaponColor, family } = weaponTypeInfo(token.unit.weaponType);
  return (
    <g transform={`translate(${x} ${y})`} style={{ color: '#fff' }}>
      <rect x="2" y="2" width="56" height="56" rx="7" fill={color} fill-opacity={selected ? 0.6 : 0.25} stroke={selected ? '#fff' : color} stroke-width={selected ? 3 : 2} />
      <g class={token.acted ? 'acted' : undefined}>
        <circle cx="30" cy="29" r="18.5" fill={`var(--color-${weaponColor})`} stroke={color} stroke-width="3" />
        <text x="30" y="29.5" text-anchor="middle" dominant-baseline="central" font-size="16" font-weight="800" fill="#fff">
          {initials(token.unit.name)}
        </text>
        <circle cx="10" cy="11" r="8.5" fill="var(--surface)" stroke={color} />
        <WeaponIcon family={family} x={3.5} y={4.5} size={13} />
        <circle cx="50" cy="11" r="8.5" fill="var(--surface)" stroke={color} />
        <MoveIcon move={token.unit.moveType} x={43.5} y={4.5} size={13} />
      </g>
      {token.isCaptain && <path d="M22 9l2 -8l4 4l2 -5l2 5l4 -4l2 8z" fill="#ffd34d" stroke="#6b5310" stroke-width="1" />}
      <rect x="7" y="49" width="46" height="6" rx="3" fill="#2a2e38" stroke="#10131a" stroke-width="1" />
      <rect x="7.5" y="49.5" width={Math.max(3, (45 * token.hp) / token.maxHp)} height="5" rx="2.5" fill={color} />
      <text x="7" y="49" font-size="12" font-weight="800" fill="#fff" stroke="#000" stroke-width="2.6" paint-order="stroke">
        {token.hp}
      </text>
    </g>
  );
}

/** Una Divine Vein: el borde del color de su equipo y, si es hielo, un bloque encima del suelo. */
function VeinTile({ square, vein }: { readonly square: Square; readonly vein: Vein }) {
  const { x, y } = corner(square);
  const color = SIDE_COLOR[vein.side];
  return (
    <g transform={`translate(${x} ${y})`}>
      {ICE_VEINS.has(vein.status) && (
        <g stroke="#e9fbff" stroke-width="1.2" stroke-linejoin="round">
          <path d="M8 30l9-18l14-5l13 6l9 17l-8 16l-14 7l-15-6z" fill="#8fdcf2" fill-opacity="0.8" />
          <path d="M8 30l14-4l9-19M22 26l13 4l9-17M35 30l18 0M35 30l-4 23M22 26l-6 21" fill="none" stroke-opacity="0.85" />
        </g>
      )}
      <rect x="3" y="3" width={TILE - 6} height={TILE - 6} rx="6" fill={color} fill-opacity="0.18" stroke={color} stroke-width="2" stroke-dasharray="5 4" />
      <text x="5" y="57" font-size="9" font-weight="700" fill="#fff" stroke="#000" stroke-width="2" paint-order="stroke">
        {veinName(vein).slice(13, -1)}
      </text>
    </g>
  );
}

export function BoardView(props: BoardViewProps) {
  const { map, board, tokens, selected, move, attack, danger, capture = CAPTURE_ZONE, onSquare, onCancel } = props;
  /** Casilla que se está mirando (con el ratón o las flechas). */
  const [focus, setFocus] = useState<{ readonly square: Square; readonly keyboard: boolean } | null>(null);
  const terrain = useMemo(() => <TerrainLayer board={board} theme={map.theme} />, [board, map]);

  const squareAt = (e: MouseEvent): Square | undefined => {
    const box = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
    return fromGrid(Math.floor(((e.clientX - box.left) / box.width) * 8), Math.floor(((e.clientY - box.top) / box.height) * 10));
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (step) {
      e.preventDefault();
      const from = toGrid(focus?.square ?? tokens.find((t) => t.key === selected)?.square ?? 'd5');
      const next = fromGrid(from.column + step[0]!, from.line + step[1]!);
      if (next) setFocus({ square: next, keyboard: true });
    } else if ((e.key === 'Enter' || e.key === ' ') && focus) {
      e.preventDefault();
      if (isPlayable(board, focus.square)) onSquare(focus.square);
    } else if (e.key === 'Escape') onCancel();
  };

  const vein = focus ? props.veins?.[focus.square] : undefined;
  const here = focus ? tokens.find((t) => t.square === focus.square) : undefined;
  const info = !focus
    ? t('Tap a unit to see where it can go. With the keyboard: arrows, Enter and Escape.', 'Toca una ficha para ver adónde llega. Con el teclado: flechas, Enter y Escape.')
    : [
        `${focus.square}: ${tileName(tileAt(board, focus.square))}`,
        capture.has(focus.square) ? t('capture area', 'zona de captura') : '',
        vein ? t(`${SIDE_NAME[vein.side]} team’s ${veinName(vein)}${ICE_VEINS.has(vein.status) ? ' (the other team cannot pass; one hit breaks it)' : ''}`, `${veinName(vein)} del equipo ${SIDE_NAME[vein.side]}${ICE_VEINS.has(vein.status) ? ' (el otro equipo no pasa; se rompe de un golpe)' : ''}`) : '',
        here ? `${here.unit.name} (${SIDE_NAME[here.side]}), ${here.hp}/${here.maxHp} HP, ${weaponName(weaponTypeInfo(here.unit.weaponType).family)}, ${moveName(here.unit.moveType)}${here.acted ? t(', already acted', ', ya actuó') : ''}` : '',
        move.has(focus.square) ? t('can move here', 'puede moverse aquí') : attack.has(focus.square) ? t('can attack here', 'puede atacar aquí') : '',
        props.strike?.has(focus.square) ? t('reached by the area-of-effect Special', 'le llega el Special de área') : '',
      ]
        .filter(Boolean)
        .join(' · ');

  return (
    <div class="board-box">
      <svg
        class="board"
        viewBox={`0 0 ${BOARD_WIDTH} ${BOARD_HEIGHT}`}
        tabIndex={0}
        role="application"
        aria-label={t(`Board: ${map.name}`, `Tablero: ${map.name}`)}
        aria-describedby="board-info"
        onClick={(e) => {
          const square = squareAt(e);
          if (square && isPlayable(board, square)) onSquare(square);
        }}
        onMouseMove={(e) => {
          const square = squareAt(e);
          if (square && square !== focus?.square) setFocus({ square, keyboard: false });
        }}
        onMouseLeave={() => setFocus(null)}
        onKeyDown={onKeyDown}
      >
        {terrain}
        {props.showCapture && (
          <>
            <Squares squares={capture} fill="#fff" opacity={0.12} />
            <path d={outline(capture)} stroke="#fff" stroke-opacity="0.85" stroke-width="2.5" stroke-linecap="square" fill="none" />
          </>
        )}
        {props.showStarts &&
          (['blue', 'red'] as const).map((side) =>
            map[side].map((square, i) => {
              const { x, y } = corner(square);
              return (
                <g key={square}>
                  <rect x={x + 4} y={y + 4} width="52" height="52" rx="8" fill={side === 'blue' ? '#2b8fb5' : '#c23a4b'} stroke="#fff" stroke-width="2" opacity="0.9" />
                  <text x={x + 30} y={y + 42} text-anchor="middle" font-size="34" font-weight="800" fill="#fff">
                    {i + 1}
                  </text>
                </g>
              );
            }),
          )}
        {(['blue', 'red'] as const).map((side) => {
          const squares = danger[side];
          return (
            squares && (
              <g key={side}>
                <Squares squares={squares} fill={DANGER_COLOR[side]} opacity={0.32} />
                <path d={outline(squares)} stroke={DANGER_COLOR[side]} stroke-width="4" stroke-linecap="square" fill="none" />
              </g>
            )
          );
        })}
        <Squares squares={move} fill="#1f6dff" opacity={0.62} />
        <Squares squares={[...attack].filter((s) => !move.has(s))} fill="#ff2d3f" opacity={0.48} />
        {Object.entries(props.veins ?? {}).map(([square, v]) => (
          <VeinTile key={square} square={square as Square} vein={v!} />
        ))}
        {props.strike && (
          <>
            <Squares squares={props.strike} fill={STRIKE_COLOR} opacity={0.5} />
            <path d={outline(props.strike)} stroke={STRIKE_COLOR} stroke-width="4" stroke-linecap="square" fill="none" />
          </>
        )}
        <CornerPlates info={props.plates ?? NO_MATCH} />
        {tokens.map((t) => (
          <Token key={t.key} token={t} selected={t.key === selected} />
        ))}
        {props.showCoordinates && (
          <g text-anchor="end" font-size="11" fill="#fff" stroke="#000" stroke-width="2.4" paint-order="stroke">
            {[...board.tiles].map(([square, tile]) => {
              const { x, y } = corner(square);
              return tile.terrain !== 'outside' && (
                <text key={square} x={x + 57} y={y + 57}>
                  {square}
                </text>
              );
            })}
          </g>
        )}
        {focus && isPlayable(board, focus.square) && (
          <rect
            x={corner(focus.square).x + 1.5}
            y={corner(focus.square).y + 1.5}
            width={TILE - 3}
            height={TILE - 3}
            fill="none"
            stroke="#ffe27a"
            stroke-width={focus.keyboard ? 4 : 2}
          />
        )}
      </svg>
      <p id="board-info" class="board-info small muted" aria-live={focus?.keyboard ? 'polite' : 'off'}>
        {info}
      </p>
    </div>
  );
}
