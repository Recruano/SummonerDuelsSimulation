/**
 * La partida de Summoner Duels: turnos, acciones alternas, KO, zona de captura,
 * puntos y final. Reglas y fuentes en docs/mecanicas/summoner-duels.md.
 *
 * Una partida es su preparación (MatchSetup) más una lista de pasos (MatchStep).
 * `applyStep` no cambia el estado que recibe: devuelve otro. Con la misma
 * preparación y los mismos pasos sale siempre la misma partida, así que guardar,
 * deshacer y repetir es guardar, acortar y volver a aplicar esa lista.
 *
 * Lo que hacen las skills en el mapa sale solo (moments.ts); lo que aún no esté
 * escrito se puede poner a mano: ver UnitChange, `free` y `continues`.
 */
import { highestStats, runBattle, type BattleResult } from '../battle';
import type { CombatOutcome } from '../skills/conditions';
import { COMBAT_STAT_KEYS, type AssistKind, type NearbyUnit, type SituationFlag, type SkillCondition } from '../types';
import { assistSquares, cadenzaSquares, combatMapEffects, groupChanges, squaresAfterCombat, type CadenzaReach, type GroupChange } from './aftermath';
import { TEAM_SIDES, distance, tileAt, type Square, type TeamSide } from './board';
import { isRefresher, keptLimits, propertiesOf, received, refusesPenalties, refusesStatus, withUse, type MapActor } from './effects';
import type { MapBlock, MapEffect, MapMoment } from './format';
import { cantoAssistOf, cantoSpaces, inflictsCantoControl, matchMoves, movementSpent, propertiesAt, standsOn, styleOf, type UsableStyle } from './mobility';
import {
  actAgain,
  againKey,
  againLeft,
  againTerms,
  alliesReact,
  canAct,
  duoProblem,
  endActions,
  grantAgain,
  grantOthers,
  offersFor,
  placeVeins,
  clearVein,
  rechargesButton,
  refusesAgain,
  runMoment,
  specialGivingActions,
  setSide,
  setUnit,
  startOfTurn,
  without,
  type Draft,
  type VeinPlaced,
} from './moments';
import type { MovementEffects } from './movement';
import { inReach, type Reach } from './range';
import { prepareBattle, type AreaStrike, type BattleOrder } from './situation';
import {
  ACTIONS_PER_TURN,
  CAPTURE_POINTS,
  KO_CAPTAIN_POINTS,
  ICE_VEINS,
  KO_POINTS,
  MATCH_TURNS,
  MatchError,
  checkSquares,
  fail,
  isAlive,
  livingHeroes,
  matchBoard,
  matchHero,
  matchUnit,
  nameOf,
  otherSide,
  placeTeams,
  sideScore,
  squareOf,
  type AgainOffer,
  type Match,
  type MatchHero,
  type MatchLookup,
  type MatchResult,
  type MatchSetup,
  type MatchState,
  type OpenAction,
  type MatchUnit,
  type StatValues,
  type Vein,
} from './state';
import { alwaysFirst, captureCount, nextFirst } from './team';

export * from './state';
export { alwaysFirst, captureCount, nextFirst, type CaptureCount } from './team';
export { cadenzaSquares } from './aftermath';
export { matchMoves, matchUnits, styleOf } from './mobility';
export { canAct, canUseDuo, duoProblem, startOfTurn } from './moments';

// ── Pasos ────────────────────────────────────────────────────────────────

/** Cambio a mano en una unidad. Cada campo sustituye por completo al que tenía. */
export interface UnitChange {
  readonly unit: string;
  readonly square?: Square;
  /** 0 = derrotada (da puntos). */
  readonly hp?: number;
  /** Con `hp: 0`, quién la derrotó (si es el capitán, un punto más). */
  readonly by?: string;
  readonly specialCount?: number;
  readonly acted?: boolean;
  readonly bonuses?: StatValues;
  readonly penalties?: StatValues;
  readonly statuses?: readonly string[];
  readonly greatTalent?: StatValues;
  readonly flags?: readonly SituationFlag[];
  readonly movement?: MovementEffects;
  readonly duoUsed?: boolean;
}

interface ActionBase {
  readonly unit: string;
  /** Casilla desde la que actúa; puede ser la suya. */
  readonly to: Square;
  /** A mano: no se comprueba que llegue a esa casilla, que tenga ese Style ni a qué distancia ayuda. */
  readonly free?: boolean;
  /** Cambios a mano que forman parte de la acción (la unidad movida por un Swap…). */
  readonly changes?: readonly UnitChange[];
  /**
   * A mano: la acción queda abierta aunque el motor no sepa de ninguna Cadenza ni Canto.
   * Si las hay, se abre sola. Sigue hasta 'cadenza', 'end-cadenza', 'canto' o 'done'.
   */
  readonly continues?: boolean;
}

export type MatchStep =
  /** Mover y terminar, o esperar en su sitio. */
  | (ActionBase & { readonly type: 'move' })
  | (ActionBase & { readonly type: 'attack'; readonly target: string; readonly style?: boolean })
  /** Golpe a un muro con número. */
  | (ActionBase & { readonly type: 'break-wall'; readonly wall: Square })
  /**
   * Asistencia: mueve a los dos y hace lo que diga la skill. Lo que falte por escribir
   * va en `changes`; si estos ponen a alguien en otra casilla, no se mueve a nadie
   * más. `refresh`: a mano, el aliado puede volver a actuar. `style`: con su Style de asistencia.
   */
  | (ActionBase & { readonly type: 'assist'; readonly target?: string; readonly refresh?: boolean; readonly style?: boolean })
  /** Botón Duo o Harmonized: gasta una acción del equipo, no la de la unidad. */
  | { readonly type: 'duo'; readonly unit: string; readonly changes?: readonly UnitChange[] }
  /** Segundo combate de la acción abierta (no gasta otra). */
  | { readonly type: 'cadenza'; readonly target: string; readonly changes?: readonly UnitChange[]; readonly continues?: boolean }
  /** Renuncia a la Cadenza y sigue: otra acción, Canto o, si no hay nada más, fin de la acción. */
  | { readonly type: 'end-cadenza' }
  /** Movimiento de después de actuar; cierra la acción abierta. `assist`: el aliado que mueve al llegar (Canto con Reposition). */
  | { readonly type: 'canto'; readonly to: Square; readonly assist?: string; readonly free?: boolean; readonly changes?: readonly UnitChange[] }
  /** Cierra la acción abierta sin hacer nada más. */
  | { readonly type: 'done' }
  /** El equipo al que le toca no hará nada más en este turno. */
  | { readonly type: 'end-turn' }
  /** Con el turno acabado: cuenta la zona de captura y pasa al siguiente (o termina la partida). */
  | { readonly type: 'next-turn' }
  /** Corrección a mano: no gasta ninguna acción. `veins`: Divine Veins que se ponen o (con null) se quitan. */
  | { readonly type: 'adjust'; readonly changes: readonly UnitChange[]; readonly veins?: Readonly<Partial<Record<Square, Pick<Vein, 'status' | 'side'> | null>>> };

