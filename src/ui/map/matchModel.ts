/**
 * La partida en la pantalla, sin DOM (se prueba en tests/ui/match.test.ts):
 * empezarla con los equipos del tablero, dar pasos, deshacer, guardar y contar
 * con palabras lo que pasó. Las reglas están en src/engine/map/match.ts.
 */
import {
  ALL_SQUARES,
  applyStep,
  assistProblem,
  assistStyleOf,
  canStandOn,
  createMatch,
  distance,
  fromGrid,
  inReach,
  matchBoard,
  matchHero,
  matchMoves,
  matchUnit,
  matchUnits,
  otherSide,
  styleOf,
  tileAt,
  toGrid,
  visibleStats,
  type MapMoment,
  type Match,
  type MatchEvent,
  type MatchState,
  type MatchStep,
  type MatchUnit,
  type Reach,
  type SkillData,
  type Square,
  type TeamSide,
  type UnitBuild,
  type UnitChange,
  type Vein,
} from '../../engine';
import { COMBAT_STAT_KEYS, resolveSide, sideFromBuild, type CalcContext, type CalcOutcome, type ResolvedSide } from '../calculator/model';
import { isReady, mapOf, parseMapState, type MapContext, type ReadyState } from './model';
import { t, table } from '../i18n';
import { errorText } from '../engineText';

export interface MatchContext {
  readonly calc: CalcContext;
  readonly maps: MapContext;
}

export interface MatchEntry {
  readonly step: MatchStep;
  /** Cómo quedó la partida después del paso. */
  readonly state: MatchState;
  readonly events: readonly MatchEvent[];
}

export interface MatchRun {
  /** El mapa y los equipos con los que empezó. */
  readonly setup: ReadyState;
  readonly match: Match;
  /** Cada héroe con sus skills y sus avisos (por id: "blue-0"). */
  readonly heroes: ReadonlyMap<string, ResolvedSide>;
  readonly entries: readonly MatchEntry[];
}

export const stateOf = (run: MatchRun): MatchState => run.entries.at(-1)?.state ?? run.match.start;

export function startRun(setup: ReadyState, ctx: MatchContext): MatchRun {
  const resolved = new Map<UnitBuild, ResolvedSide>();
  const captains = new Set([setup.teams.blue[0]?.build, setup.teams.red[0]?.build]);
  const hero = (build: UnitBuild) => {
    let r = resolved.get(build);
    if (!r) resolved.set(build, (r = resolveSide(sideFromBuild(build, captains.has(build)), ctx.calc)));
    return r;
  };
  const { statusesById, buttonsByUnit } = ctx.calc.game;
  const match = createMatch(
    { map: mapOf(setup, ctx.maps), teams: setup.teams, season: setup.season, noSupport: setup.noSupport, supports: setup.supports },
    { hero, status: (id) => statusesById.get(id), button: (id) => buttonsByUnit.get(id) },
  );
  const heroes = new Map<string, ResolvedSide>();
  for (const h of match.heroes.values()) {
    const resolved = hero(setup.teams[h.side][Number(h.id.split('-')[1])]!.build);
    heroes.set(h.id, { ...resolved, build: h.build, visible: visibleStats(h.unit, h.build, h.skills) });
  }
  return { setup, match, heroes, entries: [] };
}

/** Da un paso. Lanza MatchError si en ese momento no se puede. */
export function addStep(run: MatchRun, step: MatchStep): MatchRun {
  const { state, events } = applyStep(run.match, stateOf(run), step);
  return { ...run, entries: [...run.entries, { step, state, events }] };
}

export const undo = (run: MatchRun): MatchRun => ({ ...run, entries: run.entries.slice(0, -1) });

// ── Guardar y cargar ─────────────────────────────────────────────────────

