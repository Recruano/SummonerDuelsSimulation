/**
 * De lo que pasó en la partida a las animaciones: en qué orden salen y cuánto duran.
 * Trabaja con los sucesos que da el motor; no calcula nada por su cuenta.
 */
import {
  ACTIONS_PER_TURN,
  MATCH_TURNS,
  captureZone,
  matchBoard,
  matchHero,
  matchUnit,
  matchUnits,
  movementRange,
  otherSide,
  pathTo,
  type Match,
  type MatchEvent,
  type MatchState,
  type MatchStep,
  type Square,
  type StatusData,
  type TeamSide,
} from '../../../engine';
import { capital, t } from '../../i18n';
import { SIDE_LABEL } from '../matchModel';
import * as fx from './fx';
import { BOX, Stopped, cornerOf, type Aim, type Point, type Stage } from './stage';

/** Lo que dura cada animación, en milisegundos. */
export const MS = { step: 125, slide: 190, flash: 380, gold: 680, cyan: 850, blueFall: 640, ember: 900, rings: 620, dust: 820, pink: 1100, smoke: 850, heal: 640, damage: 640, orb: 900, burst: 620, sphere: 560, turn: 2300, clash: 620, veins: 640, shards: 560, point: 130 } as const;

/** Columnas, nubes y anillos que salen sobre una unidad. */
export type Kind = 'gold' | 'cyan' | 'blueFall' | 'ember' | 'rings' | 'dust' | 'pink' | 'smoke';
interface Condition {
  readonly bonuses: object;
  readonly penalties: object;
  readonly statuses: readonly string[];
  readonly greatTalent?: object;
}

/** Estados que dan otra acción o más movimiento: brillo rosa. */
const PINK = new Set(['perform', 'gallop', 'grand-strategy-again']);
/** Los que van con la nube roja, como perder los Bonus. */
const EMBER = new Set(['exposure', 'discord', 'sabotage', 'undefended']);
const RINGS = new Set(['gravity', 'stall']);
const isShackle = (id: string) => id.endsWith('-shackle');
const grew = (before: object, after: object) => Object.entries(after).some(([stat, n]) => n > ((before as Record<string, number>)[stat] ?? 0));

/** Qué efectos le tocan a una unidad por lo que le cambió. */
export function kindsOf(before: Condition, after: Condition, status: (id: string) => StatusData | undefined): Kind[] {
  const is = (kind: string) => (id: string) => status(id)?.kind === kind;
  const gained = after.statuses.filter((s) => !before.statuses.includes(s));
  const good = gained.filter(is('bonus'));
  const bad = gained.filter(is('penalty'));
  const lostBonus = before.statuses.some((s) => !after.statuses.includes(s) && is('bonus')(s));
  const kinds: Kind[] = [];
  if (grew(before.bonuses, after.bonuses) || (after.greatTalent && grew(before.greatTalent ?? {}, after.greatTalent))) kinds.push('gold');
  else if (good.some((s) => !PINK.has(s))) kinds.push('cyan');
  if (good.some((s) => PINK.has(s))) kinds.push('pink');
  if (lostBonus || bad.some((s) => EMBER.has(s))) kinds.push('ember');
  else if (grew(before.penalties, after.penalties) || bad.some(isShackle)) kinds.push('blueFall');
  if (bad.some((s) => RINGS.has(s))) kinds.push('rings');
  if (bad.includes('isolation')) kinds.push('dust');
  if (bad.some((s) => !EMBER.has(s) && !RINGS.has(s) && !isShackle(s) && s !== 'isolation')) kinds.push('smoke');
  return kinds;
}

interface Hit {
  readonly id: string;
  readonly kinds: readonly Kind[];
  /** Sus HP nuevos, si cambiaron. */
  readonly hp?: number;
}

export class Director {
  private walking: Promise<void> = Promise.resolve();
  constructor(
    readonly stage: Stage,
    private readonly status: (id: string) => StatusData | undefined,
  ) {}

  // ── Preparar una acción ───────────────────────────────────────────────

