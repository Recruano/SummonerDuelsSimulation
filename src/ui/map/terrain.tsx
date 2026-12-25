/**
 * Dibujos propios del terreno en SVG, uno por ambiente (hierba, desierto,
 * piedra). No son los del juego: solo se parecen en la forma y los colores.
 * Cada casilla mide TILE × TILE; el tablero, 8 × 10 casillas.
 */
import type { JSX } from 'preact';
import {
  ACTIONS_PER_TURN,
  ALL_SQUARES,
  BOARD_COLUMNS,
  BOARD_ROW_COUNT,
  MATCH_TURNS,
  fromGrid,
  tileAt,
  toGrid,
  type Board,
  type MapTheme,
  type TeamSide,
  type Tile,
} from '../../engine';
import { t, table } from '../i18n';

export const TILE = 60;
export const BOARD_WIDTH = TILE * BOARD_COLUMNS.length;
export const BOARD_HEIGHT = TILE * BOARD_ROW_COUNT;

interface Palette {
  readonly ground: string;
  readonly grid: string;
  /** Muro: parte de arriba, frente y líneas. */
  readonly wall: readonly [top: string, front: string, line: string];
  /** Montaña: luz, base y sombra. */
  readonly rock: readonly [light: string, base: string, dark: string];
  /** Orilla del agua. */
  readonly rim: string;
  readonly rimDark: string;
  readonly bridge: string;
  readonly bridgeLine: string;
  readonly trench: string;
  readonly post: string;
}

const PALETTES: Readonly<Record<MapTheme, Palette>> = {
  grass: {
    ground: '#6a994c',
    grid: 'rgb(30 60 20 / 28%)',
    wall: ['#c3bfb3', '#85817a', '#5f5b54'],
    rock: ['#d9d5cb', '#8f8b84', '#55524e'],
    rim: '#cfc8b8',
    rimDark: '#7b756a',
    bridge: '#e0d8c6',
    bridgeLine: '#b1a68f',
    trench: '#dcdccf',
    post: '#575049',
  },
  desert: {
    ground: '#ceac72',
    grid: 'rgb(110 75 30 / 28%)',
    wall: ['#ead09a', '#b08a55', '#80603a'],
    rock: ['#f3e4bd', '#cfae78', '#8f6f42'],
    rim: '#e0d3b8',
    rimDark: '#93815f',
    bridge: '#e8dfca',
    bridgeLine: '#b9ab8c',
    trench: '#dcdccf',
    post: '#575049',
  },
  stone: {
    ground: '#36544e',
    grid: 'rgb(10 25 22 / 40%)',
    wall: ['#8b9f9a', '#56696a', '#33413f'],
    rock: ['#b9c2bf', '#7d8a87', '#46524f'],
    rim: '#6f827d',
    rimDark: '#1c2b2a',
    bridge: '#b4bab1',
    bridgeLine: '#868f88',
    trench: '#a3aeab',
    post: '#b9c4c1',
  },
};

/** Número "al azar" entre 0 y 1, siempre el mismo para la misma casilla. */
function noise(column: number, line: number, k: number): number {
  const v = Math.sin(column * 127.1 + line * 311.7 + k * 74.7) * 43758.5;
  return v - Math.floor(v);
}

function mix(from: string, to: string, t: number): string {
  const channel = (i: number) => Math.round(parseInt(from.slice(i, i + 2), 16) * (1 - t) + parseInt(to.slice(i, i + 2), 16) * t);
  return `#${[1, 3, 5].map((i) => channel(i).toString(16).padStart(2, '0')).join('')}`;
}

/** El agua se oscurece hacia abajo. */
const waterColor = (line: number) => (line < 4 ? mix('#7fbde0', '#2f7fc6', line / 4) : mix('#2f7fc6', '#26278a', (line - 4) / 5));

interface Neighborhood {
  readonly up: boolean;
  readonly right: boolean;
  readonly down: boolean;
  readonly left: boolean;
}