/** Sube cuando los mismos pasos dan otra partida: 2 = lo que hacen las skills en el mapa sale solo; 3 = también las Captain Skills, todos los botones y el hielo; 4 = todas las skills, y los descansos cuentan el turno en que se usan; 5 = nadie se mueve después del combate si uno cayó, y "una vez por turno" en cualquier combate; 6 = un Entwined sin S+ no da nada a 3 casillas o más; 7 = Styles de asistencia, Leap y lo que faltaba de otras 6 skills; 8 = filas de Divine Vein en diagonal, y lo que faltaba de Holy-Knight Glow y Blazing Lion; 9 = esas filas van en esquina en todo ataque que no sea recto, y lo que faltaba de las 10 últimas skills; 10 = correcciones vistas en el juego (redondeo por efecto, "primer ataque", Potent Follow, tope de 99, acabar el turno…); 11 = lo que corrigió el repaso contra la wiki (Grand Strategy, Goddess of Fate, Share Spoils, False Start, En Garde, el área…); 14 = Great Talent compara con las penalizaciones de quien asiste, 14 skills sin lo que ya hace el estado que dan, y asistencias que llegan a 2 o 3 casillas; 15 = Divine Veins distintas puestas a la vez se anulan también en el mismo equipo, y "su ataque puede activar su Special" cuenta los de área; 16 = lo que corrigió el repaso de las skills más raras (Queensblade, Fell Surge, Isaach's Brand, Kia Staff, Gautier Stone…); 17 = Galeforce, Njörun's Zeal y Requiem Dance dan la otra acción cuando toca, y el aliado objetivo de Closing Florets; 18 = lo que un Special reparte entre los aliados llega aunque caiga quien lo lleva; 19 = "antes de la batalla" no cuenta los stats de los legendarios (Patience, Resonance), Goddess of Fate, Diva-Pair Parasol y lo que devuelve Reflex a quien sobrevive con 1 HP; 20 = el segundo repaso contra la wiki y un tráiler (Inevitable Death teletransporta, la "otra acción" que no sale no se gasta, dagas y bastones de quien cae, Styles, inmunidades, lo que devuelve Reflex a quien ataca dos veces…); 21 = "a 4 casillas o más" mide las casillas de verdad, y lo que devuelve un Briar Save cuando el daño del rival se calcula al 50 %; 22 = Reflex y un Briar Save se suman, Loving Nurturer deja de proteger a los demás al gastar sus dos veces, y la Cadenza: una por turno también con las que dicen dos, y la de Crusader's Heir, en la zona de su Special. */
const MATCH_RULES = 22;

export interface SavedMatch {
  readonly rules: number;
  readonly setup: ReadyState;
  readonly steps: readonly MatchStep[];
}

export const toSaved = (run: MatchRun): SavedMatch => ({ rules: MATCH_RULES, setup: run.setup, steps: run.entries.map((e) => e.step) });

/**
 * Lee una partida guardada y la repite paso a paso. Si un paso ya no vale (los
 * datos o las reglas cambiaron), se queda con los anteriores: `lost` dice
 * cuántos se perdieron. De una partida de antes de MATCH_RULES solo quedan los
 * equipos. null si no hay ninguna.
 */
export function loadRun(json: string | null, ctx: MatchContext): { readonly run: MatchRun; readonly lost: number } | null {
  let saved: unknown;
  try {
    saved = JSON.parse(json ?? 'null');
  } catch {
    return null;
  }
  if (typeof saved !== 'object' || saved === null) return null;
  const { rules, setup, steps } = saved as Partial<SavedMatch>;
  if (typeof setup !== 'object' || !Array.isArray(steps)) return null;
  const teams = parseMapState(JSON.stringify(setup), ctx.maps);
  // Si lo guardado no es válido, parseMapState devuelve los equipos sin héroes.
  if (!isReady(teams) || JSON.stringify(teams.teams) !== JSON.stringify((setup as ReadyState).teams)) return null;
  try {
    let run = startRun(teams, ctx);
    if (rules !== MATCH_RULES) return { run, lost: steps.length };
    for (const [i, step] of (steps as MatchStep[]).entries()) {
      try {
        run = addStep(run, step);
      } catch {
        return { run, lost: steps.length - i };
      }
    }
    return { run, lost: 0 };
  } catch {
    return null;
  }
}

// ── Elegir una acción ────────────────────────────────────────────────────

/** Casillas donde podría ponerla un teletransporte: cualquiera libre que pueda pisar. */
export function standSquares(match: Match, state: MatchState, id: string): ReadonlySet<Square> {
  const board = matchBoard(match, state, matchHero(match, id).side);
  const units = matchUnits(match, state);
  const unit = units.find((u) => u.id === id);
  return new Set(unit ? ALL_SQUARES.filter((s) => canStandOn(board, unit, s, units)) : []);
}

/** Las de su arma o, con `style`, las de su Style (`free`: cualquiera, para uno puesto a mano). */
export function reachOf(match: Match, state: MatchState, id: string, style: boolean, free: boolean): Reach {
  const { range } = matchHero(match, id);
  const found = style ? styleOf(match, state, id)?.style : undefined;
  const known = found?.assist ? undefined : found;
  if (style && !known && free) return { from: 1, to: 5 };
  return { from: known?.from ?? range, to: known?.to ?? range, ...(known?.rowsColumns && { rowsColumns: known.rowsColumns }) };
}

