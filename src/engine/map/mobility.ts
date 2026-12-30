/**
 * Hasta dónde llega de verdad cada unidad en la partida: junta su movimiento
 * normal con lo que cambian las skills, los estados, las Divine Veins y los
 * rivales (frenar, teletransportarse, Canto) y dice qué Style puede usar.
 * Reglas y fuentes en docs/mecanicas/mapa.md §9 y §10.
 */
import type { MapProperty, WarpSpot } from './format';
import { ALL_SQUARES, distance, tileAt, toGrid, fromGrid, type Square } from './board';
import { activeProperties, groupMembers, propertiesOf, refusesStatus } from './effects';
import { BASE_MOVEMENT, canStandOn, entryCost, moveSquares, movementOf, movementRange, type BoardUnit, type MovementEffects } from './movement';
import { boardUnits, livingHeroes, matchBoard, matchHero, matchUnit, otherSide, squareOf, type Match, type MatchState } from './state';

type Properties = ReturnType<typeof activeProperties>;

/** Las propiedades de cada unidad se calculan una vez por estado de la partida. */
const known = new WeakMap<MatchState, Map<string, Properties>>();

export function propertiesAt(match: Match, state: MatchState, id: string): Properties {
  let units = known.get(state);
  if (!units) known.set(state, (units = new Map()));
  let list = units.get(id);
  if (!list) units.set(id, (list = activeProperties(match, state, id)));
  return list;
}

const has = (match: Match, state: MatchState, id: string, type: MapProperty['type']) => propertiesOf(propertiesAt(match, state, id), type).length > 0;

// ── Divine Veins ─────────────────────────────────────────────────────────

/** Coste de más para los rivales de quien la puso: 'range-2' = solo a los de alcance 2. */
const SLOW_VEINS: Readonly<Record<string, 'all' | 'range-2'>> = {
  'divine-vein-flame': 'range-2',
  'divine-vein-water': 'range-2',
  'divine-vein-hell': 'all',
};
/** Los rivales no pueden teletransportarse desde ellas ni hacia ellas. */
const NO_WARP_VEINS: ReadonlySet<string> = new Set(['divine-vein-green', 'divine-vein-vert']);
/** Quien activa Canto en una del rival recibe Canto Control. */
const CANTO_CONTROL_VEINS: ReadonlySet<string> = new Set(['divine-vein-vert']);

// ── Movimiento ───────────────────────────────────────────────────────────

/**
 * Casillas en línea recta, hasta donde deje el tablero (Charge). Con Leap pasa por encima de una casilla que
 * solo pisan los voladores, si no van dos seguidas (wiki, notas de Charge y de True Charge).
 */
function chargeSquares(match: Match, state: MatchState, unit: BoardUnit, spaces: number, stops: ReadonlySet<Square>, pass: boolean, leap: boolean): Square[] {
  const board = matchBoard(match, state, unit.side);
  const occupied = new Map(boardUnits(match, state).map((u) => [u.square, u.side]));
  const from = toGrid(unit.square);
  const found: Square[] = [];
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    let leapt = false;
    for (let i = 1; i <= spaces; i++) {
      const square = fromGrid(from.column + dx * i, from.line + dy * i);
      if (square === undefined) break;
      const stands = entryCost(tileAt(board, square), unit.moveType) !== null;
      if (!stands && (!leap || leapt || entryCost(tileAt(board, square), 'flying') === null)) break;
      leapt = !stands;
      const side = occupied.get(square);
      // "No puede pasar a través de rivales", salvo con Pass (wiki, nota de Charge).
      if (side !== undefined && side !== unit.side && !pass) break;
      if (stands) found.push(square);
      if (stops.has(square)) break;
    }
  }
  return found;
}

/**
 * Si ese rival está a `within` casillas o menos, la casilla (o casillas) más cercana a la unidad desde la que lo
 * alcanza. Si la más cercana está ocupada no se busca otra más lejos: visto en el juego con Inevitable Death.
 */