interface ShapeProps {
  readonly p: Palette;
  readonly column: number;
  readonly line: number;
}

const repeat = (n: number, draw: (i: number) => JSX.Element) => Array.from({ length: n }, (_, i) => draw(i));

// ── Suelo ────────────────────────────────────────────────────────────────

function Ground({ theme, column, line }: { readonly theme: MapTheme; readonly column: number; readonly line: number }) {
  const n = (k: number) => noise(column, line, k);
  if (theme === 'stone') {
    // Losas en rombo.
    return (
      <g stroke="#2a423d" stroke-width="0.8" opacity="0.85">
        {repeat(4, (i) => (
          <path
            d={`M${(i % 2) * 30 + 15} ${Math.floor(i / 2) * 30}l15 15l-15 15l-15 -15z`}
            fill={n(i) > 0.72 ? '#446861' : n(i) < 0.2 ? '#2c4641' : '#38574f'}
          />
        ))}
      </g>
    );
  }
  if (theme === 'grass') {
    return (
      <>
        {n(1) > 0.62 && <ellipse cx={20 + n(2) * 20} cy={20 + n(3) * 20} rx={16 + n(4) * 14} ry={9 + n(5) * 7} fill="#b9a262" opacity="0.38" />}
        <g stroke="#4d7a37" stroke-width="1.3" opacity="0.6">
          {repeat(5, (i) => (
            <path d={`M${6 + n(i + 6) * 48} ${8 + n(i + 12) * 46}l-2 -5m2 5l2 -5`} fill="none" />
          ))}
        </g>
      </>
    );
  }
  if (n(1) <= 0.4) return <ellipse cx="30" cy="30" rx="20" ry="12" fill="#b5935c" opacity="0.25" />;
  // Ondas de arena.
  return (
    <g fill="none" stroke="#e4c98f" stroke-width="3" opacity="0.55">
      {repeat(4, (i) => (
        <path d={`M2 ${10 + i * 14 + n(2) * 5}q15 -7 28 0t28 -1`} />
      ))}
    </g>
  );
}

// ── Agua y puentes ───────────────────────────────────────────────────────

function Water({ p, column, line, theme, near, shore }: ShapeProps & { readonly theme: MapTheme; readonly near: Neighborhood; readonly shore: boolean }) {
  const n = (k: number) => noise(column, line, k);
  const stones = (horizontal: boolean, at: number) =>
    repeat(5, (i) => {
      const u = 6 + i * 12;
      return horizontal ? <ellipse cx={u} cy={at} rx="7.5" ry={4.6 + n(i) * 1.6} /> : <ellipse cx={at} cy={u} rx={4.4 + n(i + 5) * 1.4} ry="7.5" />;
    });
  return (
    <>
      <rect width={TILE} height={TILE} fill={waterColor(line)} />
      <g stroke="#fff" stroke-width="1.6" fill="none" opacity="0.28">
        {repeat(3, (i) => (
          <path d={`M${8 + n(i) * 30} ${18 + i * 14}q5 -4 10 0`} />
        ))}
      </g>
      {shore && !near.up && <rect width={TILE} height={theme === 'stone' ? 14 : 9} fill={p.rimDark} />}
      {shore &&
        (theme === 'stone' ? (
          <>
            {!near.up && repeat(5, (i) => <rect x={3 + i * 12} y="4" width="7" height="9" rx="3" fill="#0d1717" />)}
            <g fill={p.rim}>
              {!near.up && <rect width={TILE} height="4" />}
              {!near.down && <rect y="56" width={TILE} height="4" />}
              {!near.left && <rect width="4" height={TILE} />}
              {!near.right && <rect x="56" width="4" height={TILE} />}
            </g>
          </>
        ) : (
          <g fill={p.rim} stroke={p.rimDark} stroke-width="1">
            {!near.up && stones(true, 4)}
            {!near.down && stones(true, 57)}
            {!near.left && stones(false, 3)}
            {!near.right && stones(false, 57)}
          </g>
        ))}
    </>
  );
}