/** Lo que pasó en un paso, para el registro de la partida. */
export type MatchEvent =
  | { readonly type: 'moved'; readonly unit: string; readonly from: Square; readonly to: Square; readonly cause?: 'canto' | 'after-combat' | 'assist' | 'button' }
  | { readonly type: 'waited'; readonly unit: string }
  | {
      readonly type: 'combat';
      readonly attacker: string;
      readonly defender: string;
      /** El rival al que se atacó, si otro lo protegió con Savior. */
      readonly protected: string | null;
      readonly cadenza: boolean;
      readonly area: AreaStrike | null;
      readonly battle: BattleResult;
      /** Los aliados de cada uno, como los vio el combate. */
      readonly situation: Readonly<Record<'attacker' | 'defender', readonly NearbyUnit[]>>;
      /** Cómo quedaron las demás unidades a las que les llegó algo de después del combate. */
      readonly others: readonly GroupChange[];
    }
  | { readonly type: 'defeated'; readonly unit: string; readonly by: string | null; readonly points: number }
  /** Un Foresight Snare canceló el ataque de `unit` a `by`. */
  | { readonly type: 'snared'; readonly unit: string; readonly by: string }
  /** La zona de captura se movió estas líneas (+ = hacia el equipo azul). */
  | { readonly type: 'zone-moved'; readonly lines: number }
  /** `ice`: no era un muro, sino el hielo de una Divine Vein. */
  | { readonly type: 'wall-hit'; readonly unit: string; readonly wall: Square; readonly left: 0 | 1; readonly ice?: true }
  | { readonly type: 'assisted'; readonly unit: string; readonly target: string | null; readonly refresh: boolean }
  | { readonly type: 'duo'; readonly unit: string }
  | { readonly type: 'changed'; readonly change: UnitChange }
  /** Lo que cambiaron las skills y los estados en ese momento. */
  | { readonly type: 'effects'; readonly moment: MapMoment; readonly changes: readonly { readonly unit: string; readonly before: MatchUnit; readonly after: MatchUnit }[] }
  /** Puede volver a actuar, por esa skill o ese estado. */
  | { readonly type: 'again'; readonly unit: string; readonly by: string }
  | { readonly type: 'veins'; readonly unit: string; readonly vein: string; readonly squares: readonly Square[] }
  | { readonly type: 'turn-ended'; readonly side: TeamSide }
  | { readonly type: 'turn-over' }
  | { readonly type: 'captured'; readonly side: TeamSide | null; readonly count: Readonly<Record<TeamSide, number>> }
  | { readonly type: 'turn-started'; readonly turn: number; readonly first: TeamSide }
  | { readonly type: 'finished'; readonly result: MatchResult };

/** Resultado de un ataque sin hacerlo (pronóstico). */
export function forecastAttack(match: Match, state: MatchState, order: BattleOrder): BattleResult {
  const { attacker, defender, rules } = prepareBattle(match, state, order);
  return runBattle(attacker, defender, rules);
}

/** Foresight Snare cancelará ese ataque: es el primero del equipo en este turno y el rival elegido lo tiene. */
export const isSnared = (match: Match, state: MatchState, unit: string, target: string): boolean =>
  state.sides[matchHero(match, unit).side].attacks === 0 &&
  propertiesOf(propertiesAt(match, state, target), 'snare').length > 0 &&
  propertiesOf(propertiesAt(match, state, unit), 'ignores-snare').length === 0;

/** Un ataque recibido desde aquí o más lejos no cuenta para algunos "ya combatió" (flag second-combat). */
const FAR_COMBAT = 4;
/** Alcance máximo de un ataque puesto a mano que no usa el del arma (Cadenza o un Style). */
const LONGEST_REACH = 5;

/** Por qué no puede hacer ese ataque desde esa casilla; null si puede. `free`: con Cadenza o un Style puestos a mano. */
export function attackProblem(match: Match, state: MatchState, order: BattleOrder, free = false): string | null {
  const attacker = matchHero(match, order.unit);
  const target = matchHero(match, order.target);
  if (!attacker.hasWeapon) return `${attacker.unit.name} no tiene arma`;
  if (target.side === attacker.side) return `${target.unit.name} es de su equipo`;
  const gap = distance(order.to, squareOf(match, state, target.id));
  if (order.cadenza) {
    if (free ? gap <= LONGEST_REACH : state.open?.cadenza.includes(target.id)) return null;
    return `La Cadenza de ${attacker.unit.name} no llega a ${target.unit.name}`;
  }
  const style = order.style ? styleOf(match, state, attacker.id) : null;
  if (order.style && !style && !free) return `${attacker.unit.name} no puede usar ahora un Style`;
  if (style?.style.assist) return `El Style de ${attacker.unit.name} es para asistir, no para atacar`;
  if (style?.style.still && (order.spacesMoved ?? 0) > 0) return `Con ese Style ${attacker.unit.name} no puede moverse antes de atacar`;
  const { from = attacker.range, to = attacker.range, rowsColumns = Infinity }: Partial<Reach> = style ? style.style : order.style ? { from: 1, to: LONGEST_REACH } : {};
  if (inReach(order.to, squareOf(match, state, target.id), { from, to, rowsColumns })) return null;
  if (gap >= from && gap <= to) return `${target.unit.name} no está en las ${rowsColumns} filas o columnas centradas en ${attacker.unit.name}`;
  return `${target.unit.name} está a ${gap} casillas de ${order.to}, y el ataque llega a ${from === to ? to : `entre ${from} y ${to}`}`;
}

/** El Style con el que puede asistir ahora, si tiene uno de esos. */
export function assistStyleOf(match: Match, state: MatchState, unit: string): UsableStyle | null {
  const found = styleOf(match, state, unit);
  return found?.style.assist ? found : null;
}

/** Por qué no puede asistir a ese aliado desde esa casilla con la asistencia que lleva (y, con `style`, con su Style); null si puede. */
export function assistProblem(match: Match, state: MatchState, unit: string, to: Square, ally: string, style = false): string | null {
  const hero = matchHero(match, unit);
  if (!hero.skills.some((s) => s.slot === 'assist')) return `${hero.unit.name} no lleva asistencia`;
  for (const id of [unit, ally]) {
    if (propertiesOf(propertiesAt(match, state, id), 'no-assists').length > 0) return `${nameOf(match, id)} tiene Isolation: ni usa ni recibe asistencias`;
  }
  const own = propertiesAt(match, state, unit);
  const used = style ? assistStyleOf(match, state, unit)?.style : undefined;
  if (style && !used) return `${hero.unit.name} no puede usar ahora un Style para asistir`;
  if (used?.still && squareOf(match, state, unit) !== to) return `Con ese Style ${hero.unit.name} no puede moverse antes de asistir`;
  const reach = propertiesOf(own, 'assist-range')[0]?.spaces ?? 1;
  if (used?.from !== undefined && used.to !== undefined) {
    const { from, to: far, rowsColumns } = used;
    if (!inReach(to, squareOf(match, state, ally), { from, to: far, ...(rowsColumns ? { rowsColumns } : {}) })) return `El Style de ${hero.unit.name} no llega a ${nameOf(match, ally)}`;
  } else if (distance(to, squareOf(match, state, ally)) !== reach) return `${nameOf(match, ally)} no está a ${reach === 1 ? '1 casilla' : `${reach} casillas`} de ${to}`;
  const how = propertiesOf(own, 'assist-move')[0]?.move;
  if (how !== undefined && !assistSquares(match, state, how, unit, to, ally)) return `${hero.unit.name} no puede mover así a ${nameOf(match, ally)}`;
  if (convertsOnly(hero) && !hasPenalties(match, state, ally, hero)) return `${nameOf(match, ally)} no tiene ninguna penalización que quitar`;
  if (!assistKinds(hero).includes('refresh')) return null;
  if (!matchUnit(state, ally).acted && !helpsBeforeActing(hero)) return `${nameOf(match, ally)} todavía puede actuar`;
  return isRefresher(match, state, ally) ? `${nameOf(match, ally)} no puede recibir otra acción de una asistencia` : null;
}

/** Su asistencia solo quita penalizaciones (Harsh Command, Harsh Command+): sin ninguna no se puede usar. */
const convertsOnly = (hero: MatchHero): boolean => {
  const effects = hero.skills.filter((s) => s.slot === 'assist').flatMap((s) => s.effects.flatMap((b) => (b.when === 'on-map' ? b.then : [])));
  return effects.length > 0 && effects.every((e) => e.type === 'penalties-to-bonuses' || (e.type === 'neutralize-effects' && e.kind === 'penalty'));
};

/**
 * Tiene penalizaciones de las que esa asistencia quita: de stats, o también estados si los neutraliza. Los bonus
 * que Panic tiene invertidos no cuentan (wiki, "Harsh Command").
 */