/** Desde qué casilla atacar a ese rival: la elegida si llega a ella y desde ella; si no, la más cercana a la suya. */
export function squareToAttack(from: Square, squares: ReadonlySet<Square>, target: Square, reach: Reach, chosen: Square | null): Square | null {
  const inRange = (s: Square) => inReach(s, target, reach);
  if (chosen && squares.has(chosen) && inRange(chosen)) return chosen;
  return [...squares].filter(inRange).sort((a, b) => distance(from, a) - distance(from, b))[0] ?? null;
}

/** La asistencia que lleva, si el motor ya sabe lo que hace. */
export function knownAssist(match: Match, id: string): SkillData | null {
  return matchHero(match, id).skills.find((s) => s.slot === 'assist' && s.effects.length > 0) ?? null;
}

/**
 * Aliados a los que puede asistir desde esa casilla, primero los más cercanos. Con `byHand`
 * (la asistencia no está escrita o no se comprueba), todos los que estén a 1 o 2 casillas; con
 * `style`, los que alcanza con su Style de asistencia.
 */
export function assistTargets(match: Match, state: MatchState, id: string, to: Square, byHand = false, style = false): string[] {
  const { side } = matchHero(match, id);
  return matchUnits(match, state)
    .filter((u) => u.side === side && u.id !== id && (byHand ? distance(to, u.square) <= 2 : assistProblem(match, state, id, to, u.id, style) === null))
    .sort((a, b) => distance(to, a.square) - distance(to, b.square))
    .map((u) => u.id);
}

type UsableStyle = NonNullable<ReturnType<typeof assistStyleOf>>;

/** Con qué asistiría una unidad ahora mismo. */
export interface AssistPlan {
  readonly skill: SkillData | undefined;
  /** Su efecto se elige a mano y no se comprueba si llega. */
  readonly byHand: boolean;
  /** El Style de asistencia que podría usar. */
  readonly style: UsableStyle['style'] | undefined;
  /** Si lo usa. */
  readonly styled: boolean;
}

/** El paso que acaba la acción de esa unidad donde está, sin hacer nada más; null si ahora no puede. */
export function waitStep(run: MatchRun, id: string): MatchStep | null {
  const { open, phase, units } = stateOf(run);
  if (open) return open.unit === id && open.cadenza.length === 0 ? { type: 'done' } : null;
  const { square, acted } = units[id]!;
  return square && !acted && phase === matchHero(run.match, id).side ? { type: 'move', unit: id, to: square } : null;
}

/** `free`: sin comprobar nada; `style`: con su Style de asistencia, si puede. null si no puede asistir. */
export function assistPlan(match: Match, state: MatchState, id: string, free: boolean, style: boolean): AssistPlan | null {
  const skill = matchHero(match, id).skills.find((s) => s.slot === 'assist');
  const byHand = free || (skill !== undefined && !knownAssist(match, id));
  if (!skill && !byHand) return null;
  const found = byHand ? undefined : assistStyleOf(match, state, id)?.style;
  return { skill, byHand, style: found, styled: found !== undefined && style };
}

/** Casillas desde las que puede ayudar a cada aliado; quien no sale no se puede elegir. */
export type AssistReach = ReadonlyMap<string, readonly Square[]>;

function assistReach(match: Match, state: MatchState, id: string, squares: Iterable<Square>, helps: (from: Square, ally: string) => boolean): AssistReach {
  const { side } = matchHero(match, id);
  const from = [...squares];
  return new Map(
    matchUnits(match, state)
      .filter((u) => u.side === side && u.id !== id)
      .map((u) => [u.id, from.filter((s) => helps(s, u.id))] as const)
      .filter(([, reached]) => reached.length > 0),
  );
}

/** A quién puede asistir moviéndose antes a una de esas casillas. */
export function assistOptions(run: MatchRun, id: string, squares: Iterable<Square>, { byHand, style, styled }: AssistPlan): AssistReach {
  const { match } = run;
  const state = stateOf(run);
  const spots = styled && style?.still ? [matchUnit(state, id).square!] : squares;
  return assistReach(match, state, id, spots, (from, ally) =>
    byHand ? distance(from, matchUnit(state, ally).square!) <= 2 : assistProblem(match, state, id, from, ally, styled) === null,
  );
}

/** Lo mismo con un Canto que mueve a un aliado o le da otra acción. */
export function cantoAssistOptions(run: MatchRun, id: string, squares: Iterable<Square>): AssistReach {
  return assistReach(run.match, stateOf(run), id, squares, (to, assist) => problemWith(run, { type: 'canto', to, assist }) === null);
}

/** Desde qué casilla ayudar a un aliado: la elegida si vale; si no, la más cercana a la suya. */
export function squareToAssist(from: Square, reached: readonly Square[], chosen: Square | null): Square | null {
  if (chosen && reached.includes(chosen)) return chosen;
  return [...reached].sort((a, b) => distance(from, a) - distance(from, b))[0] ?? null;
}