  /** La unidad elegida anda hasta la casilla que se tocó y señala a quien se va a atacar o a asistir. */
  aim(match: Match, state: MatchState, next: Aim | null): void {
    const { stage } = this;
    if (stage.view) return;
    if (stage.aim && stage.aim.unit !== next?.unit) stage.release();
    const last = stage.aim;
    if (!last) this.walking = Promise.resolve();
    if (!next || (!last && next.to === next.from && !next.target)) return;
    if (last && last.to === next.to && last.target === next.target) return;
    stage.aim = next;
    const route = next.to === next.from ? [] : routeOf(match, state, next);
    const mark = next.target ?? (next.to === next.from ? null : next.to);
    stage.setGround(mark ? { path: route.map(cornerOf), mark: cornerOf(mark) } : null);
    const moved = (last?.to ?? next.from) !== next.to;
    const run = moved ? stage.begin() : stage.current;
    if (moved) {
      const pose = stage.pose(next.unit);
      Object.assign(pose, { scale: 1, lift: 0 });
      const [x, y] = cornerOf(next.from);
      if (!last) Object.assign(pose, { x, y });
      this.walking = pose.x === x && pose.y === y && route.length > 0 ? this.walk(run, next.unit, route) : this.slide(run, [{ id: next.unit, to: next.to }]);
    }
    const { target, bubble } = next;
    const walked = this.walking;
    void quiet(async () => {
      await walked;
      stage.check(run);
      if (!target || !bubble || target === last?.target) return;
      const [x, y] = cornerOf(target);
      await stage.effect(900, (c, t) => fx.bubble(c, x, y, t, bubble));
    });
  }

  // ── Una jugada entera ─────────────────────────────────────────────────

  /** Enseña una jugada que ya está hecha en la partida. Al acabar, el tablero vuelve a salir de la partida. */
  async start(match: Match, before: MatchState, entry: { readonly step: MatchStep; readonly state: MatchState; readonly events: readonly MatchEvent[] }): Promise<void> {
    const { stage } = this;
    const { step, state: after, events } = entry;
    const unit = 'unit' in step ? step.unit : before.open?.unit;
    const ready = stage.aim !== null && stage.aim.unit === unit && 'to' in step && stage.aim.to === step.to;
    // Si aún va de camino, se la deja llegar.
    const run = ready ? stage.current : stage.begin();
    const view = stage.show(match, before, ready ? unit! : null);
    if (before.walls !== after.walls) view.board = matchBoard(match, before);
    stage.aim = null;
    stage.setGround(null);
    stage.refresh();
    try {
      await quiet(async () => {
        if (ready) await this.walking;
        stage.check(run);
        await this.play(run, match, before, step, events, after);
      });
    } finally {
      if (run === stage.current) stage.finish();
    }
  }