function hasPenalties(match: Match, state: MatchState, id: string, helper: MatchHero): boolean {
  const { penalties, statuses } = matchUnit(state, id);
  const cleans = helper.skills.some((s) => s.slot === 'assist' && s.effects.some((b) => b.when === 'on-map' && b.then.some((e) => e.type === 'neutralize-effects')));
  return Object.values(penalties).some((v) => (v ?? 0) > 0) || (cleans && statuses.some((s) => match.status(s)?.kind === 'penalty'));
}

/** Su Sing/Dance dice qué hace con un aliado que aún puede actuar (Yours to Climb, Improviso: Perform). Las demás no sirven con él. */
const helpsBeforeActing = (hero: MatchHero): boolean =>
  hero.skills.some(
    (s) =>
      s.slot === 'assist' &&
      s.effects?.some((b) => b.when === 'on-map' && b.at.includes('assist') && b.then.some((e) => 'target' in e && typeof e.target === 'object' && 'canAct' in e.target && e.target.canAct)),
  );

/** Con Canto puede usar Sing/Dance. */
export const cantoSings = (match: Match, state: MatchState, unit: string): boolean =>
  cantoAssistOf(match, state, unit)?.move === 'sing';

/** Casillas de Canto que puede usar ahora la acción abierta; null si no tiene, si aún puede usar Cadenza (va antes) o si antes recibe otra acción. */
export function cantoLeft(match: Match, state: MatchState): number | null {
  const { open } = state;
  if (!open || open.canto !== null) return open?.canto ?? null;
  if (open.byHand || open.cadenza.length > 0 || matchUnit(state, open.unit).cantoUsed || open.again.some((a) => againLeft(match, state, open.unit, a))) return null;
  return cantoSpaces(match, state, open.unit, open);
}

/** Casillas donde puede acabar su Canto la unidad de la acción abierta. */
export function cantoMoves(match: Match, state: MatchState): ReadonlySet<Square> {
  const canto = cantoLeft(match, state);
  return canto === null ? new Set() : matchMoves(match, state, state.open!.unit, { canto, action: state.open! });
}

// ── Aplicar un paso ──────────────────────────────────────────────────────

export interface StepResult {
  readonly state: MatchState;
  readonly events: readonly MatchEvent[];
}

/** El estado con el que las penalizaciones no se van al actuar (wiki, "Grand Strategy"). */
const KEEPS_PENALTIES = 'grand-strategy';

/**
 * Penalizaciones y estados negativos: se quitan cuando la unidad actúa. Con Grand
 * Strategy siguen, ya gastadas, hasta que se le vaya ese estado (dropSpent).
 */
function clearPenalties(match: Match, d: Draft, id: string): void {
  const { statuses } = matchUnit(d.state, id);
  if (statuses.includes(KEEPS_PENALTIES)) setUnit(d, id, { sinceActing: { penalties: {}, statuses: [] } });
  else setUnit(d, id, { penalties: {}, statuses: without(match, statuses, 'penalty') });
}

/** Sin Grand Strategy ya, se van las penalizaciones que tenía al actuar; las que recibió después siguen. */
function dropSpent(match: Match, d: Draft, id: string): void {
  const { sinceActing, statuses, penalties } = matchUnit(d.state, id);
  if (sinceActing === null || statuses.includes(KEEPS_PENALTIES)) return;
  setUnit(d, id, {
    sinceActing: null,
    penalties: Object.fromEntries(COMBAT_STAT_KEYS.flatMap((k) => {
      const left = Math.min(penalties[k] ?? 0, sinceActing.penalties[k] ?? 0);
      return left > 0 ? [[k, left]] : [];
    })),
    statuses: statuses.filter((s) => match.status(s)?.kind !== 'penalty' || sinceActing.statuses.includes(s)),
  });
}

function defeat(match: Match, d: Draft, id: string, by: string | null): void {
  const hero = matchHero(match, id);
  const scorer = otherSide(hero.side);
  const points =
    KO_POINTS + (hero.isCaptain ? KO_CAPTAIN_POINTS : 0) + (by !== null && matchHero(match, by).isCaptain ? KO_CAPTAIN_POINTS : 0);
  setUnit(d, id, { square: null, hp: 0, bonuses: {}, penalties: {}, statuses: [], sinceActing: null, flags: [] });
  setSide(d, scorer, { ko: d.state.sides[scorer].ko + points });
  setSide(d, hero.side, { lost: d.state.sides[hero.side].lost + 1 });
  d.events.push({ type: 'defeated', unit: id, by, points });
}

function applyChanges(match: Match, d: Draft, changes: readonly UnitChange[] = []): void {
  for (const change of changes) {
    const { unit: id, by, hp, specialCount, ...rest } = change;
    const hero = matchHero(match, id);
    squareOf(match, d.state, id);
    if (hp !== undefined && !(Number.isInteger(hp) && hp >= 0 && hp <= hero.maxHp)) fail(`HP no válidos para ${hero.unit.name}: ${hp}`);
    if (specialCount !== undefined && !(hero.maxSpecialCount !== null && Number.isInteger(specialCount) && specialCount >= 0 && specialCount <= hero.maxSpecialCount)) {
      fail(`Contador de Special no válido para ${hero.unit.name}: ${specialCount}`);
    }
    for (const s of rest.statuses ?? []) if (!match.status(s)) fail(`No existe el estado ${s}`);
    setUnit(d, id, {
      ...rest,
      ...(rest.penalties || rest.statuses ? { sinceActing: null } : {}),
      // Recuperar la acción no borra que ya actuó en este turno.
      ...(rest.acted ? { hasActed: true } : {}),
      ...(hp === undefined ? {} : { hp }),
      ...(specialCount === undefined ? {} : { specialCount }),
    });
    d.events.push({ type: 'changed', change });
    if (hp === 0) defeat(match, d, id, by ?? null);
  }
  // Al final: dos unidades pueden cambiarse el sitio.
  if (changes.length > 0) checkSquares(match, d.state);
}

function applyVeins(match: Match, d: Draft, changes: Readonly<Partial<Record<Square, Pick<Vein, 'status' | 'side'> | null>>> = {}): void {
  const veins: Partial<Record<Square, Vein>> = { ...d.state.veins };
  for (const [square, vein] of Object.entries(changes) as [Square, Pick<Vein, 'status' | 'side'> | null][]) {
    // Una Divine Vein nueva sustituye a la que hubiera.
    if (vein === null) delete veins[square];
    else if (match.status(vein.status)?.kind === 'vein') veins[square] = { until: d.state.turn, ...vein };
    else fail(`${vein.status} no es una Divine Vein`);
  }
  d.state = { ...d.state, veins };
}

const ACTED = { acted: true, hasActed: true } as const;

/** Una acción en marcha: lo que hará falta después (Cadenza, otra acción, Canto). */
type Action = OpenAction & { readonly hero: MatchHero };

/** Comprueba que le toca a esa unidad, la mueve y gasta la acción. */
function startAction(match: Match, d: Draft, step: ActionBase): Action {
  const hero = matchHero(match, step.unit);
  const from = squareOf(match, d.state, hero.id);
  if (d.state.phase !== hero.side) fail(`No le toca al equipo de ${hero.unit.name}`);
  if (matchUnit(d.state, hero.id).acted) fail(`${hero.unit.name} ya actuó en este turno`);
  // Con un Style de más alcance, Bulwark la frena desde más lejos.
  const style = 'style' in step && step.style === true;
  const allowed = step.free ? standsOn(match, d.state, hero.id, step.to) : matchMoves(match, d.state, hero.id, { style }).has(step.to);
  if (!allowed) fail(`${hero.unit.name} no puede llegar de ${from} a ${step.to}`);
  const controlled = propertiesOf(propertiesAt(match, d.state, hero.id), 'canto-control').length > 0;
  const { movement, spent } = movementSpent(match, d.state, hero.id, step.to, { style });
  spendAction(d, hero.side);
  if (step.to !== from) {
    setUnit(d, hero.id, { square: step.to });
    d.events.push({ type: 'moved', unit: hero.id, from, to: step.to });
  }
  return { hero, unit: hero.id, spacesMoved: distance(from, step.to), movement, spent, controlled, from, fought: false, style: false, cadenza: [], cadenzaSquares: [], canto: null, again: [], byHand: false };
}