/** Lo que hace una asistencia puesta a mano. Las demás gastan la acción y su efecto se pone en los ajustes. */
export const ASSIST_KINDS = ['swap', 'reposition', 'refresh', 'other'] as const;
export type AssistKind = (typeof ASSIST_KINDS)[number];
export const ASSIST_KIND_NAME = table<AssistKind>(
  { swap: 'Swap places (Swap)', reposition: 'Move it to the opposite side (Reposition)', refresh: 'Let it act again (Sing, Dance…)', other: 'Another one: it only takes the action' },
  { swap: 'Cambiarse el sitio (Swap)', reposition: 'Pasarlo al otro lado (Reposition)', refresh: 'Que vuelva a actuar (Sing, Dance…)', other: 'Otra: solo gasta la acción' },
);

/** La casilla opuesta a `around` desde `from` (Reposition). */
export function acrossSquare(from: Square, around: Square): Square | null {
  const a = toGrid(from);
  const b = toGrid(around);
  return fromGrid(2 * b.column - a.column, 2 * b.line - a.line) ?? null;
}

/** `kind`: lo que se pone a mano; null = lo que diga su skill (con `style`, usando su Style). */
export function assistStep(state: MatchState, unit: string, to: Square, target: string, kind: AssistKind | null, style = false): MatchStep {
  if (kind === null) return { type: 'assist', unit, to, target, ...(style && { style }) };
  const at = matchUnit(state, target).square!;
  const across = acrossSquare(at, to);
  const changes: UnitChange[] =
    kind === 'swap'
      ? [{ unit, square: at }, { unit: target, square: to }]
      : kind === 'reposition' && across
        ? [{ unit: target, square: across }]
        : [];
  // A mano no se comprueba si la asistencia que lleva llega.
  return { type: 'assist', unit, to, target, free: true, ...(kind === 'refresh' && { refresh: true }), ...(changes.length > 0 && { changes }) };
}

/** Por qué no se puede dar ese paso ahora; null si se puede. */
export function problemWith(run: MatchRun, step: MatchStep): string | null {
  try {
    applyStep(run.match, stateOf(run), step);
    return null;
  } catch (e) {
    return errorText(e);
  }
}

export type CombatEvent = Extract<MatchEvent, { type: 'combat' }>;

/** Lo que pasaría con ese ataque (o esa Cadenza): el combate y adónde irían los dos después. */
export type Preview =
  /** `snared`: el ataque se puede confirmar, pero Foresight Snare lo cancela. */
  | { readonly ok: false; readonly error: string; readonly snared?: true }
  | {
      readonly ok: true;
      readonly outcome: CalcOutcome;
      readonly event: CombatEvent;
      readonly moves: readonly Extract<MatchEvent, { type: 'moved' }>[];
      /** Lo que podrá hacer después quien ataca: Cadenza, otra acción, Canto. */
      readonly next: readonly string[];
    };

/**
 * El combate sin las penalizaciones que no llegaron a quedarse: quien las recibe es inmune, o iban con una "otra acción"
 * que al final dio otra skill (la Gravity de Scrolls of Time).
 */
function withArrived(event: CombatEvent, state: MatchState): CombatEvent {
  const side = (who: 'attacker' | 'defender') => {
    const u = matchUnit(state, event[who]);
    const result = event.battle[who];
    return {
      ...result,
      afterCombat: result.afterCombat.filter((p) =>
        p.type === 'inflict-status' ? p.status === undefined || u.statuses.includes(p.status) : p.type !== 'stat-penalty' || Object.keys(p.stats ?? {}).some((k) => (u.penalties as Readonly<Record<string, number>>)[k]! > 0),
      ),
    };
  };
  return { ...event, battle: { ...event.battle, attacker: side('attacker'), defender: side('defender') } };
}

/** Da el paso sobre una copia: el pronóstico dice exactamente lo que después pasa. */
export function forecast(run: MatchRun, step: Extract<MatchStep, { type: 'attack' | 'cadenza' }>): Preview {
  try {
    const { state, events } = applyStep(run.match, stateOf(run), step);
    const snare = events.find((e) => e.type === 'snared');
    if (snare) {
      const [unit, by] = [snare.unit, snare.by].map((id) => matchHero(run.match, id).unit.name);
      return { ok: false, snared: true, error: t(`${by} has Foresight Snare: there will be no combat, ${unit} loses its action and is left with Isolation and Counterattacks Disrupted`, `${by} tiene Foresight Snare: no habrá combate, ${unit} pierde su acción y se queda con Isolation y Counterattacks Disrupted`) };
    }
    const event = withArrived(events.find((e): e is CombatEvent => e.type === 'combat')!, state);
    const moves = events.filter((e): e is Extract<MatchEvent, { type: 'moved' }> => e.type === 'moved' && e.cause === 'after-combat');
    return { ok: true, outcome: outcomeOf(run, event), event, moves, next: nextNotes(run.match, state, events, event.attacker) };
  } catch (e) {
    return { ok: false, error: errorText(e) };
  }
}