function closestInReach(match: Match, state: MatchState, unit: BoardUnit, foe: string, within: number): Square[] {
  const at = squareOf(match, state, foe);
  if (distance(unit.square, at) > within) return [];
  const board = matchBoard(match, state, unit.side);
  const near = ALL_SQUARES.filter((s) => s !== at && distance(s, at) <= unit.range && entryCost(tileAt(board, s), unit.moveType) !== null);
  const closest = Math.min(...near.map((s) => distance(unit.square, s)));
  return near.filter((s) => distance(unit.square, s) === closest);
}

/** Las casillas más cercanas desde las que alcanza a cada rival cercano (Emblem Celica). */
const approachSquares = (match: Match, state: MatchState, unit: BoardUnit, { foesWithin, fought }: Extract<MapProperty, { type: 'approach' }>): Square[] =>
  livingHeroes(match, state, otherSide(unit.side)).flatMap(({ id }) =>
    fought && matchUnit(state, id).attacks + matchUnit(state, id).defenses === 0 ? [] : closestInReach(match, state, unit, id, foesWithin),
  );

/** Lo que pide 'warp-terrain' de una casilla. TODO(verificar): que "frena" sea bosque y trinchera, también para quien vuela. */
function isSpot(match: Match, state: MatchState, id: string, square: Square, spot: WarpSpot): boolean {
  const { side } = matchHero(match, id);
  const { terrain } = tileAt(match.board, square);
  switch (spot) {
    case 'ally':
      return livingHeroes(match, state, side).some((h) => h.id !== id && squareOf(match, state, h.id) === square);
    case 'divine-vein':
      return state.veins[square] !== undefined;
    case 'difficult':
      return terrain === 'forest' || terrain === 'trench';
  }
}

export interface MobilityOptions {
  /** Movimiento de Canto: estas casillas en lugar de su movimiento. */
  readonly canto?: number;
  /** La acción que activó Canto: para los que teletransportan. */
  readonly action?: CantoOrigin;
  /** Se mueve para atacar con el Style que puede usar: Bulwark la frena según el alcance de ese Style. */
  readonly style?: boolean;
}

/** Lo que frena a 2 casillas a los de alcance 2 es Bulwark, propio o del estado; Obstruct solo frena al lado. */
const BULWARK_REACH = 2;