function spendAction(d: Draft, side: TeamSide): void {
  setSide(d, side, { actionsLeft: d.state.sides[side].actionsLeft - 1 });
}

/** Lo que un combate deja pendiente para quien lo inició. */
interface Fought {
  readonly again: readonly AgainOffer[];
  readonly cadenza: readonly CadenzaReach[];
  /** Casilla del objetivo antes de los movimientos de después del combate. */
  readonly target: Square;
}

/** El combate y todo lo que deja en el mapa. */
function fight(match: Match, d: Draft, order: BattleOrder, free = false): Fought {
  const problem = attackProblem(match, d.state, order, free);
  if (problem !== null) fail(problem);
  const before = d.state;
  const attackerId = order.unit;
  const prepared = prepareBattle(match, d.state, order);
  const { defenderId, area } = prepared;
  const battle = runBattle(prepared.attacker, prepared.defender, prepared.rules);

  // El Special de área daña a los demás rivales de la zona, sin derrotarlos.
  for (const hit of area?.hits ?? []) setUnit(d, hit.unit, { areaHit: true, ...(hit.unit === defenderId ? {} : { hp: hit.hp }) });
  const others = groupChanges(match, d.state, prepared, battle);
  const ids = { attacker: attackerId, defender: defenderId };
  // Con Cadenza no hay movimientos después del combate, ni con un Style que cambia el alcance; los demás Styles no lo
  // dicen en su texto (Truth Seeker, Isaach's Brand, Masterful Aura…).
  const used = order.style ? styleOf(match, before, attackerId) : null;
  const still = order.cadenza || (order.style && (!used || used.style.from !== undefined));
  const moved = still ? {} : squaresAfterCombat(match, d.state, prepared, ids, battle);
  d.events.push({
    type: 'combat',
    attacker: attackerId,
    defender: defenderId,
    protected: prepared.protectedId,
    cadenza: order.cadenza ?? false,
    area,
    battle,
    situation: { attacker: prepared.attacker.situation?.allies ?? [], defender: prepared.defender.situation?.allies ?? [] },
    others,
  });

  // Quien ataca pierde aquí las penalizaciones que traía: con ellas puestas, los
  // combates de Cadenza no salen como en el juego.
  // TODO(verificar): que las que deja este combate le duren hasta su próxima acción.
  clearPenalties(match, d, attackerId);
  for (const [id, result, { specialTriggered }] of [
    [attackerId, battle.attacker, battle.combat.attacker],
    [defenderId, battle.defender, battle.combat.defender],
  ] as const) {
    const u = matchUnit(d.state, id);
    setUnit(d, id, {
      hp: result.hpFinal,
      // Si puede dar otra acción, su contador espera listo a que la dé (grantAgain).
      specialCount: result.specialAfterCombat && specialGivingActions(match, id) ? 0 : result.specialCountEnd,
      ...(specialTriggered ? { usedSpecial: true } : {}),
      statuses: [...new Set([...u.statuses, ...result.statusesAfterCombat.filter((s) => result.hpFinal === 0 || !refusesStatus(match, before, id, s))])].filter((s) => !result.statusesRemoved.includes(s)),
      bonuses: highestStats(u.bonuses, result.bonusesAfterCombat),
      ...(result.hpFinal > 0 && refusesPenalties(match, before, id)
        ? {}
        : { penalties: highestStats(u.penalties, result.penaltiesAfterCombat), ...received(u, result.penaltiesAfterCombat, result.statusesAfterCombat) }),
    });
    // Los efectos de "una vez por mapa" o "por turno" ya no valen para quien los gastó.
    for (const { who, ownerId, key, team } of result.effectsUsed) {
      const owner = who === 'unit' ? id : ownerId;
      if (owner === undefined) continue;
      if (team && key !== undefined) {
        const { side } = matchHero(match, owner);
        setSide(d, side, { used: withUse(d.state.sides[side].used, key) });
        continue;
      }
      const { flags, used } = matchUnit(d.state, owner);
      setUnit(d, owner, key === undefined ? { flags: [...new Set([...flags, 'map-effect-used' as const])] } : { used: withUse(used, key) });
    }
  }
  for (const { unit, ...change } of others) setUnit(d, unit, change);
  const left = combatMapEffects(match, before, d.state, prepared, ids, battle);
  for (const [id, change] of Object.entries(left.units)) setUnit(d, id, change);
  for (const id of left.renewed) setUnit(d, id, { cantoUsed: false });
  const target = squareOf(match, d.state, defenderId);
  const fallen = [[battle.attacker.hpFinal, attackerId, order.to], [battle.defender.hpFinal, defenderId, target]] as const;
  placeVeins(match, d, [...left.veins, ...fallen.flatMap(([hp, id, square]) => (hp === 0 ? veinsOfFallen(match, d, id, { square, initiated: id === attackerId }) : []))]);
  // Lo que se pone y se quita a la vez, se pone antes (texto de The Human Heart).
  for (const id of left.cleared) clearVein(match, d, id);

  const far = distance(order.to, squareOf(match, d.state, order.target)) >= FAR_COMBAT;
  const { attacks } = matchUnit(d.state, attackerId);
  const { defenses, farDefenses } = matchUnit(d.state, defenderId);
  setUnit(d, attackerId, { attacks: attacks + 1 });
  setUnit(d, defenderId, { defenses: defenses + 1, farDefenses: farDefenses + (far ? 1 : 0) });
  d.state = { ...d.state, combats: d.state.combats + 1 };
  const { side } = matchHero(match, attackerId);
  setSide(d, side, { attacks: d.state.sides[side].attacks + 1 });

  if (battle.attacker.hpFinal === 0) defeat(match, d, attackerId, defenderId);
  if (battle.defender.hpFinal === 0) defeat(match, d, defenderId, attackerId);
  move(match, d, moved, 'after-combat');
  for (const { unit, ...offer } of left.again) if (unit !== attackerId && matchUnit(d.state, unit).acted) grantAgain(match, d, unit, [offer]);
  endActions(match, d, left.ends);
  const { attacker: own, defender: foe } = battle.combat;
  const outcome: CombatOutcome = { unitSpecialTriggered: own.specialTriggered || battle.attacker.specialAfterCombat === true, foeSpecialTriggered: foe.specialTriggered, unitAttacked: false, foeAttacked: false };
  const moment = isAlive(d.state, attackerId) ? runMoment(match, d, [{ unit: attackerId, outcome, hitMany: (area?.hits.length ?? 0) > 1, style: order.style ?? false, accepts: acceptsAgain(match, d.state, attackerId) }], ['after-combat']) : null;
  placeVeins(match, d, moment?.veins ?? []);
  if (moment) grantOthers(match, d, moment, [attackerId]);
  // TODO(verificar): que lo de "después del combate de un aliado" también valga con Cadenza.
  const reaction = alliesReact(match, d, attackerId, 'ally-combat', before);
  alliesReact(match, d, defenderId, 'ally-combat', before, (b) => b.defends === true);
  const fromAllies = reaction ? offersFor(reaction, attackerId, 'ally-combat').filter((o) => !refusesAgain(match, d.state, attackerId, o.source)) : [];
  const again = [...left.again.filter((a) => a.unit === attackerId), ...(moment ? offersFor(moment, attackerId, 'after-combat') : []), ...fromAllies];
  // Después de un combate de Cadenza solo la vuelve a activar la que lo dice, y si no fue contra alguien más lejos.
  const gap = distance(order.to, squareOf(match, before, order.target));
  const cadenza = order.cadenza ? left.cadenza.filter((c) => 'again' in c && c.again && gap <= c.within) : left.cadenza;
  return { again, cadenza, target };
}