function nextNotes(match: Match, state: MatchState, events: readonly MatchEvent[], id: string): string[] {
  const name = matchHero(match, id).unit.name;
  const { open } = state;
  return [
    open && open.cadenza.length > 0 ? t(`${name} will be able to use Cadenza against ${open.cadenza.map((t) => matchHero(match, t).unit.name).join(' or ')}`, `${name} podrá usar Cadenza contra ${open.cadenza.map((t) => matchHero(match, t).unit.name).join(' o ')}`) : '',
    events.some((e) => e.type === 'again' && e.unit === id) || (open?.again.length ?? 0) > 0 ? t(`${name} gets another action`, `${name} recibe otra acción`) : '',
    open && open.canto !== null ? t(`${name} will be able to use Canto${open.canto > 0 ? ` (${open.canto})` : ''}`, `${name} podrá usar Canto${open.canto > 0 ? ` (${open.canto})` : ''}`) : '',
  ].filter(Boolean);
}

/** Aliados que cambian el combate de esa unidad: por sus skills, por un estado o por ser su pareja de apoyo. */
export function helpers(run: MatchRun, event: CombatEvent, who: 'attacker' | 'defender', ctx: MatchContext): { readonly name: string; readonly why: readonly string[] }[] {
  const hero = matchHero(run.match, event[who]);
  const { game } = ctx.calc;
  return event.situation[who].flatMap((ally) => {
    const active = event.battle[who].skills.activeAuras;
    const why = [
      ...(ally.skills ?? []).filter((s) => active.includes(s.id)).map((s) => s.name),
      ...(ally.auraStatuses ?? []).filter((s) => active.includes(s.id)).map((s) => game.statusesById.get(s.id)?.name ?? s.name),
      ...(ally.id === hero.partner?.id && ally.allySupport && !hero.build.noSupport && (ally.distance <= 2 || ally.allySupport === 'S+') ? [`Ally Support ${ally.allySupport}`] : []),
    ];
    return why.length === 0 ? [] : [{ name: matchHero(run.match, ally.id!).unit.name, why }];
  });
}

/** Combate del registro, con la misma forma. */
export function outcomeOf(run: MatchRun, event: CombatEvent): Extract<CalcOutcome, { ok: true }> {
  return { ok: true, result: event.battle, attacker: run.heroes.get(event.attacker)!, defender: run.heroes.get(event.defender)! };
}

/** Lo que sus skills harían en el mapa y el motor aún no sabe hacer: hay que ponerlo a mano. */
export const pendingNotes = (run: MatchRun, id: string): { readonly name: string; readonly text: string }[] =>
  matchHero(run.match, id).skills.flatMap((s) => (s.mapPart ? [{ name: s.name, text: s.mapPart }] : []));

// ── Ajustes a mano ───────────────────────────────────────────────────────

export type UnitDraft = Pick<MatchUnit, 'square' | 'hp' | 'specialCount' | 'acted' | 'bonuses' | 'penalties' | 'statuses' | 'greatTalent' | 'flags' | 'movement'>;

export const draftOf = (u: MatchUnit): UnitDraft => ({
  square: u.square,
  hp: u.hp,
  specialCount: u.specialCount,
  acted: u.acted,
  bonuses: u.bonuses,
  penalties: u.penalties,
  statuses: u.statuses,
  greatTalent: u.greatTalent,
  flags: u.flags,
  movement: u.movement,
});

/** Solo lo que cambió, para que el registro diga justo eso; null si nada. */
export function draftChange(unit: string, before: MatchUnit, draft: UnitDraft): UnitChange | null {
  const changed = Object.entries(draft).filter(([k, v]) => v !== null && JSON.stringify(v) !== JSON.stringify(before[k as keyof UnitDraft]));
  return changed.length === 0 ? null : { unit, ...(Object.fromEntries(changed) as Partial<Omit<UnitChange, 'unit'>>) };
}

// ── Registro ─────────────────────────────────────────────────────────────

export const SIDE_LABEL = table<TeamSide>({ blue: 'blue', red: 'red' }, { blue: 'azul', red: 'rojo' });
const STAT_NAME = { atk: 'Atk', spd: 'Spd', def: 'Def', res: 'Res' } as const;