  private async play(run: number, match: Match, before: MatchState, step: MatchStep, events: readonly MatchEvent[], after: MatchState): Promise<void> {
    const { stage } = this;
    const view = stage.view!;
    const unit = ('unit' in step ? step.unit : before.open?.unit) ?? null;
    if (unit && 'to' in step && view.units[unit]!.square !== step.to) {
      const from = view.units[unit]!.square;
      const pose = stage.pose(unit);
      const [x, y] = cornerOf(step.to);
      if (pose.x !== x || pose.y !== y) await this.walk(run, unit, routeOf(match, before, { unit, from, to: step.to }));
      view.units[unit]!.square = step.to;
    }

    const again = events.some((e) => e.type === 'again' && e.unit === unit);
    let settled = unit === null || step.type === 'duo' || step.type === 'next-turn' || step.type === 'end-turn';
    /** Acaba su acción: el destello, y se queda en gris. */
    const settle = async () => {
      if (settled || !unit) return;
      settled = true;
      const live = view.units[unit];
      if (after.open || again || !live || !after.units[unit]?.acted) return;
      void this.flash([unit]);
      await stage.wait(run, 210);
      live.acted = true;
      stage.refresh();
      await stage.wait(run, 230);
    };

    /** Quienes hacen una asistencia que los mueve: su destello sale al llegar. */
    let helped: string[] = [];
    for (let i = 0; i < events.length; i++) {
      const e = events[i]!;
      switch (e.type) {
        case 'moved': {
          const to = new Map<string, Square>([[e.unit, e.to]]);
          for (let next = events[i + 1]; next?.type === 'moved'; next = events[++i + 1]) to.set(next.unit, next.to);
          const moves = [...to].filter(([id, square]) => view.units[id] && view.units[id].square !== square).map(([id, square]) => ({ id, to: square }));
          if (moves.length > 0) await this.slide(run, moves);
          if (helped.length > 0) await this.flash(helped);
          stage.check(run);
          helped = [];
          break;
        }
        case 'assisted':
          helped = e.target ? [e.unit, e.target] : [e.unit];
          if (events[i + 1]?.type !== 'moved') {
            await this.flash(helped);
            stage.check(run);
            helped = [];
          }
          if (e.refresh && e.target && view.units[e.target]) {
            view.units[e.target]!.acted = false;
            stage.refresh();
            await this.over(e.target, 'pink');
            stage.check(run);
          }
          break;
        case 'combat':
          await this.combat(run, before, e);
          break;
        case 'defeated':
          await this.fall(run, e.unit, otherSide(matchHero(match, e.unit).side), e.points);
          break;
        case 'effects':
          if (e.moment === 'after-acting') await settle();
          if (e.moment === 'start-of-turn') await this.flash(e.changes.map((c) => c.unit));
          stage.check(run);
          await this.waves(
            run,
            e.changes.map(({ unit: id, before: was, after: is }) => ({ id, kinds: kindsOf(was, is, this.status), ...(is.hp !== was.hp && is.square !== null && { hp: is.hp }) })),
          );
          break;
        case 'again':
          if (!view.units[e.unit]) break;
          if (after.units[e.unit]?.acted === false) view.units[e.unit]!.acted = false;
          stage.refresh();
          void this.over(e.unit, 'pink');
          await stage.wait(run, 700);
          break;
        case 'veins':
          await this.veins(run, e.squares, after);
          break;
        case 'wall-hit': {
          const [x, y] = cornerOf(e.wall);
          void stage.effect(MS.shards, (c, t) => fx.shards(c, x, y, t, e.ice === true));
          await stage.wait(run, 260);
          // Una Icicle rota deja una Divine Vein (Vert).
          if (after.veins[e.wall]) view.veins[e.wall] = after.veins[e.wall];
          else delete view.veins[e.wall];
          view.board = null;
          stage.refresh();
          break;
        }
        case 'duo':
          await this.flash([e.unit]);
          stage.check(run);
          break;
        case 'zone-moved':
          view.capture = captureZone(after);
          stage.refresh();
          break;
        case 'turn-ended':
          for (const u of Object.values(view.units)) if (u.side === e.side) u.acted = true;
          stage.refresh();
          await stage.wait(run, 300);
          break;
        case 'captured':
          if (e.side) await this.capture(run, e.side, after.status === 'finished');
          break;
        case 'turn-started':
          // Las que ya acabaron desaparecen; las que se ponen al empezar el turno salen en su momento.
          view.veins = Object.fromEntries(Object.entries(view.veins).filter(([s, v]) => after.veins[s as Square]?.until === v.until));
          view.capture = captureZone(after);
          await this.turn(run, e.turn, e.first);
          break;
      }
    }
    await settle();
  }

  // ── Piezas ────────────────────────────────────────────────────────────

  private over(id: string, kind: Kind) {
    return this.stage.on(id, MS[kind], fx[kind]);
  }
  private async flash(ids: readonly string[]) {
    await Promise.all(ids.filter((id) => this.stage.view?.units[id]).map((id) => this.stage.on(id, MS.flash, fx.flash)));
  }
  private async slide(run: number, moves: readonly { readonly id: string; readonly to: Square }[]) {
    const { stage } = this;
    const all = moves.map(({ id, to }) => {
      const pose = stage.pose(id);
      return { pose, from: [pose.x, pose.y] as const, to: cornerOf(to) };
    });
    await stage.tween(run, MS.slide, (t) => {
      const k = fx.easeInOut(t);
      for (const { pose, from, to } of all) {
        pose.x = fx.lerp(from[0], to[0], k);
        pose.y = fx.lerp(from[1], to[1], k);
      }
    });
    for (const { id, to } of moves) this.arrive(id, to);
  }
  /** Se levanta un poco, recorre el camino y se posa. */
  private async walk(run: number, id: string, route: readonly Square[]) {
    const { stage } = this;
    const points = route.map(cornerOf);
    const last = points.length - 1;
    if (last < 1) return;
    const pose = stage.pose(id);
    stage.front = id;
    stage.refresh();
    await stage.tween(run, MS.step * last + 60, (t) => {
      // Arranca y frena en los extremos; en medio, siempre igual de rápido.
      const eased = t < 0.12 ? (t * t) / 0.24 : t > 0.88 ? 1 - ((1 - t) * (1 - t)) / 0.24 : 0.06 + ((t - 0.12) / 0.76) * 0.88;
      const i = Math.min(last - 1, Math.floor(eased * last));
      const k = eased * last - i;
      const raised = fx.clamp(Math.min(t, 1 - t) / 0.1);
      pose.x = fx.lerp(points[i]![0], points[i + 1]![0], k);
      pose.y = fx.lerp(points[i]![1], points[i + 1]![1], k);
      pose.lift = 7 * raised;
      pose.scale = 1 + 0.06 * raised;
    });
    this.arrive(id, route.at(-1)!);
  }
  private arrive(id: string, square: Square) {
    const unit = this.stage.view?.units[id];
    if (!unit) return;
    unit.square = square;
    this.stage.refresh();
  }