/** Es otra acción para la propia unidad. */
const givesItself = (e: MapEffect): e is Extract<MapEffect, { type: 'another-action' }> => e.type === 'another-action' && e.target === 'unit';

/** "Si actuó sin combatir": Lone Wolf y las que son como ella, que van antes que Canto (su texto). */
const withoutFighting = (cond: SkillCondition | undefined): boolean =>
  cond?.type === 'not' ? cond.condition.type === 'flag' && cond.condition.flag === 'just-fought' : cond?.type === 'all' && cond.of.some(withoutFighting);

/** Pide haber usado una asistencia en el turno (Dragon's Twirl, Blue Lion Reign). */
const asksAssist = (cond: SkillCondition | undefined): boolean =>
  cond?.type === 'flag' ? cond.flag === 'used-assist' : cond?.type === 'all' && cond.of.some(asksAssist);

/**
 * Los bloques que no le dan otra acción o que aún se la pueden dar: les quedan usos y Emblem Edelgard no los
 * anula (a los de haber asistido, nunca: wiki, plantilla "Galeforce notes").
 */
const acceptsAgain = (match: Match, state: MatchState, id: string) => (block: MapBlock, source: string): boolean =>
  block.then.every((e) => !givesItself(e) || (againLeft(match, state, id, { source, ...againTerms(e) }) && (asksAssist(block.if) || !refusesAgain(match, state, id, source))));

/** Foresight Snare: cancela el ataque, termina la acción y se gasta en todo el equipo atacado (wiki). */
function springSnare(match: Match, d: Draft, unit: string, target: string): void {
  const { side } = matchHero(match, target);
  for (const h of livingHeroes(match, d.state, side)) {
    setUnit(d, h.id, { statuses: matchUnit(d.state, h.id).statuses.filter((s) => s !== 'foresight-snare') });
  }
  // TODO(verificar): que la unidad pierda las penalizaciones que traía, como al acabar cualquier acción.
  clearPenalties(match, d, unit);
  const left = ['isolation', 'counterattacks-disrupted'].filter((s) => !refusesStatus(match, d.state, unit, s));
  const u = matchUnit(d.state, unit);
  setUnit(d, unit, { ...ACTED, statuses: [...new Set([...u.statuses, ...left])], ...received(u, {}, left) });
  d.events.push({ type: 'snared', unit, by: target });
}

/** Pone a varias unidades en otra casilla a la vez. */
function move(match: Match, d: Draft, to: Readonly<Partial<Record<string, Square>>>, cause: 'after-combat' | 'assist'): void {
  const moves = Object.entries(to).map(([unit, square]) => ({ unit, from: squareOf(match, d.state, unit), to: square! }));
  for (const m of moves) setUnit(d, m.unit, { square: m.to });
  for (const m of moves) if (m.from !== m.to) d.events.push({ type: 'moved', ...m, cause });
}

/** Las Divine Veins que ponen los aliados de quien cae en ese combate. */
function veinsOfFallen(match: Match, d: Draft, id: string, fell: NonNullable<MapActor['fell']>): readonly VeinPlaced[] {
  const allies = livingHeroes(match, d.state, matchHero(match, id).side).filter((h) => h.id !== id);
  return runMoment(match, d, allies.map((h) => ({ unit: h.id, ally: id, fell })), ['ally-fell']).veins;
}

function finish(d: Draft, result: MatchResult): void {
  d.state = { ...d.state, status: 'finished', phase: null, open: null, result };
  d.events.push({ type: 'finished', result });
}

/** A quién le toca: a `preferred` si puede hacer algo; si no, al otro; si tampoco, el turno acabó. */
function settle(match: Match, d: Draft, preferred: TeamSide): void {
  for (const side of TEAM_SIDES) {
    if (livingHeroes(match, d.state, side).length === 0) return finish(d, { winner: otherSide(side), reason: 'defeat' });
  }
  const phase = [preferred, otherSide(preferred)].find((side) => canAct(match, d.state, side)) ?? null;
  const over = phase === null;
  if (over && d.state.status !== 'turn-over') d.events.push({ type: 'turn-over' });
  d.state = { ...d.state, phase, open: null, status: over ? 'turn-over' : 'playing' };
}

// ── Después de lo principal ──────────────────────────────────────────────
// Orden (wiki, "Galeforce", "Canto" y "Cadenza"): Cadenza → otra acción → si no
// la hubo, Canto → lo de "después de actuar" → otra acción de después de Canto.

const keepOpen = (d: Draft, { hero: _hero, ...open }: Action): void => {
  d.state = { ...d.state, open };
};

/** La unidad sigue en pie y queda algún rival: puede seguir su acción. */
const goesOn = (match: Match, d: Draft, { hero }: Action): boolean =>
  isAlive(d.state, hero.id) && livingHeroes(match, d.state, otherSide(hero.side)).length > 0;

/** Ya combatió en este mapa, o le alcanzó un Special de área en este turno. */
const hasFought = (u: MatchUnit): boolean => u.foughtBefore || u.attacks + u.defenses > 0 || u.areaHit;

/** Con el combate hecho: si se activa Cadenza, la acción queda abierta. */
function afterCombat(match: Match, d: Draft, action: Action, fought: Fought, byHand: boolean): void {
  const next = { ...action, fought: true, again: [...action.again, ...fought.again] };
  const { side } = action.hero;
  const { cadenzas } = d.state.sides[side];
  const reaches = fought.cadenza.filter((c) => cadenzas < (('times' in c && c.times) || 1));
  if (goesOn(match, d, action) && reaches.length > 0) {
    // Sin rivales a su alcance no hay Cadenza: sigue directamente con Canto.
    const squares = cadenzaSquares(match, d.state, action.unit, reaches, fought.target);
    // Las que solo valen contra quien ya combatió (Decisive Strike) dejan fuera a los demás, aunque estén cerca.
    const known = cadenzaSquares(match, d.state, action.unit, reaches.filter((c) => !('foughtOnly' in c && c.foughtOnly)), fought.target);
    const cadenza = livingHeroes(match, d.state, otherSide(side))
      .filter(({ id }) => (hasFought(matchUnit(d.state, id)) ? squares : known).includes(squareOf(match, d.state, id)))
      .map((foe) => foe.id);
    if (cadenza.length > 0) {
      setSide(d, side, { cadenzas: cadenzas + 1 });
      return keepOpen(d, { ...next, cadenza, cadenzaSquares: squares, byHand });
    }
  }
  afterCadenza(match, d, next, byHand);
}

const NO_CADENZA = { cadenza: [], cadenzaSquares: [] } as const;

/** Otra acción o, si no la hay, Canto. `canto`: la unidad hizo algo más que moverse. */
function afterCadenza(match: Match, d: Draft, action: Action, byHand: boolean, canto = true): void {
  if (!goesOn(match, d, action)) return settle(match, d, otherSide(action.hero.side));
  const again = grantAgain(match, d, action.unit, action.again);
  const next: Action = { ...action, ...NO_CADENZA, again: [], byHand };
  if (!again && canto) {
    const spaces = activateCanto(match, d, next);
    if (spaces !== null) {
      const withCanto = { ...next, canto: spaces };
      if (byHand || spaces > 0 || cantoServes(match, d, withCanto)) return keepOpen(d, withCanto);
      // Un Canto de 0 casillas (no se movió antes y no trae "+1"): la acción acaba ahí (confirmado jugando).
      return closeAction(match, d, withCanto, { again: false, canto: true });
    }
  }
  if (byHand) return keepOpen(d, next);
  closeAction(match, d, next, { again, canto: false });
}