/** Todo lo que cambia el movimiento de una unidad en este momento. */
export function mobilityOf(match: Match, state: MatchState, id: string, options: MobilityOptions = {}): MovementEffects {
  const hero = matchHero(match, id);
  const { movement: hand, square } = matchUnit(state, id);
  if (square === null) return hand;
  const own = propertiesAt(match, state, id);
  const bonuses = [hand.bonus ?? 0, ...propertiesOf(own, 'movement').map((p) => p.bonus)];
  const bonus = Math.max(...bonuses);
  // Stall convierte "1 casilla de más" en "solo 1 casilla"; a Gallop (+2) no le
  // afecta (wiki, "Stall" y "Gallop"; visto en el juego).
  const gravity = (hand.gravity ?? false) || propertiesOf(own, 'gravity').some((p) => p.only !== 'stall' || bonuses.includes(1));
  const pass = (hand.pass ?? false) || has(match, state, id, 'pass');
  const unslowed = (hand.unslowed ?? false) || has(match, state, id, 'unslowed');
  const foes = livingHeroes(match, state, otherSide(hero.side));
  const allies = livingHeroes(match, state, hero.side).filter((h) => h.id !== id);
  const near = (center: Square, within: number) => ALL_SQUARES.filter((s) => distance(center, s) <= within);
  const style = options.style ? styleOf(match, state, id)?.style : undefined;
  const styleReach = style?.from !== undefined && style.from === style.to && !style.ownPath ? style.from : undefined;

  const stops = new Set<Square>();
  const slow = new Set<Square>();
  const warpBlocked = new Set<Square>();
  for (const foe of foes) {
    const at = squareOf(match, state, foe.id);
    const theirs = propertiesAt(match, state, foe.id);
    for (const p of propertiesOf(theirs, 'obstruct')) {
      const within = p.range2 === BULWARK_REACH && styleReach !== undefined ? styleReach : hero.range === 1 ? p.range1 : p.range2;
      if (within !== undefined) for (const s of near(at, within)) stops.add(s);
    }
    if (propertiesOf(theirs, 'slow-diagonals').length > 0) {
      const g = toGrid(at);
      for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
        const s = fromGrid(g.column + dx, g.line + dy);
        if (s !== undefined) slow.add(s);
      }
    }
    for (const p of propertiesOf(theirs, 'block-warps')) {
      if (p.range === undefined || p.range === hero.range) for (const s of near(at, p.within)) warpBlocked.add(s);
    }
  }
  let warpsFrom = true;
  for (const [s, vein] of Object.entries(state.veins) as [Square, NonNullable<MatchState['veins'][Square]>][]) {
    if (vein.side === hero.side) continue;
    const slows = SLOW_VEINS[vein.status];
    if (slows === 'all' || (slows === 'range-2' && hero.range === 2)) slow.add(s);
    if (!NO_WARP_VEINS.has(vein.status)) continue;
    warpBlocked.add(s);
    if (s === square) warpsFrom = false;
  }

  const unit: BoardUnit = { id, side: hero.side, square, moveType: hero.unit.moveType, range: hero.range };
  const warps = new Set<Square>();
  /** `free`: no la frena nada de los rivales. */
  const add = (squares: readonly Square[], free = false) => {
    for (const s of squares) {
      if (options.canto !== undefined && distance(square, s) > options.canto) continue;
      if (free || pass || (warpsFrom && !warpBlocked.has(s))) warps.add(s);
    }
  };
  const actor = { unit: id };
  for (const p of propertiesOf(own, 'warp')) {
    for (const other of groupMembers(match, state, actor, p.near)) add(near(squareOf(match, state, other), p.within));
  }
  for (const p of propertiesOf(own, 'warp-terrain')) {
    const spots = near(square, p.reach).filter((s) => p.has.some((spot) => isSpot(match, state, id, s, spot)));
    add(ALL_SQUARES.filter((s) => spots.some((spot) => distance(spot, s) <= p.within)));
  }
  for (const p of propertiesOf(own, 'approach')) add(approachSquares(match, state, unit, p));
  for (const foe of foes) for (const p of propertiesOf(propertiesAt(match, state, foe.id), 'lure')) add(closestInReach(match, state, unit, foe.id, p.within), true);
  const leap = has(match, state, id, 'leap');
  for (const p of propertiesOf(own, 'charge')) add(chargeSquares(match, state, unit, p.spaces, p.free || pass ? new Set() : stops, pass, leap), p.free);
  for (const ally of allies) {
    for (const p of propertiesOf(propertiesAt(match, state, ally.id), 'guide')) {
      if (p.canto && options.canto === undefined) continue;
      if (!groupMembers(match, state, { unit: ally.id }, p.who).includes(id)) continue;
      const squares = near(squareOf(match, state, ally.id), p.within);
      if (p.free) add(squares, true);
      else if (p.canto) for (const s of squares) (warpsFrom && !warpBlocked.has(s)) || pass ? warps.add(s) : undefined;
      else add(squares);
    }
  }
  if (options.action && !cantoControlled(match, state, id, options.action)) {
    const { from } = options.action;
    const g = toGrid(square);
    for (const p of propertiesOf(own, 'canto')) {
      if (!('to' in p)) continue;
      const { to } = p;
      const squares =
        to === 'origin'
          ? [from]
          : 'square' in to
            ? ALL_SQUARES.filter((s) => Math.max(Math.abs(toGrid(s).column - g.column), Math.abs(toGrid(s).line - g.line)) <= (to.square - 1) / 2)
            : allies.map((a) => squareOf(match, state, a.id)).flatMap((at) => (distance(square, at) <= to.ally ? near(at, to.within ?? 1) : []));
      for (const s of squares) if (pass || (warpsFrom && !warpBlocked.has(s))) warps.add(s);
    }
  }
  const bypass = new Set(allies.filter((a) => has(match, state, a.id, 'pathfinder')).map((a) => squareOf(match, state, a.id)));
  return {
    bonus,
    gravity,
    pass,
    unslowed,
    ...(leap ? { leap: true } : {}),
    ...(pass || stops.size === 0 ? {} : { stops }),
    ...(slow.size > 0 ? { slow } : {}),
    ...(bypass.size > 0 ? { bypass } : {}),
    ...(warps.size > 0 ? { warps } : {}),
    ...(options.canto === undefined ? {} : { limit: options.canto }),
  };
}

