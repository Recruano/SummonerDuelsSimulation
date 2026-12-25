/**
 * El escenario del duelo: el reloj, dónde está dibujada cada ficha y los efectos en marcha.
 * No decide nada de la partida: `view` es lo que se enseña mientras dura una animación, y sin
 * ella (null) el tablero sale directamente del estado de la partida.
 */
import { captureZone, matchHero, toGrid, type Board, type Match, type MatchState, type Square, type TeamSide, type UnitData, type Vein } from '../../../engine';
import { BOARD_HEIGHT, BOARD_WIDTH, TILE } from '../size';
import * as fx from './fx';
import type { Ctx } from './fx';

export const BOX = [0, 0, BOARD_WIDTH, BOARD_HEIGHT] as const;
export type Point = readonly [x: number, y: number];
export const cornerOf = (square: Square): Point => {
  const { column, line } = toGrid(square);
  return [column * TILE, line * TILE];
};

export interface StageUnit {
  readonly unit: UnitData;
  readonly side: TeamSide;
  readonly isCaptain: boolean;
  readonly maxHp: number;
  square: Square;
  hp: number;
  acted: boolean;
}

export interface View {
  units: Record<string, StageUnit>;
  veins: Partial<Record<Square, Vein>>;
  score: Record<TeamSide, { ko: number; area: number }>;
  turn: number;
  phase: TeamSide | null;
  left: Record<TeamSide, number>;
  capture: ReadonlySet<Square>;
  /** El terreno de antes, mientras se rompe un muro; null si no cambia. */
  board: Board | null;
}

export interface Pose {
  x: number;
  y: number;
  scale: number;
  alpha: number;
  lift: number;
}

/** Lo que se está preparando: por dónde va la unidad y a quién señala. */
export interface Aim {
  readonly unit: string;
  readonly from: Square;
  readonly to: Square;
  readonly target: Square | null;
  readonly bubble: fx.Bubble | null;
}

interface Ground {
  readonly path: readonly Point[];
  readonly mark: Point | null;
}
interface Effect {
  readonly start: number;
  readonly ms: number;
  /** Lo que cambia con el tiempo, y lo que se dibuja. */
  readonly step: ((t: number) => void) | null;
  readonly draw: ((c: Ctx, t: number) => void) | null;
  readonly done: () => void;
}
type Layer = 'under' | 'over';

/** Una animación que ya no hace falta: se saltó o empezó otra. */
export class Stopped extends Error {}

const still = (square: Square): Pose => {
  const [x, y] = cornerOf(square);
  return { x, y, scale: 1, alpha: 1, lift: 0 };
};
/** Lo que tarda en aparecer o irse el camino. */
const GROUND_MS = 130;
/** Un salto más largo (la pestaña estaba detrás) no adelanta la animación. */
const LONGEST_FRAME = 50;

export class Stage {
  view: View | null = null;
  aim: Aim | null = null;
  /** La unidad que va por encima de las demás. */
  front: string | null = null;
  speed = 1;
  /** Partes de la pantalla que hacen falta para dibujar. */
  board: Element | null = null;
  readonly totals: Record<TeamSide, Element | null> = { blue: null, red: null };
  readonly canvas: Record<Layer, HTMLCanvasElement | null> = { under: null, over: null };
  /** Cuánto queda el tablero por debajo del borde del canvas de encima. */
  top = 0;

  private readonly poses = new Map<string, Pose>();
  private readonly homes = new Map<string, Square>();
  private readonly tokens = new Map<string, SVGGElement>();
  private readonly effects: Record<Layer, Effect[]> = { under: [], over: [] };
  private readonly listeners = new Set<() => void>();
  private ground: Ground = { path: [], mark: null };
  private groundAlpha = 0;
  private showGround = false;
  private now = 0;
  private last = 0;
  private frame = 0;
  private run = 0;

  // ── Con la pantalla ───────────────────────────────────────────────────