/** Con 0 casillas de Canto aún puede teletransportarse, mover a un aliado o usar Sing/Dance. */
function cantoServes(match: Match, d: Draft, action: Action): boolean {
  const { unit, canto } = action;
  if (cantoAssistOf(match, d.state, unit) !== null) return true;
  const from = squareOf(match, d.state, unit);
  return [...matchMoves(match, d.state, unit, { canto: canto!, action })].some((to) => to !== from);
}

/** Activa Canto (una vez por turno) y devuelve sus casillas; null si no lo tiene. */
function activateCanto(match: Match, d: Draft, action: Action): number | null {
  const id = action.unit;
  if (matchUnit(d.state, id).cantoUsed) return null;
  const spaces = cantoSpaces(match, d.state, id, action);
  if (spaces === null) return null;
  setUnit(d, id, { cantoUsed: true });
  if (inflictsCantoControl(match, d.state, id)) {
    const u = matchUnit(d.state, id);
    if (match.status('canto-control')) setUnit(d, id, { statuses: [...new Set([...u.statuses, 'canto-control'])], ...received(u, {}, ['canto-control']) });
  }
  placeVeins(match, d, runMoment(match, d, [{ unit: id, canto: true, style: action.style }], ['canto']).veins);
  return spaces;
}

/** Lo de "después de actuar" y, si no le dieron ya otra acción, la que llega después de Canto. */
function closeAction(match: Match, d: Draft, action: Action, done: { readonly again: boolean; readonly canto: boolean }): void {
  const { hero, unit } = action;
  if (goesOn(match, d, action)) {
    const then = d.state;
    const allowed = acceptsAgain(match, d.state, unit);
    const accepts = (block: MapBlock, source: string) =>
      block.then.every((e) => !givesItself(e) || (!done.again && matchUnit(d.state, unit).acted)) && allowed(block, source);
    const outcome = runMoment(match, d, [{ unit, canto: done.canto, fought: action.fought, style: action.style, accepts }], ['after-acting']);
    placeVeins(match, d, outcome.veins);
    if (!done.again) grantAgain(match, d, unit, offersFor(outcome, unit, 'after-acting'));
    grantOthers(match, d, outcome, [unit]);
    // TODO(verificar): dónde se mide "a 3 casillas o menos" (aquí, donde acabó, con Canto incluido), y
    // que cuente también la acción tras la que ese aliado puede volver a actuar.
    alliesReact(match, d, unit, 'ally-acted', then);
  }
  settle(match, d, otherSide(hero.side));
}

/**
 * Un Style (el que tenía al atacar o al asistir) se gasta al usarlo: descansa, se pierde su estado o gasta
 * una "otra acción" de su skill. `gave`: su skill dio otra acción a alguien más que el objetivo.
 */
function spendStyle(d: Draft, id: string, used: UsableStyle | null, gave = false): void {
  if (!used || !isAlive(d.state, id)) return;
  const { usesUp, sharesUses, restsIfGives } = used.style;
  const rest = restsIfGives && !gave ? undefined : used.style.rest;
  const u = matchUnit(d.state, id);
  setUnit(d, id, {
    ...(rest === undefined ? {} : { styleFrom: d.state.turn + Math.max(rest, 1) }),
    ...(usesUp ? { statuses: u.statuses.filter((s) => s !== usesUp) } : {}),
    ...(sharesUses === undefined ? {} : { used: { ...u.used, [againKey(used.source)]: (u.used[againKey(used.source)] ?? 0) + 1 } }),
  });
}

// ── Asistencias ──────────────────────────────────────────────────────────

/** Mueve a los dos y aplica lo que hacen las skills de quien asiste y de quien recibe. */
function assist(match: Match, d: Draft, step: Extract<MatchStep, { type: 'assist' }>, unit: string, ally: string, used: UsableStyle | null): readonly AgainOffer[] {
  const hero = matchHero(match, unit);
  const own = propertiesAt(match, d.state, unit);
  const problem = step.free || step.refresh ? null : assistProblem(match, d.state, unit, step.to, ally, step.style);
  if (problem !== null) fail(problem);
  const how = propertiesOf(own, 'assist-move')[0]?.move;
  if (how !== undefined && !step.changes?.some((c) => c.square !== undefined)) {
    const to = assistSquares(match, d.state, how, unit, step.to, ally) ?? fail(`${hero.unit.name} no puede mover así a ${nameOf(match, ally)}`);
    move(match, d, { [unit]: to.unit, [ally]: to.ally }, 'assist');
  }
  setUnit(d, unit, { assisted: true });
  setUnit(d, ally, { helped: true });
  const then = d.state;
  const kinds = assistKinds(hero);
  const special = matchUnit(d.state, unit).specialCount;
  const accepts = (as: 'used' | 'received') => (b: MapBlock) => (b.assist?.as ?? as) === as && (!b.assist?.kinds || b.assist.kinds.some((k) => kinds.includes(k))) && helps(match, d, b, ally);
  const outcome = runMoment(match, d, [{ unit, ally, style: used !== null, accepts: accepts('used') }, { unit: ally, ally: unit, accepts: accepts('received') }], ['assist'], [],
    // Lo que cura y Great Talent cuentan aún sus penalizaciones (docs/mecanicas/mapa.md §7).
    () => clearPenalties(match, d, unit));
  placeVeins(match, d, outcome.veins);
  if (kinds.includes('staff') && propertiesOf(own, 'no-assist-charge').length === 0) chargeWithStaff(match, d, unit, special);
  if (matchUnit(d.state, ally).acted) for (const offer of offersFor(outcome, ally)) actAgain(d, ally, offer.source);
  grantOthers(match, d, outcome, [unit, ally]);
  spendStyle(d, unit, used, outcome.again.some((a) => a.source === used?.source && a.target !== unit && a.target !== ally && !matchUnit(d.state, a.target).acted));
  const reacted = alliesReact(match, d, unit, 'ally-assist', then, (b) => !b.assist?.kinds || b.assist.kinds.some((k) => kinds.includes(k)));
  return [...offersFor(outcome, unit), ...(reacted ? offersFor(reacted, unit) : [])];
}

/**
 * Curar con un bastón baja 1 el contador del Special; si estaba listo y es de los
 * que actúan al curar (Balms), se activa y vuelve al máximo.
 * TODO(verificar): que esa misma curación no lo cargue ya otra vez.
 */
function chargeWithStaff(match: Match, d: Draft, id: string, before: number | null): void {
  const { maxSpecialCount, skills } = matchHero(match, id);
  const { specialCount } = matchUnit(d.state, id);
  if (before === null || specialCount === null || maxSpecialCount === null) return;
  const heals = skills.some((s) => s.slot === 'special' && s.special.trigger === 'map');
  setUnit(d, id, { specialCount: before === 0 && heals ? maxSpecialCount : Math.max(0, specialCount - 1) });
}

const assistKinds = (hero: MatchHero): AssistKind[] => hero.skills.flatMap((s) => (s.slot === 'assist' ? s.assistKind : []));

/** Dar otra acción a un aliado solo sirve si ya actuó y no lleva él una asistencia así. */
function helps(match: Match, d: Draft, block: MapBlock, ally: string): boolean {
  if (!block.then.some((e) => e.type === 'another-action' && e.target === 'ally')) return true;
  return matchUnit(d.state, ally).acted && !isRefresher(match, d.state, ally);
}