/** Las unidades del tablero con su movimiento de verdad (se calcula solo si se mira). */
export function matchUnits(match: Match, state: MatchState): BoardUnit[] {
  return boardUnits(match, state).map((u) => {
    let movement: MovementEffects | undefined;
    return {
      ...u,
      get movement() {
        return (movement ??= mobilityOf(match, state, u.id));
      },
    };
  });
}

/** Casillas donde puede acabar esa unidad su movimiento normal, o el de Canto. */
export function matchMoves(match: Match, state: MatchState, id: string, options: MobilityOptions = {}): ReadonlySet<Square> {
  const units = boardUnits(match, state);
  const unit = units.find((u) => u.id === id);
  return unit ? moveSquares(matchBoard(match, state, unit.side), { ...unit, movement: mobilityOf(match, state, id, options) }, units) : new Set();
}

/** Casillas de movimiento que tiene la unidad y las que gasta para ir a `to`. */
export function movementSpent(match: Match, state: MatchState, id: string, to: Square, options: MobilityOptions = {}): { readonly movement: number; readonly spent: number } {
  const units = boardUnits(match, state);
  const unit = units.find((u) => u.id === id)!;
  const effects = mobilityOf(match, state, id, options);
  const movement = movementOf(unit.moveType, effects);
  const cost = movementRange(matchBoard(match, state, unit.side), { ...unit, movement: effects }, units).get(to)?.cost;
  // Al teletransportarse cuentan las casillas de punta a punta (wiki, "Canto").
  return { movement, spent: Math.min(movement, cost ?? distance(unit.square, to)) };
}

// ── Canto ────────────────────────────────────────────────────────────────

/** Lo que hizo la unidad en la acción que activa Canto. */
export interface CantoOrigin {
  /** Traía Canto Control al actuar. */
  readonly controlled: boolean;
  readonly spacesMoved: number;
  readonly movement: number;
  readonly spent: number;
  readonly from: Square;
}

/**
 * Lo que puede hacer con un aliado al activarse Canto, si puede algo. El Sing/Dance de Requiem Prayer
 * pide un Canto de otra parte y cede ante otra skill que haga algo parecido.
 */
export function cantoAssistOf(match: Match, state: MatchState, id: string): Extract<MapProperty, { type: 'canto-assist' }> | null {
  const own = propertiesAt(match, state, id);
  const found = own.flatMap(({ source, property }) =>
    property.type === 'canto-assist' && (!property.otherCanto || own.some((p) => p.property.type === 'canto' && p.source !== source)) ? [property] : [],
  );
  return found.find((p) => !p.otherCanto) ?? found[0] ?? null;
}

/** Con Canto Control, o en una casilla que lo deja, su Canto pasa a ser de 1 casilla (o de ninguna). */
const cantoControlled = (match: Match, state: MatchState, id: string, { controlled }: CantoOrigin): boolean => controlled || inflictsCantoControl(match, state, id);

/**
 * Casillas de Canto que tiene la unidad en su sitio, con la mayor de sus fuentes (0 en los que
 * teletransportan); null si no tiene Canto. TODO(verificar): con un Canto de cada clase, aquí valen los dos.
 */