function Bridge({ p, vertical }: { readonly p: Palette; readonly vertical: boolean }) {
  const rail = { fill: '#f4efe2', stroke: p.bridgeLine };
  if (vertical) {
    return (
      <>
        <rect x="4" y="-3" width="52" height="66" fill={p.bridge} />
        <g stroke={p.bridgeLine} stroke-width="1" fill="none">
          {repeat(6, (i) => (
            <path d={`M9 ${i * 11}h42M${i % 2 ? 20 : 28} ${i * 11}v11M${i % 2 ? 40 : 46} ${i * 11}v11`} />
          ))}
        </g>
        <rect x="2" y="-3" width="7" height="66" {...rail} />
        <rect x="51" y="-3" width="7" height="66" {...rail} />
      </>
    );
  }
  return (
    <>
      <path d="M-3 8h66v40h-66z" fill={p.bridge} />
      <g stroke={p.bridgeLine} stroke-width="1">
        {repeat(6, (i) => (
          <path d={`M${i * 11} 14v30`} />
        ))}
      </g>
      <rect x="-3" y="4" width="66" height="8" {...rail} />
      <path d="M-3 44h66v14h-8q-25 -12 -50 0h-8z" {...rail} />
    </>
  );
}

// ── Lo que se levanta del suelo ──────────────────────────────────────────

/** Trinchera: escalones con postes; dos seguidas se unen. */
function Trench({ p, near }: { readonly p: Palette; readonly near: Neighborhood }) {
  const left = near.left ? 0 : 6;
  const width = (near.right ? 60 : 54) - left;
  const post = (x: number, y: number) => (
    <>
      <rect x={x - 4} y={y - 6} width="8" height="14" rx="2" fill={p.post} stroke="#2b2824" stroke-width="1" />
      <rect x={x - 3} y={y - 6} width="6" height="3" rx="1" fill="#e6e2d8" />
    </>
  );
  return (
    <>
      <rect x={left} y="5" width={width} height="50" fill="#000" opacity="0.22" />
      {repeat(4, (i) => (
        <>
          <rect x={left} y={7 + i * 13} width={width} height="7" fill={p.trench} stroke="#6d6c62" stroke-width="0.8" />
          <rect x={left} y={14 + i * 13} width={width} height="3" fill="#000" opacity="0.25" />
        </>
      ))}
      {!near.left && post(5, 9)}
      {!near.left && post(5, 53)}
      {!near.right && post(55, 9)}
      {!near.right && post(55, 53)}
    </>
  );
}

const PALM_LEAVES = [[-15, 3], [-11, -8], [0, -12], [11, -8], [15, 3], [-7, 8], [8, 8]] as const;
const TREE_CROWNS = [[19, 24, 15], [42, 28, 15], [30, 38, 17]] as const;

function Forest({ theme }: { readonly theme: MapTheme }) {
  if (theme === 'desert') {
    const palm = (x: number, y: number, h: number) => (
      <>
        <path d={`M${x} ${y}q3 -${h / 2} 0 -${h}`} stroke="#7a5a36" stroke-width="5" fill="none" />
        <g fill="#4c7a35" stroke="#2f5524" stroke-width="1">
          {PALM_LEAVES.map(([a, b]) => (
            <path d={`M${x} ${y - h}q${a * 0.7} ${b - 7} ${a} ${b}q${-a * 0.35} ${-b * 0.1} ${-a} ${-b}`} />
          ))}
        </g>
      </>
    );
    return (
      <>
        <ellipse cx="30" cy="54" rx="22" ry="5" fill="#000" opacity="0.2" />
        {palm(20, 54, 24)}
        {palm(39, 55, 37)}
      </>
    );
  }
  return (
    <>
      <ellipse cx="31" cy="51" rx="27" ry="7" fill="#1c3a17" opacity="0.35" />
      {TREE_CROWNS.map(([x, y, r]) => (
        <>
          <ellipse cx={x} cy={y + 3} rx={r} ry={r * 0.9} fill="#24552a" />
          <ellipse cx={x} cy={y} rx={r} ry={r * 0.88} fill="#357a37" />
          <ellipse cx={x - 4} cy={y - 4} rx={r * 0.6} ry={r * 0.5} fill="#5da84c" />
          <ellipse cx={x - 6} cy={y - 7} rx={r * 0.28} ry={r * 0.22} fill="#8bcb68" />
        </>
      ))}
    </>
  );
}