const stats = (values: Readonly<Partial<Record<keyof typeof STAT_NAME, number>>>, sign: string): string =>
  COMBAT_STAT_KEYS.flatMap((k) => (values[k] ? [`${STAT_NAME[k]} ${sign}${values[k]}`] : [])).join(', ') || t('none', 'ninguno');

function changeTexts(change: UnitChange, statusName: (id: string) => string): string[] {
  return [
    change.square !== undefined ? t(`moves to ${change.square}`, `pasa a ${change.square}`) : '',
    change.hp !== undefined && change.hp > 0 ? `${change.hp} HP` : '',
    change.specialCount !== undefined ? t(`Special cooldown count ${change.specialCount}`, `contador de Special ${change.specialCount}`) : '',
    change.acted === false ? t('can act again', 'puede volver a actuar') : change.acted ? t('already acted', 'ya actuó') : '',
    change.bonuses ? t(`bonuses: ${stats(change.bonuses, '+')}`, `bonus: ${stats(change.bonuses, '+')}`) : '',
    change.penalties ? t(`penalties: ${stats(change.penalties, '−')}`, `penalizaciones: ${stats(change.penalties, '−')}`) : '',
    change.greatTalent ? `Great Talent: ${stats(change.greatTalent, '+')}` : '',
    change.statuses ? t(`statuses: ${change.statuses.map(statusName).join(', ') || 'none'}`, `estados: ${change.statuses.map(statusName).join(', ') || 'ninguno'}`) : '',
    change.movement || change.flags ? t('other map data', 'otros datos del mapa') : '',
  ].filter(Boolean);
}

/** Pone (o con null, quita) esa Divine Vein en las casillas a `radius` o menos de `center`. */
export function veinStep(match: Match, center: Square, radius: number, vein: Pick<Vein, 'status' | 'side'> | null): MatchStep {
  const squares = ALL_SQUARES.filter((s) => distance(center, s) <= radius && tileAt(match.board, s).terrain !== 'outside');
  return { type: 'adjust', changes: [], veins: Object.fromEntries(squares.map((s) => [s, vein])) };
}

export interface AreaHit {
  readonly name: string;
  readonly side: TeamSide;
  readonly damage: number;
  /** Los HP que le quedan. */
  readonly hp: number;
}

/** A quién más alcanza el Special de área, con lo que le quita. */
export const areaHits = (run: MatchRun, event: CombatEvent): AreaHit[] =>
  (event.area?.hits ?? [])
    .filter((h) => h.unit !== event.defender)
    .map(({ unit: id, damage, hp }) => {
      const { side, unit } = matchHero(run.match, id);
      return { name: unit.name, side, damage, hp };
    });

/** Quién más recibe algo después del combate. */
export function othersNotes(run: MatchRun, event: CombatEvent): string[] {
  if (event.others.length === 0) return [];
  return [t(`After combat, ${event.others.map((o) => matchHero(run.match, o.unit).unit.name).join(', ')} also changed`, `Después del combate también cambian ${event.others.map((o) => matchHero(run.match, o.unit).unit.name).join(', ')}`)];
}

const MOMENT_LABEL = table<MapMoment>({
  'start-of-turn': 'At the start of the turn',
  'start-of-phase': 'At the start of the turn',
  'after-start-of-turn': 'Right after the start of the turn',
  'after-start-veins': 'Right after the start of the turn',
  'after-acting': 'After acting',
  assist: 'With the Assist',
  'after-combat': 'After combat',
  'ally-combat': 'After an ally’s combat',
  'ally-assist': 'After an ally’s Assist',
  'ally-acted': 'After an ally’s action',
  canto: 'When Canto triggers',
  'ally-fell': 'When an ally falls',
  button: 'With the button',
}, {
  'start-of-turn': 'Al empezar el turno',
  'start-of-phase': 'Al empezar el turno',
  'after-start-of-turn': 'Justo después de empezar el turno',
  'after-start-veins': 'Justo después de empezar el turno',
  'after-acting': 'Después de actuar',
  assist: 'Con la asistencia',
  'after-combat': 'Después del combate',
  'ally-combat': 'Tras el combate de un aliado',
  'ally-assist': 'Tras la asistencia de un aliado',
  'ally-acted': 'Tras la acción de un aliado',
  canto: 'Al activarse Canto',
  'ally-fell': 'Al caer un aliado',
  button: 'Con el botón',
});