  /** La barra baja o sube, con el número encima. */
  private async hp(run: number, id: string, to: number) {
    const { stage } = this;
    const unit = stage.view?.units[id];
    if (!unit || unit.hp === to) return;
    const from = unit.hp;
    const kind = from < to ? 'heal' : 'damage';
    void stage.on(id, MS[kind], (c, x, y, t) => fx.amount(c, x, y, t, Math.abs(to - from), kind));
    await stage.tween(run, 330, (t) => {
      unit.hp = t === 1 ? to : fx.lerp(from, to, fx.easeOut(t));
      stage.refresh();
    });
  }
  /** La luz vuela al marcador y el total sube de uno en uno. */
  private async points(run: number, from: Point, side: TeamSide, what: 'ko' | 'area', n: number) {
    const { stage } = this;
    const target = stage.totalOf(side);
    await stage.effect(MS.orb, (c, t) => fx.orb(c, from, target, t, what === 'ko' ? [255, 90, 60] : fx.teamColor(side)));
    stage.check(run);
    void stage.effect(MS.burst, (c, t) => fx.burst(c, target[0], target[1], t, side === 'blue' ? [90, 210, 255] : [255, 170, 80]));
    for (let i = 0; i < n; i++) {
      stage.view!.score[side][what]++;
      stage.refresh();
      await stage.wait(run, MS.point);
    }
  }
  private async fall(run: number, id: string, side: TeamSide, points: number) {
    const { stage } = this;
    if (!stage.view?.units[id]) return;
    const pose = stage.pose(id);
    const from = [pose.x + 30, pose.y + 24] as const;
    const fade = stage.tween(run, 330, (t) => {
      pose.alpha = 1 - t;
      pose.lift = t * 6;
    });
    await Promise.all([fade, points > 0 && stage.wait(run, 120).then(() => this.points(run, from, side, 'ko', points))]);
    delete stage.view!.units[id];
    stage.refresh();
  }
  private async capture(run: number, side: TeamSide, last: boolean) {
    const { stage } = this;
    const view = stage.view!;
    // Si con esos puntos acaba la partida, ya no hay otro turno para nadie.
    if (!last) for (const u of Object.values(view.units)) u.acted = false;
    stage.refresh();
    // Sale del centro de la zona, esté donde esté.
    const corners = [...view.capture].map(cornerOf);
    const middle = (i: 0 | 1) => (Math.min(...corners.map((p) => p[i])) + Math.max(...corners.map((p) => p[i]))) / 2 + 30;
    const center = [middle(0), middle(1)] as const;
    void stage.effect(MS.sphere, (c, t) => fx.sphere(c, center[0], center[1], t, side, BOX));
    await this.points(run, center, side, 'area', 2);
  }
  private async turn(run: number, turn: number, first: TeamSide) {
    const { stage } = this;
    const view = stage.view!;
    for (const u of Object.values(view.units)) u.acted = false;
    Object.assign(view, { turn, phase: first, left: { blue: ACTIONS_PER_TURN, red: ACTIONS_PER_TURN } });
    stage.refresh();
    await stage.wait(run, 130);
    const words = { word: t('Turn', 'Turno'), turn, of: MATCH_TURNS, first: t(`${capital(SIDE_LABEL[first])} team goes first`, `Empieza el equipo ${SIDE_LABEL[first]}`), side: first };
    await stage.effect(MS.turn, (c, t) => fx.turnBanner(c, t, words, BOX));
    stage.check(run);
  }
  private async veins(run: number, squares: readonly Square[], after: MatchState) {
    const { stage } = this;
    // Si varias caen en la misma casilla, se enseña la que se queda.
    const placed = squares.flatMap((s) => (after.veins[s] ? [[s, after.veins[s]] as const] : []));
    if (placed.length === 0) return;
    const tiles = placed.map(([s]) => cornerOf(s));
    const { side } = placed[0]![1];
    void stage.effect(MS.veins, (c, t) => fx.veins(c, tiles, t, side), 'under');
    await stage.wait(run, MS.veins / 2);
    // Si dos se anulan en una casilla, tampoco queda la que hubiera.
    for (const s of squares) if (!after.veins[s]) delete stage.view!.veins[s];
    for (const [s, vein] of placed) stage.view!.veins[s] = vein;
    stage.refresh();
    await stage.wait(run, MS.veins / 2);
  }
  /** Varias unidades a la vez; si a una le tocan varios efectos, uno detrás de otro. */
  private async waves(run: number, all: readonly Hit[]) {
    const { stage } = this;
    const hits = all.filter((h) => stage.view?.units[h.id]);
    const hurt = hits.filter((h) => h.hp !== undefined);
    for (const h of hurt) void quiet(() => this.hp(run, h.id, h.hp!));
    if (hurt.length > 0) await stage.wait(run, 420);
    const rounds = Math.max(0, ...hits.map((h) => h.kinds.length));
    for (let i = 0; i < rounds; i++) {
      const now = hits.flatMap(({ id, kinds }) => kinds.slice(i, i + 1).map((kind) => ({ id, kind })));
      for (const { id, kind } of now) void this.over(id, kind);
      await stage.wait(run, Math.max(...now.map(({ kind }) => MS[kind])) * (i === rounds - 1 ? 0.85 : 0.5));
    }
  }