/** Centro, base, alto y medio ancho de cada pico. */
const PEAKS = [[36, 56, 50, 19], [17, 57, 34, 15], [48, 58, 24, 11]] as const;

function Mountain({ p }: { readonly p: Palette }) {
  const [light, base, dark] = p.rock;
  return (
    <>
      <ellipse cx="31" cy="54" rx="28" ry="6" fill="#000" opacity="0.25" />
      {PEAKS.map(([x, y, h, m]) => (
        <>
          <path d={`M${x - m} ${y}L${x} ${y - h}L${x + m} ${y}z`} fill={base} stroke={dark} stroke-width="1.2" stroke-linejoin="round" />
          <path d={`M${x - m} ${y}L${x} ${y - h}L${x - 2} ${y - h * 0.45}L${x - m * 0.45} ${y - h * 0.2}z`} fill={light} />
          <path d={`M${x} ${y - h}L${x + m} ${y}L${x + m * 0.3} ${y}z`} fill={dark} opacity="0.45" />
        </>
      ))}
    </>
  );
}

/**
 * Muro: los vecinos se unen. Entero, no se puede romper; con 2 golpes está agrietado, y con
 * 1, medio derruido. Los que se rompen llevan además su número.
 */
function Wall({ p, near, hits }: { readonly p: Palette; readonly near: Neighborhood; readonly hits: Tile['hits'] }) {
  const [top, front, lineColor] = p.wall;
  const left = near.left ? 0 : 3;
  const right = near.right ? 60 : 57;
  const y = near.up ? 0 : 3;
  const topEnd = near.down ? 60 : 40;
  const bottom = near.down ? 60 : 58;
  const outline = [
    near.up ? '' : `M${left} ${y}H${right}`,
    near.left ? '' : `M3 ${y}V${bottom}`,
    near.right ? '' : `M57 ${y}V${bottom}`,
    near.down ? '' : `M${left} 58H${right}`,
  ].join('');
  return (
    <>
      <rect x={left} y={y} width={right - left} height={topEnd - y} fill={top} />
      <g stroke={lineColor} stroke-width="1" opacity="0.45">
        {repeat(near.down ? 4 : 3, (i) => (
          <path d={`M${left} ${y + 13 + i * 13}H${right}M${i % 2 ? 18 : 32} ${y + i * 13}v13M${i % 2 ? 44 : 52} ${y + i * 13}v13`} />
        ))}
      </g>
      {!near.down && (
        <>
          <rect x={left} y="40" width={right - left} height="18" fill={front} />
          <path d={`M${left} 49H${right}M16 40v9M42 40v9M30 49v9`} stroke={lineColor} stroke-width="1.2" opacity="0.7" />
        </>
      )}
      {outline && <path d={outline} stroke={lineColor} stroke-width="2" fill="none" />}
      {hits === 2 && <path d="M22 4l6 13l-8 10l9 12l-4 17M28 17l12 5" fill="none" stroke="#2a2420" stroke-width="2.4" />}
      {hits === 1 && (
        <>
          <path d="M0 0H31L27 9L18 11L15 21L6 23L0 31zM60 9L50 12L47 22L39 26L43 33L52 34L60 38zM17 60L20 50L28 46L33 53L32 60z" fill={p.ground} />
          <g fill="none" stroke="#2a2420" stroke-linejoin="round">
            <path d="M30 3L27 9L18 11L15 21L6 23L3 27M57 10L50 12L47 22L39 26L43 33L52 34L57 36M18 57L20 50L28 46L33 53L32 58" stroke-width="1.6" />
            <path d="M18 11l9 11l-5 10l6 14M27 22l12 4M22 32l-13 6" stroke-width="2.4" />
          </g>
          <g fill={top} stroke={lineColor} stroke-width="1.2" stroke-linejoin="round">
            <path d="M4 8l7-3l3 6l-7 4z" />
            <path d="M52 20l6-2l2 6l-6 3z" />
            <path d="M22 54l5-2l3 4l-5 3z" />
          </g>
        </>
      )}
      {hits !== undefined && (
        <>
          <circle cx="47" cy="47" r="9" fill="#1e2129" stroke="#fff" stroke-width="1.2" />
          <text x="47" y="51" font-size="12" font-weight="700" text-anchor="middle" fill="#fff">
            {hits}
          </text>
        </>
      )}
    </>
  );
}