  listen(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  refresh(): void {
    for (const listener of this.listeners) listener();
  }
  /** La ficha se acaba de dibujar en esa casilla: si no hay nada en marcha, ahí se queda. */
  place(id: string, square: Square, element: SVGGElement): void {
    this.tokens.set(id, element);
    this.homes.set(id, square);
    if ((!this.view && this.aim?.unit !== id) || !this.poses.has(id)) this.poses.set(id, still(square));
    this.apply(id);
  }
  forget(id: string): void {
    this.tokens.delete(id);
    this.homes.delete(id);
  }
  /** Dónde está el total de ese equipo en el marcador, en las medidas del tablero. */
  totalOf(side: TeamSide): Point {
    const board = this.board?.getBoundingClientRect();
    const total = this.totals[side]?.getBoundingClientRect();
    if (!board || !total || board.width === 0) return [side === 'blue' ? 215 : 460, -36];
    const k = BOARD_WIDTH / board.width;
    return [(total.left + total.width / 2 - board.left) * k, (total.top + total.height / 2 - board.top) * k];
  }

  // ── Qué se enseña ─────────────────────────────────────────────────────

  pose(id: string): Pose {
    let pose = this.poses.get(id);
    if (!pose) this.poses.set(id, (pose = still(this.view?.units[id]?.square ?? 'a1')));
    return pose;
  }
  /** Enseña ese momento de la partida. `keep`: la unidad que ya se movió al prepararla. */
  show(match: Match, state: MatchState, keep: string | null = null): View {
    const units: View['units'] = {};
    for (const [id, u] of Object.entries(state.units)) {
      if (u.square === null) continue;
      const { unit, side, isCaptain, maxHp } = matchHero(match, id);
      units[id] = { unit, side, isCaptain, maxHp, square: u.square, hp: u.hp, acted: u.acted && state.open?.unit !== id };
      if (id !== keep) this.poses.set(id, still(u.square));
    }
    const { blue, red } = state.sides;
    this.view = {
      units,
      veins: { ...state.veins },
      score: { blue: { ko: blue.ko, area: blue.capture }, red: { ko: red.ko, area: red.capture } },
      turn: state.turn,
      phase: state.phase,
      left: { blue: blue.actionsLeft, red: red.actionsLeft },
      capture: captureZone(state),
      board: null,
    };
    return this.view;
  }
  /** Lo deja todo como está en la partida, sin esperar a lo que faltara. */
  finish(): void {
    this.run++;
    this.effects.under = [];
    this.effects.over = [];
    this.view = null;
    this.aim = null;
    this.front = null;
    this.showGround = false;
    this.groundAlpha = 0;
    for (const [id, square] of this.homes) this.poses.set(id, still(square));
    this.draw(0);
    this.refresh();
  }
  /** Devuelve a su casilla la unidad que se estaba preparando. */
  release(): void {
    if (!this.aim) return;
    const { unit } = this.aim;
    this.run++;
    this.aim = null;
    this.front = null;
    this.setGround(null);
    this.poses.set(unit, still(this.homes.get(unit) ?? 'a1'));
    this.apply(unit);
  }
  setGround(ground: Ground | null): void {
    if (ground) this.ground = ground;
    this.showGround = ground !== null;
    this.wake();
  }

  // ── El reloj ──────────────────────────────────────────────────────────

  /** Empieza algo nuevo: lo que estuviera en marcha se para solo en su siguiente paso. */
  begin(): number {
    return ++this.run;
  }
  get current(): number {
    return this.run;
  }
  check(run: number): void {
    if (run !== this.run) throw new Stopped();
  }
  /** Un efecto suelto; se puede esperar o no. */
  effect(ms: number, draw: Effect['draw'], layer: Layer = 'over', step: Effect['step'] = null): Promise<void> {
    return new Promise((done) => {
      this.effects[layer].push({ start: this.now, ms, step, draw, done });
      this.wake();
    });
  }
  /** Un efecto sobre una unidad, que la sigue si se mueve. */
  on(id: string, ms: number, draw: (c: Ctx, x: number, y: number, t: number) => void): Promise<void> {
    const pose = this.pose(id);
    return this.effect(ms, (c, t) => draw(c, pose.x, pose.y, t));
  }
  async tween(run: number, ms: number, step: (t: number) => void): Promise<void> {
    step(0);
    await this.effect(ms, null, 'under', (t) => run === this.run && step(t));
    this.check(run);
    step(1);
    // El reloj puede pararse aquí: que el último paso también se vea.
    this.applyAll();
  }
  async wait(run: number, ms: number): Promise<void> {
    await this.effect(ms, null);
    this.check(run);
  }

  /** Solo hay reloj mientras algo se mueve. */
  private wake(): void {
    if (this.frame || typeof requestAnimationFrame === 'undefined') return;
    if (performance.now() - this.last > LONGEST_FRAME) this.last = performance.now();
    this.frame = requestAnimationFrame((time) => {
      this.frame = 0;
      const ms = fx.clamp(time - this.last, 0, LONGEST_FRAME);
      this.last = time;
      try {
        this.tick(ms * this.speed);
      } catch (e) {
        this.finish();
        throw e;
      }
      if (this.effects.under.length > 0 || this.effects.over.length > 0 || this.showGround || this.groundAlpha > 0) this.wake();
    });
  }
  sleep(): void {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
  }
  tick(ms: number): void {
    this.now += ms;
    this.draw(ms);
  }

  // ── Dibujar ───────────────────────────────────────────────────────────

  private context(layer: Layer): Ctx | null {
    const canvas = this.canvas[layer];
    const c = canvas?.getContext('2d');
    if (!canvas || !c) return null;
    const k = canvas.width / BOARD_WIDTH;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.setTransform(k, 0, 0, k, 0, layer === 'over' ? this.top * k : 0);
    return c;
  }
  private draw(ms: number): void {
    const under = this.context('under');
    const over = this.context('over');
    this.groundAlpha = fx.clamp(this.groundAlpha + ((this.showGround ? 1 : -1) * ms) / GROUND_MS);
    if (under && this.groundAlpha > 0) {
      const { path, mark } = this.ground;
      if (path.length > 1) fx.path(under, path, this.groundAlpha);
      if (mark) fx.brackets(under, mark[0], mark[1], this.now, this.groundAlpha);
    }
    for (const [layer, c] of [['under', under], ['over', over]] as const) {
      for (const e of [...this.effects[layer]]) {
        const t = (this.now - e.start) / e.ms;
        if (t >= 1) {
          this.effects[layer].splice(this.effects[layer].indexOf(e), 1);
          e.done();
          continue;
        }
        e.step?.(t);
        if (!c || !e.draw) continue;
        c.save();
        e.draw(c, t);
        c.restore();
      }
    }
    this.applyAll();
  }
  private applyAll(): void {
    for (const id of this.tokens.keys()) this.apply(id);
  }
  private apply(id: string): void {
    const element = this.tokens.get(id);
    const pose = this.poses.get(id);
    if (!element || !pose) return;
    const { x, y, scale, lift, alpha } = pose;
    element.setAttribute('transform', scale === 1 && lift === 0 ? `translate(${x} ${y})` : `translate(${x + 30} ${y + 58 - lift}) scale(${scale}) translate(-30 -58)`);
    element.setAttribute('opacity', `${alpha}`);
  }
}