/** Al empezar el turno se quitan los bonus, los estados positivos y las Divine Veins de los dos equipos. */
function startTurn(match: Match, d: Draft): void {
  const first = nextFirst(match, d.state);
  const turn = d.state.turn + 1;
  for (const id of match.heroes.keys()) {
    if (!isAlive(d.state, id)) continue;
    // Quien se quedó sin actuar porque se acabaron las acciones del equipo pierde también sus
    // penalizaciones; a quien ya había actuado le siguen (visto en el juego).
    // TODO(verificar): si, como al acabar el turno a mano, las pierde ya con la última acción.
    if (!matchUnit(d.state, id).acted) clearPenalties(match, d, id);
    const u = matchUnit(d.state, id);
    setUnit(d, id, {
      acted: false,
      hasActed: false,
      attacks: 0,
      defenses: 0,
      farDefenses: 0,
      foughtBefore: u.foughtBefore || u.attacks + u.defenses > 0,
      areaHit: false,
      bonuses: {},
      statuses: without(match, u.statuses, 'bonus'),
      assisted: false,
      helped: false,
      usedSpecial: false,
      cantoUsed: false,
      used: keptLimits(u.used),
      duoUsed: u.duoUsed && !rechargesButton(match, turn, id),
    });
    dropSpent(match, d, id);
  }
  for (const side of TEAM_SIDES) {
    const { lost, lostBefore, used } = d.state.sides[side];
    setSide(d, side, { actionsLeft: ACTIONS_PER_TURN, ended: false, duoUsed: false, cadenzas: 0, attacks: 0, used: keptLimits(used), lost: 0, lostBefore: lostBefore + lost });
  }
  d.state = { ...d.state, turn, first, combats: 0 };
  d.events.push({ type: 'turn-started', turn, first });
  startOfTurn(match, d);
  settle(match, d, first);
}

/** Una partida lista para empezar, con lo que hacen las skills al empezar el turno 1. */
export function createMatch(setup: MatchSetup, lookup: MatchLookup): Match {
  const match: Match = { ...placeTeams(setup, lookup), opening: [] };
  const first = alwaysFirst(match, match.start) ?? match.start.first;
  const d: Draft = { state: { ...match.start, first }, events: [] };
  startOfTurn(match, d);
  settle(match, d, first);
  return { ...match, start: d.state, opening: d.events };
}

const STEP_NAMES: Readonly<Partial<Record<MatchStep['type'], string>>> = { cadenza: 'Cadenza', 'end-cadenza': 'terminar la Cadenza', canto: 'Canto', done: 'terminar la acción' };

/** Aplica un paso. Lanza MatchError si en ese momento no se puede hacer. */
export function applyStep(match: Match, state: MatchState, step: MatchStep): StepResult {
  const d: Draft = { state, events: [] };
  if (state.status === 'finished') fail('La partida ya terminó');
  const open = state.open;
  const follows = step.type === 'cadenza' || step.type === 'end-cadenza' || step.type === 'canto' || step.type === 'done';
  if (open && !follows && step.type !== 'adjust') fail(`${nameOf(match, open.unit)} no ha terminado su acción`);
  if (!open && follows) fail(`No hay ninguna acción abierta para ${STEP_NAMES[step.type]}`);
  if (state.status === 'turn-over' && step.type !== 'next-turn' && step.type !== 'adjust') fail('El turno ya acabó');

  switch (step.type) {
    case 'move': {
      const action = startAction(match, d, step);
      const { hero, spacesMoved } = action;
      if (spacesMoved === 0) d.events.push({ type: 'waited', unit: hero.id });
      clearPenalties(match, d, hero.id);
      setUnit(d, hero.id, ACTED);
      applyChanges(match, d, step.changes);
      afterCadenza(match, d, action, step.continues ?? false, false);
      break;
    }
    case 'attack': {
      const action = startAction(match, d, step);
      const { hero, spacesMoved } = action;
      const { to, target, style = false } = step;
      if (isSnared(match, d.state, hero.id, target) && attackProblem(match, d.state, { unit: hero.id, to, target, style, spacesMoved }, step.free) === null) {
        springSnare(match, d, hero.id, target);
        applyChanges(match, d, step.changes);
        settle(match, d, otherSide(hero.side));
        break;
      }
      const before = d.state;
      const used = style ? styleOf(match, before, hero.id) : null;
      const fought = fight(match, d, { unit: hero.id, to, target, style, spacesMoved }, step.free);
      spendStyle(d, hero.id, used);
      setUnit(d, hero.id, ACTED);
      applyChanges(match, d, step.changes);
      // Sin movimiento de Canto que le quede. TODO(verificar): que solo sea el de Canto (Rem.).
      afterCombat(match, d, { ...action, style, ...(used?.style.still ? { spent: action.movement } : {}) }, fought, step.continues ?? false);
      break;
    }
    case 'break-wall': {
      const action = startAction(match, d, step);
      const { hero } = action;
      if (!hero.hasWeapon) fail(`${hero.unit.name} no tiene arma`);
      const tile = tileAt(matchBoard(match, d.state, hero.side), step.wall);
      if (tile.terrain !== 'wall' || tile.hits === undefined || Object.values(d.state.units).some((u) => u.square === step.wall)) fail(`En ${step.wall} no hay un muro que se rompa`);
      if (distance(step.to, step.wall) !== hero.range) fail(`${hero.unit.name} no alcanza ${step.wall} desde ${step.to}`);
      const left = tile.hits === 2 ? 1 : 0;
      const ice = d.state.veins[step.wall];
      const isIce = ice !== undefined && ice.side !== hero.side && ICE_VEINS.has(ice.status);
      if (isIce) breakIce(d, step.wall, ice);
      else d.state = { ...d.state, walls: { ...d.state.walls, [step.wall]: left } };
      d.events.push({ type: 'wall-hit', unit: hero.id, wall: step.wall, left, ...(isIce && { ice: true }) });
      clearPenalties(match, d, hero.id);
      setUnit(d, hero.id, ACTED);
      applyChanges(match, d, step.changes);
      // Romper un muro es lo único que activa Canto sin combatir ni asistir.
      const allowed = acceptsAgain(match, d.state, hero.id);
      const early = runMoment(match, d, [{ unit: hero.id, accepts: (b, source) => b.then.some(givesItself) && withoutFighting(b.if) && allowed(b, source) }], ['after-acting']);
      afterCadenza(match, d, { ...action, again: offersFor(early, hero.id, 'after-acting') }, step.continues ?? false);
      break;
    }
    case 'assist': {
      const action = startAction(match, d, step);
      const { hero } = action;
      const used = step.style ? assistStyleOf(match, d.state, hero.id) : null;
      if (used?.style.still && action.spacesMoved > 0) fail(`Con ese Style ${hero.unit.name} no puede moverse antes de asistir`);
      const target = step.target ?? null;
      if (target !== null) {
        squareOf(match, d.state, target);
        if (matchHero(match, target).side !== hero.side || target === hero.id) fail(`${nameOf(match, target)} no es un aliado de ${hero.unit.name}`);
      }
      d.events.push({ type: 'assisted', unit: hero.id, target, refresh: step.refresh ?? false });
      if (target === null) clearPenalties(match, d, hero.id);
      setUnit(d, hero.id, ACTED);
      const again = target === null ? [] : assist(match, d, step, hero.id, target, used);
      if (step.refresh) setUnit(d, target ?? fail('Falta el aliado que vuelve a actuar'), { acted: false });
      applyChanges(match, d, step.changes);
      afterCadenza(match, d, { ...action, again, style: used !== null, ...(used?.style.still ? { spent: action.movement } : {}) }, step.continues ?? false);
      break;
    }
    case 'duo': {
      const hero = matchHero(match, step.unit);
      if (state.phase !== hero.side) fail(`No le toca al equipo de ${hero.unit.name}`);
      const problem = duoProblem(match, state, hero.id);
      if (problem) fail(`${hero.unit.name} no puede usar ahora un botón Duo o Harmonized: ${problem}`);
      spendAction(d, hero.side);
      setSide(d, hero.side, { duoUsed: true });
      setUnit(d, hero.id, { duoUsed: true });
      d.events.push({ type: 'duo', unit: hero.id });
      if (hero.button) pressButton(match, d, hero.id);
      applyChanges(match, d, step.changes);
      settle(match, d, otherSide(hero.side));
      break;
    }
    case 'cadenza': {
      const action: Action = { ...open!, hero: matchHero(match, open!.unit) };
      const { unit, spacesMoved, byHand } = action;
      const fought = fight(match, d, { unit, to: squareOf(match, state, unit), target: step.target, spacesMoved, cadenza: true }, byHand && action.cadenza.length === 0);
      applyChanges(match, d, step.changes);
      afterCombat(match, d, { ...action, ...NO_CADENZA }, fought, step.continues ?? false);
      break;
    }
    case 'end-cadenza': {
      if (open!.cadenza.length === 0) fail('No hay ninguna Cadenza que terminar');
      const action: Action = { ...open!, hero: matchHero(match, open!.unit) };
      afterCadenza(match, d, action, action.byHand);
      break;
    }
    case 'canto': {
      const action = cantoAction(match, d, open!);
      const { hero } = action;
      const from = squareOf(match, d.state, hero.id);
      const byHand = action.canto === null || step.free;
      const allowed = byHand ? standsOn(match, d.state, hero.id, step.to) : matchMoves(match, d.state, hero.id, { canto: action.canto!, action }).has(step.to);
      if (!allowed) fail(`${hero.unit.name} no llega a ${step.to} con Canto`);
      if (step.to !== from) {
        setUnit(d, hero.id, { square: step.to });
        d.events.push({ type: 'moved', unit: hero.id, from, to: step.to, cause: 'canto' });
      }
      if (step.assist !== undefined) cantoAssist(match, d, hero, step.assist);
      applyChanges(match, d, step.changes);
      closeAction(match, d, action, { again: false, canto: true });
      break;
    }
    case 'done': {
      // Renuncia a Cadenza y a Canto. TODO(verificar): que Canto cuente como activado aunque no se mueva.
      let action: Action = { ...open!, hero: matchHero(match, open!.unit) };
      let again = false;
      if (action.canto === null) {
        again = grantAgain(match, d, action.unit, action.again);
        const spaces = again || action.byHand ? null : activateCanto(match, d, action);
        action = { ...action, canto: spaces };
      }
      closeAction(match, d, action, { again, canto: action.canto !== null });
      break;
    }
    case 'end-turn': {
      const side = state.phase!;
      setSide(d, side, { ended: true });
      // Acabar el turno cuenta como la acción de quien aún podía actuar: pierde sus penalizaciones
      // en ese momento, no al empezar el turno siguiente (visto en el juego: el rival acaba el turno
      // y, al atacarlo después, solo tiene los estados que recibió desde entonces). Las que le lleguen
      // después siguen, como a quien ya actuó.
      for (const { id } of livingHeroes(match, d.state, side)) {
        if (matchUnit(d.state, id).acted) continue;
        clearPenalties(match, d, id);
        setUnit(d, id, { acted: true });
      }
      d.events.push({ type: 'turn-ended', side });
      settle(match, d, otherSide(side));
      break;
    }
    case 'next-turn': {
      if (state.status !== 'turn-over') fail('El turno no ha acabado');
      const { count, side } = captureCount(match, state);
      if (side) setSide(d, side, { capture: state.sides[side].capture + CAPTURE_POINTS });
      d.events.push({ type: 'captured', side, count });
      if (state.turn < MATCH_TURNS) startTurn(match, d);
      else {
        const lead = sideScore(d.state.sides.blue) - sideScore(d.state.sides.red);
        finish(d, { winner: lead === 0 ? null : lead > 0 ? 'blue' : 'red', reason: 'points' });
      }
      break;
    }
    case 'adjust': {
      applyChanges(match, d, step.changes);
      applyVeins(match, d, step.veins);
      if (open && isAlive(d.state, open.unit) && TEAM_SIDES.every((s) => livingHeroes(match, d.state, s).length > 0)) break;
      settle(match, d, open ? otherSide(matchHero(match, open.unit).side) : (state.phase ?? state.first));
      break;
    }
  }
  for (const id of match.heroes.keys()) dropSpent(match, d, id);
  return d;
}