// ── Tablero entero ───────────────────────────────────────────────────────

const at = ({ column, line }: { readonly column: number; readonly line: number }) => `translate(${column * TILE} ${line * TILE})`;

/** El terreno de un mapa, sin fichas ni marcas. */
export function TerrainLayer({ board, theme }: { readonly board: Board; readonly theme: MapTheme }) {
  const p = PALETTES[theme];
  const low: JSX.Element[] = [];
  const high: JSX.Element[] = [];
  for (const square of ALL_SQUARES) {
    const position = toGrid(square);
    const { column, line } = position;
    const tile = tileAt(board, square);
    /** Vecinas que cumplen algo; las de fuera del tablero cuentan como `outside`. */
    const near = (test: (t: Tile) => boolean, outside: boolean): Neighborhood => {
      const check = (c: number, l: number) => {
        const s = fromGrid(c, l);
        return s ? test(tileAt(board, s)) : outside;
      };
      return { up: check(column, line - 1), right: check(column + 1, line), down: check(column, line + 1), left: check(column - 1, line) };
    };
    const key = square;
    const water = near((t) => t.terrain === 'water' || t.bridge !== undefined, true);
    // Bajo un puente hay agua si la hay a los lados de por donde se cruza.
    const overWater = tile.bridge === 'vertical' ? water.left || water.right : tile.bridge === 'horizontal' && (water.up || water.down);
    low.push(
      <g key={key} transform={at(position)}>
        {tile.terrain === 'water' || overWater ? (
          <Water p={p} column={column} line={line} theme={theme} near={water} shore={tile.terrain === 'water'} />
        ) : (
          <Ground theme={theme} column={column} line={line} />
        )}
      </g>,
    );
    const shape =
      tile.bridge !== undefined ? (
        <Bridge p={p} vertical={tile.bridge === 'vertical'} />
      ) : tile.terrain === 'trench' ? (
        <Trench p={p} near={near((t) => t.terrain === 'trench', false)} />
      ) : tile.terrain === 'forest' ? (
        <Forest theme={theme} />
      ) : tile.terrain === 'mountain' ? (
        <Mountain p={p} />
      ) : tile.terrain === 'wall' ? (
        <Wall p={p} near={near((t) => t.terrain === 'wall', false)} hits={tile.hits} />
      ) : null;
    if (shape) high.push(<g key={key} transform={at(position)}>{shape}</g>);
  }
  const grid = [
    ...repeatLines(BOARD_COLUMNS.length, (i) => `M${i * TILE} 0V${BOARD_HEIGHT}`),
    ...repeatLines(BOARD_ROW_COUNT, (i) => `M0 ${i * TILE}H${BOARD_WIDTH}`),
  ].join('');
  return (
    <g>
      <rect width={BOARD_WIDTH} height={BOARD_HEIGHT} fill={p.ground} />
      {low}
      <path d={grid} stroke={p.grid} fill="none" />
      {high}
    </g>
  );
}

function repeatLines(count: number, draw: (i: number) => string): string[] {
  return Array.from({ length: count - 1 }, (_, i) => draw(i + 1));
}