/** Lo que cambió en una unidad, cosa a cosa. */
export function differences(before: MatchUnit, after: MatchUnit, statusName: (id: string) => string): string[] {
  const raised = (key: 'bonuses' | 'penalties' | 'greatTalent') =>
    Object.fromEntries(Object.entries(after[key]).filter(([k, v]) => v !== (before[key][k as keyof typeof STAT_NAME] ?? 0)));
  const some = (label: string, values: ReturnType<typeof raised>, sign: string) => (Object.values(values).some(Boolean) ? `${label}${stats(values, sign)}` : '');
  const gone = (key: 'bonuses' | 'penalties') => COMBAT_STAT_KEYS.some((k) => (before[key][k] ?? 0) > 0 && !after[key][k]);
  const isNew = after.statuses.filter((s) => !before.statuses.includes(s));
  const lost = before.statuses.filter((s) => !after.statuses.includes(s));
  const transformed = after.flags.includes('transformed');
  return [
    after.hp !== before.hp ? `${before.hp} → ${after.hp} HP` : '',
    after.specialCount !== before.specialCount ? `Special ${before.specialCount} → ${after.specialCount}` : '',
    some('', raised('bonuses'), '+'),
    some('', raised('penalties'), '−'),
    some('Great Talent: ', raised('greatTalent'), '+'),
    ...isNew.map(statusName),
    gone('bonuses') ? t('loses its bonuses', 'pierde sus bonus') : '',
    gone('penalties') ? t('loses its penalties', 'pierde sus penalizaciones') : '',
    lost.length > 0 ? t(`loses ${lost.map(statusName).join(', ')}`, `pierde ${lost.map(statusName).join(', ')}`) : '',
    transformed !== before.flags.includes('transformed') ? (transformed ? t('transforms', 'se transforma') : t('returns to its normal form', 'vuelve a su forma normal')) : '',
    after.acted && !before.acted ? t('ends its action', 'termina su acción') : '',
  ].filter(Boolean);
}

const points = (n: number): string => `+${n} ${n === 1 ? t('point', 'punto') : t('points', 'puntos')}`;

export interface LogLine {
  /** De qué equipo habla, para darle su color. */
  readonly side: TeamSide | null;
  readonly text: string;
  /** Cuántos héroes tiene cada equipo en la zona de captura. */
  readonly count?: Readonly<Record<TeamSide, number>>;
  /** Lo que cambió en cada unidad, para enseñarlo aparte de la frase. */
  readonly units?: readonly { readonly side: TeamSide; readonly name: string; readonly changes: readonly string[] }[];
}