/** El hielo roto desaparece; el de Icicle pasa a ser Divine Vein (Vert) del mismo equipo. */
function breakIce(d: Draft, square: Square, ice: Vein): void {
  const { [square]: _broken, ...veins } = d.state.veins;
  d.state = { ...d.state, veins: ice.status === 'divine-vein-icicle' ? { ...veins, [square]: { ...ice, status: 'divine-vein-vert' } } : veins };
}

/** La acción abierta, ya con Canto activado: si aún podía usar Cadenza, renuncia a ella. */
function cantoAction(match: Match, d: Draft, open: OpenAction): Action {
  const action: Action = { ...open, hero: matchHero(match, open.unit) };
  if (action.canto !== null || action.byHand) return action;
  if (action.again.some((a) => againLeft(match, d.state, action.unit, a))) fail(`${action.hero.unit.name} recibe otra acción: Canto se activa después de ella`);
  return { ...action, ...NO_CADENZA, canto: activateCanto(match, d, action) ?? fail(`${action.hero.unit.name} no tiene Canto`) };
}

/** El uso de Sing/Dance con Canto: vuelve en el turno siguiente. */
const CANTO_SING = 'canto-sing';

/** Canto con Reposition o con Sing: mueve a un aliado al llegar o le da otra acción; no cuenta como asistencia. */
function cantoAssist(match: Match, d: Draft, hero: MatchHero, ally: string): void {
  const how = cantoAssistOf(match, d.state, hero.id) ?? fail(`${hero.unit.name} no puede mover a un aliado con Canto`);
  if (matchHero(match, ally).side !== hero.side || ally === hero.id) fail(`${nameOf(match, ally)} no es un aliado de ${hero.unit.name}`);
  const at = squareOf(match, d.state, hero.id);
  const reached = distance(at, squareOf(match, d.state, ally)) <= (how.spaces ?? 1);
  if (how.move === 'sing') {
    // TODO(verificar): se le aplican las reglas de Sing (que ya haya actuado y no lleve Sing ni Dance); el texto no lo dice.
    const { used } = matchUnit(d.state, hero.id);
    if (!reached) fail(`${nameOf(match, ally)} no está al lado de ${hero.unit.name}`);
    if (used[CANTO_SING]) fail(`${hero.unit.name} ya usó Sing/Dance con Canto en este turno`);
    if (!matchUnit(d.state, ally).acted) fail(`${nameOf(match, ally)} todavía puede actuar`);
    if (isRefresher(match, d.state, ally)) fail(`${nameOf(match, ally)} no puede recibir otra acción así`);
    setUnit(d, hero.id, { used: withUse(used, CANTO_SING) });
    return actAgain(d, ally, CANTO_SING);
  }
  const to = (reached ? assistSquares(match, d.state, how.move, hero.id, at, ally) : null) ?? fail(`${hero.unit.name} no puede mover así a ${nameOf(match, ally)}`);
  move(match, d, { [hero.id]: to.unit, [ally]: to.ally }, 'assist');
}

/** Lo que hace el botón Duo o Harmonized. */
function pressButton(match: Match, d: Draft, id: string): void {
  const { button } = matchHero(match, id);
  const outcome = runMoment(match, d, [{ unit: id, sources: [{ id: `button:${button!.unitId}`, effects: button!.effects }] }], ['button']);
  placeVeins(match, d, outcome.veins);
  // TODO(verificar): qué botones dan otra acción a quien no ha actuado (aquí, a nadie).
  for (const target of new Set(outcome.again.map((a) => a.target))) if (matchUnit(d.state, target).acted) actAgain(d, target, `button:${button!.unitId}`);
}

/** Aplica una lista de pasos desde el principio. */
export function playSteps(match: Match, steps: readonly MatchStep[]): StepResult {
  let state = match.start;
  const events: MatchEvent[] = [];
  steps.forEach((step, i) => {
    try {
      const result = applyStep(match, state, step);
      state = result.state;
      events.push(...result.events);
    } catch (e) {
      if (e instanceof MatchError) throw new MatchError(`Paso ${i + 1} (${step.type}): ${e.message}`);
      throw e;
    }
  });
  return { state, events };
}