  /** Del combate solo sale lo que se ve en el mapa: el destello, los HP y lo que deja después. */
  private async combat(run: number, before: MatchState, e: Extract<MatchEvent, { type: 'combat' }>) {
    const { stage } = this;
    const units = stage.view!.units;
    const { attacker, defender, battle, protected: ally } = e;
    // Con Savior, quien protege ocupa la casilla de su aliado mientras dura el combate.
    const home = units[defender]!.square;
    if (ally) {
      stage.pose(ally).alpha = 0;
      await this.slide(run, [{ id: defender, to: units[ally]!.square }]);
    }
    const [a, b] = [stage.pose(attacker), stage.pose(defender)];
    const [x, y] = [(a.x + b.x) / 2 + 30, (a.y + b.y) / 2 + 30];
    await stage.effect(MS.clash, (c, t) => fx.clash(c, x, y, t, BOX));
    stage.check(run);
    for (const hit of e.area?.hits ?? []) if (hit.unit !== defender) void quiet(() => this.hp(run, hit.unit, hit.hp));
    await Promise.all([this.hp(run, attacker, battle.attacker.hpAfterCombat), this.hp(run, defender, battle.defender.hpAfterCombat)]);
    await stage.wait(run, 260);
    if (ally) {
      stage.pose(ally).alpha = 1;
      if (battle.defender.hpAfterCombat > 0) await this.slide(run, [{ id: defender, to: home }]);
    }
    if (battle.attacker.hpAfterCombat > 0 && battle.defender.hpAfterCombat <= 0) void this.flash([attacker]);

    const hits: Hit[] = [];
    for (const [who, id] of [['attacker', attacker], ['defender', defender]] as const) {
      const r = battle[who];
      if (r.hpFinal <= 0) continue;
      const was = matchUnit(before, id);
      const kinds = kindsOf(was, { bonuses: r.bonusesAfterCombat, penalties: r.penaltiesAfterCombat, statuses: [...was.statuses, ...r.statusesAfterCombat] }, this.status);
      hits.push({ id, kinds, ...(r.hpFinal !== r.hpAfterCombat && { hp: r.hpFinal }) });
    }
    for (const o of e.others) {
      const now = units[o.unit];
      if (now) hits.push({ id: o.unit, kinds: kindsOf(matchUnit(before, o.unit), o, this.status), ...(o.hp !== now.hp && { hp: o.hp }) });
    }
    await this.waves(run, hits);
  }
}

/** El camino que recorre; si llega de otra forma (un teletransporte, a mano), en línea recta. */
function routeOf(match: Match, state: MatchState, { unit, from, to }: Pick<Aim, 'unit' | 'from' | 'to'>): readonly Square[] {
  const units = matchUnits(match, state);
  const me = units.find((u) => u.id === unit)!;
  const board = matchBoard(match, state, me.side);
  const range = movementRange(board, { ...me, movement: { ...me.movement, limit: 9 } }, units.filter((u) => u.id !== unit));
  return pathTo(range, to) ?? [from, to];
}

/** Una animación que se paró a medias no es un error. */
async function quiet(work: () => Promise<unknown>): Promise<void> {
  try {
    await work();
  } catch (e) {
    if (!(e instanceof Stopped)) throw e;
  }
}