/** Lo que enseña la placa del turno durante una partida. */
export interface PlateInfo {
  readonly turn: number;
  /** A quién le toca; null si a nadie. */
  readonly phase: TeamSide | null;
  readonly actionsLeft: Readonly<Record<TeamSide, number>>;
}

const PLATE_COLOR: Readonly<Record<TeamSide, string>> = { blue: '#2fb7cf', red: '#e8475a' };

/** Un rombo por acción: los rojos arriba y los azules abajo; oscuros, los gastados. */
function ActionDiamonds({ side, left }: { readonly side: TeamSide; readonly left: number }) {
  return (
    <g stroke="#1b1815" stroke-width="1.5">
      {Array.from({ length: ACTIONS_PER_TURN }, (_, i) => {
        const x = 24 + i * 14.4;
        const inner = i % 2 === 0;
        const y = side === 'red' ? (inner ? 23 : 14) : inner ? 97 : 106;
        // Los rojos se gastan de izquierda a derecha y los azules al revés.
        const spent = side === 'red' ? i < ACTIONS_PER_TURN - left : i >= left;
        return <path key={i} d={`M${x} ${y - 8}l8 8l-8 8l-8 -8z`} fill={spent ? '#2a2622' : PLATE_COLOR[side]} />;
      })}
    </g>
  );
}

/** Las dos esquinas que en el juego ocupan el marcador y el tiempo. */
export function CornerPlates({ info }: { readonly info?: PlateInfo | undefined }) {
  const plate = (x: number, y: number) => (
    <>
      <rect x={x} y={y} width="120" height="120" fill="#1b1815" />
      <rect x={x + 4} y={y + 4} width="112" height="112" fill="#5d564a" stroke="#a08c55" stroke-width="3" />
    </>
  );
  return (
    <g>
      {plate(0, 0)}
      {plate(BOARD_WIDTH - 120, BOARD_HEIGHT - 120)}
      {info && (
        <>
          <path d="M60 27L93 60L60 93L27 60z" fill="#efe8d8" stroke="#2a2622" stroke-width="4" />
          <g text-anchor="middle" fill="#2a2622">
            <text x="60" y="65" font-size="27" font-weight="800">
              {info.turn}
            </text>
            <text x="60" y="79" font-size="11">
              {t(`of ${MATCH_TURNS}`, `de ${MATCH_TURNS}`)}
            </text>
          </g>
          <ActionDiamonds side="red" left={info.actionsLeft.red} />
          <ActionDiamonds side="blue" left={info.actionsLeft.blue} />
          {info.phase && <path d={info.phase === 'blue' ? 'M22 50l-10 10l10 10z' : 'M98 50l10 10l-10 10z'} fill={PLATE_COLOR[info.phase]} stroke="#1b1815" stroke-width="1.5" />}
          <g text-anchor="middle" fill="#efe8d8">
            <text x="420" y="536" font-size="13">
              {t('Time', 'Tiempo')}
            </text>
            <text x="420" y="565" font-size="28">
              ∞
            </text>
          </g>
        </>
      )}
    </g>
  );
}

const TERRAIN_NAMES = table<Tile['terrain']>({
  plain: 'plain',
  forest: 'forest',
  mountain: 'mountain',
  water: 'water',
  trench: 'trench',
  wall: 'wall',
  outside: 'off the board',
}, {
  plain: 'llano',
  forest: 'bosque',
  mountain: 'montaña',
  water: 'agua',
  trench: 'trinchera',
  wall: 'muro',
  outside: 'fuera del tablero',
});

/** "bosque", "puente", "muro que se rompe con 2 golpes"… */
export function tileName(tile: Tile): string {
  if (tile.bridge) return t('bridge', 'puente');
  if (tile.hits) return t(`wall that breaks in ${tile.hits} ${tile.hits === 1 ? 'hit' : 'hits'}`, `muro que se rompe con ${tile.hits} ${tile.hits === 1 ? 'golpe' : 'golpes'}`);
  return TERRAIN_NAMES[tile.terrain];
}