export function cantoSpaces(match: Match, state: MatchState, id: string, origin: CantoOrigin): number | null {
  const { spacesMoved, movement, spent } = origin;
  const own = propertiesAt(match, state, id);
  const cantos = propertiesOf(own, 'canto');
  const amounts = cantos.map((c) => {
    if ('to' in c) return 0;
    const { spaces, plus = 0, min = 0, max = Infinity } = c;
    const base = spaces === 'remaining' ? movement - spent : spaces === 'distance' ? spacesMoved : spaces;
    return Math.min(max, Math.max(min, base + plus));
  });
  if (amounts.length === 0) return null;
  const spaces = Math.max(...amounts);
  if (!cantoControlled(match, state, id, origin)) return spaces;
  const softened = propertiesOf(own, 'softens-canto-control').length > 0 ? 1 : 0;
  // El texto del estado: el Canto (X) "pasa a ser" Canto (1), también si era de teletransporte.
  return Math.min(cantos.some((c) => 'to' in c) ? Infinity : spaces, (matchHero(match, id).range === 1 ? 1 : 0) + softened);
}

/** Una Vein de su casilla o un rival cercano le deja Canto Control si activa Canto. */
export const inflictsCantoControl = (match: Match, state: MatchState, id: string): boolean => {
  const at = squareOf(match, state, id);
  const { side } = matchHero(match, id);
  if (refusesStatus(match, state, id, 'canto-control')) return false;
  const vein = state.veins[at];
  if (vein !== undefined && vein.side !== side && CANTO_CONTROL_VEINS.has(vein.status)) return true;
  return livingHeroes(match, state, otherSide(side)).some((foe) =>
    propertiesOf(propertiesAt(match, state, foe.id), 'curb-canto').some((p) => distance(at, squareOf(match, state, foe.id)) <= p.within),
  );
};

// ── Styles ───────────────────────────────────────────────────────────────

export interface UsableStyle {
  readonly source: string;
  readonly style: Extract<MapProperty, { type: 'style' }>;
}

/**
 * El Style que puede usar ahora la unidad; con varios a la vez no puede usar ninguno, salvo los que ceden: el
 * de un arma Arcane, ante el de otra de sus skills, y el del estado Range: 2 Style, ante todos (texto oficial).
 */
export function styleOf(match: Match, state: MatchState, id: string): UsableStyle | null {
  const found = propertiesAt(match, state, id).flatMap(({ source, property }) => (property.type === 'style' ? [{ source, style: property }] : []));
  const firm = found.filter((s) => !s.style.yields);
  const arcane = found.filter((s) => s.style.yields === 'skills');
  const chosen = firm.length > 0 ? firm : arcane.length > 0 ? arcane : found;
  if (chosen.length !== 1) return null;
  const [one] = chosen as [UsableStyle];
  if (one.style.alone) {
    const others = livingHeroes(match, state, matchHero(match, id).side).filter((h) => h.id !== id);
    if (others.some((h) => propertiesOf(propertiesAt(match, state, h.id), 'style').some((s) => s.name === one.style.name))) return null;
  }
  const u = matchUnit(state, id);
  if (state.turn < Math.max(u.styleFrom, one.style.fromTurn ?? 1)) return null;
  if (one.style.sharesUses !== undefined && (u.used[`${one.source}#again`] ?? 0) >= one.style.sharesUses) return null;
  return one;
}

/** Los dos equipos pueden comparar: movimiento de la ficha, sin nada más. */
export const sheetMovement = (match: Match, id: string): number => BASE_MOVEMENT[matchHero(match, id).unit.moveType];

/** Puede ponerse a esa unidad en esa casilla. */
export const standsOn = (match: Match, state: MatchState, id: string, square: Square): boolean =>
  canStandOn(matchBoard(match, state, matchHero(match, id).side), { id, moveType: matchHero(match, id).unit.moveType }, square, boardUnits(match, state));