/** Una línea del registro; null si no hay nada que contar. */
export function eventLine(run: MatchRun, event: MatchEvent, ctx: MatchContext): LogLine | null {
  const hero = (id: string) => matchHero(run.match, id);
  const name = (id: string) => hero(id).unit.name;
  const statusName = (id: string) => ctx.calc.game.statusesById.get(id)?.name ?? id;
  switch (event.type) {
    case 'moved':
      return { side: hero(event.unit).side, text: `${name(event.unit)}: ${event.from} → ${event.to}${event.cause ? ({ canto: ' (Canto)', 'after-combat': t(' (after combat)', ' (después del combate)'), assist: t(' (Assist)', ' (asistencia)'), button: t(' (button)', ' (botón)') } as const)[event.cause] : ''}` };
    case 'snared':
      return { side: hero(event.by).side, text: t(`${name(event.by)}’s Foresight Snare cancels the attack by ${name(event.unit)}, who loses its action`, `Foresight Snare de ${name(event.by)} cancela el ataque de ${name(event.unit)}, que pierde su acción`) };
    case 'zone-moved':
      return { side: event.lines > 0 ? 'blue' : 'red', text: t(`The capture area moves one space toward the ${event.lines > 0 ? 'blue' : 'red'} team`, `La zona de captura se mueve una casilla hacia el equipo ${event.lines > 0 ? 'azul' : 'rojo'}`) };
    case 'waited':
      return { side: hero(event.unit).side, text: t(`${name(event.unit)} waits`, `${name(event.unit)} espera`) };
    case 'combat':
      // Los números van aparte, en su cuadro.
      return {
        side: hero(event.attacker).side,
        text: [
          t(`${name(event.attacker)} attacks ${name(event.protected ?? event.defender)}${event.cadenza ? ' (Cadenza)' : ''}`, `${name(event.attacker)} ataca a ${name(event.protected ?? event.defender)}${event.cadenza ? ' (Cadenza)' : ''}`),
          event.protected ? t(`; ${name(event.defender)} protects them with Savior`, `; ${name(event.defender)} lo protege con Savior`) : '',
        ].join(''),
      };
    case 'defeated': {
      const side = otherSide(hero(event.unit).side);
      return { side, text: t(`${name(event.unit)} falls: ${points(event.points)} for the ${SIDE_LABEL[side]} team`, `${name(event.unit)} cae: ${points(event.points)} para el equipo ${SIDE_LABEL[side]}`) };
    }
    case 'wall-hit':
      return { side: hero(event.unit).side, text: event.ice ? t(`${name(event.unit)} breaks the ice on ${event.wall}`, `${name(event.unit)} rompe el hielo de ${event.wall}`) : t(`${name(event.unit)} hits the wall on ${event.wall}${event.left === 0 ? ' and breaks it' : ''}`, `${name(event.unit)} golpea el muro de ${event.wall}${event.left === 0 ? ' y lo rompe' : ''}`) };
    case 'assisted':
      return {
        side: hero(event.unit).side,
        text: t(`${name(event.unit)} assists${event.target ? ` ${name(event.target)}` : ''}${event.refresh ? ', who can act again' : ''}`, `${name(event.unit)} asiste${event.target ? ` a ${name(event.target)}` : ''}${event.refresh ? ', que puede volver a actuar' : ''}`),
      };
    case 'duo':
      return { side: hero(event.unit).side, text: t(`${name(event.unit)} uses the ${hero(event.unit).unit.duo === 'harmonized' ? 'Harmonized' : 'Duo'} button`, `${name(event.unit)} usa su botón ${hero(event.unit).unit.duo === 'harmonized' ? 'Harmonized' : 'Duo'}`) };
    case 'changed': {
      const { side, unit } = hero(event.change.unit);
      const changes = changeTexts(event.change, statusName);
      return changes.length === 0 ? null : { side, text: t('Changed by hand', 'Cambiado a mano'), units: [{ side, name: unit.name, changes }] };
    }
    case 'effects': {
      const units = event.changes.flatMap(({ unit, before, after }) => {
        const changes = differences(before, after, statusName);
        return changes.length === 0 ? [] : [{ side: hero(unit).side, name: name(unit), changes }];
      });
      const [one] = units;
      if (!one) return null;
      const when = MOMENT_LABEL[event.moment];
      if (units.length === 1) return { side: one.side, text: when, units };
      return { side: units.every((u) => u.side === one.side) ? one.side : null, text: t(`${when}, ${units.length} units change`, `${when} cambian ${units.length} unidades`), units };
    }
    case 'again': {
      const source = event.by.startsWith('button:') ? t('its button', 'su botón') : event.by === 'canto-sing' ? t('Sing/Dance with Canto', 'Sing/Dance con Canto') : (ctx.calc.game.skillsById.get(event.by.split('#')[0]!)?.name ?? statusName(event.by));
      return { side: hero(event.unit).side, text: t(`${name(event.unit)} can act again (${source})`, `${name(event.unit)} puede volver a actuar (${source})`) };
    }
    case 'veins':
      return event.squares.length === 0 ? null : { side: hero(event.unit).side, text: t(`${name(event.unit)} places ${statusName(event.vein)} on ${[...event.squares].sort().join(', ')}`, `${name(event.unit)} pone ${statusName(event.vein)} en ${[...event.squares].sort().join(', ')}`) };
    case 'turn-ended':
      return { side: event.side, text: t(`The ${SIDE_LABEL[event.side]} team ends its turn`, `El equipo ${SIDE_LABEL[event.side]} termina su turno`) };
    case 'turn-over':
      return { side: null, text: t('End of the turn', 'Fin del turno') };
    case 'captured': {
      const { blue, red } = event.count;
      const who = event.side ? t(`${points(2)} for the ${SIDE_LABEL[event.side]} team`, `${points(2)} para el equipo ${SIDE_LABEL[event.side]}`) : t('no one scores', 'nadie puntúa');
      return { side: event.side, text: t(`Capture area: ${who}`, `Zona de captura: ${who}`), count: { blue, red } };
    }
    case 'turn-started':
      return { side: event.first, text: t(`Turn ${event.turn}: the ${SIDE_LABEL[event.first]} team goes first`, `Turno ${event.turn}: empieza el equipo ${SIDE_LABEL[event.first]}`) };
    case 'finished': {
      const { winner, reason } = event.result;
      if (winner === null) return { side: null, text: t('Draw on points', 'Empate a puntos') };
      return { side: winner, text: t(`The ${SIDE_LABEL[winner]} team wins ${reason === 'defeat' ? 'by defeating every foe' : 'on points'}`, `Gana el equipo ${SIDE_LABEL[winner]} ${reason === 'defeat' ? 'por derrotar a todo el rival' : 'por puntos'}`) };
    }
  }
}

/** Casillas a las que puede ir la unidad en este momento; `style`: para atacar con su Style. */
export const reachable = (run: MatchRun, id: string, free: boolean, style = false): ReadonlySet<Square> =>
  free ? standSquares(run.match, stateOf(run), id) : matchMoves(run.match, stateOf(run), id, { style });
