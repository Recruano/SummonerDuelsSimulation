/**
 * El camino hasta el duelo, sin DOM (se prueba en tests/ui/duel.test.ts):
 * primero los equipos, después las posiciones y entonces empieza. Como en el
 * juego, cada héroe sale en la casilla de su puesto en el menú, y antes del
 * primer turno solo se cambia de sitio entre las 5 casillas de su equipo.
 */
import { TEAM_SIDES, TEAM_SIZE, type TeamSide } from '../../engine';
import type { CalcContext } from '../calculator/model';
import { readBuild } from '../teams/readTeam';
import { NORMAL_MOVEMENT, mapOf, type MapContext, type MapState, type MapUnit, type Slot, type TeamChoice } from './model';

/** 'board' es el tablero libre, aparte de los pasos del duelo. */
export const MAP_STEPS = ['teams', 'positions', 'board'] as const;
export type MapStep = (typeof MAP_STEPS)[number];

/** En qué salida (0 a 4) empieza cada héroe, por orden del menú. Vale para cualquier mapa. */
export type StartOrder = Readonly<Record<TeamSide, readonly number[]>>;

const inOrder: readonly number[] = Array.from({ length: TEAM_SIZE }, (_, i) => i);
export const MENU_ORDER: StartOrder = { blue: inOrder, red: inOrder };

/** Lo que se guarda aparte de los equipos. */
export interface Preparation {
  readonly step: MapStep;
  readonly order: StartOrder;
}

/** Dos héroes del mismo equipo se cambian el sitio. */
export function swapStarts(order: StartOrder, side: TeamSide, a: number, b: number): StartOrder {
  const next = [...order[side]];
  [next[a], next[b]] = [next[b]!, next[a]!];
  return { ...order, [side]: next };
}

/**
 * Los dos equipos en sus salidas, listos para empezar. No toca el tablero libre:
 * ni sus casillas ni el movimiento puesto a mano pasan al duelo.
 */
export function duelSetup<B extends Slot>(state: MapState<B>, order: StartOrder, ctx: MapContext): MapState<B> {
  const map = mapOf(state, ctx);
  const deploy = (side: TeamSide): MapUnit<B>[] =>
    state.teams[side].map(({ build }, i) => ({ build, square: map[side][order[side][i]!]!, movement: NORMAL_MOVEMENT }));
  return { ...state, mapId: map.id, teams: { blue: deploy('blue'), red: deploy('red') } };
}

/** El equipo de ese lado, para poder recuperarlo. */
export const teamOf = <B extends Slot>(state: MapState<B>, side: TeamSide): TeamChoice<B> => ({ units: state.teams[side].map((u) => u.build), supports: state.supports[side] });

/**
 * Arregla lo guardado cuando los datos cambiaron: una build que ya no se entiende
 * pierde solo lo que no vale (`lost` dice qué), y las demás se quedan igual.
 */
export function repairBuilds(state: MapState, ctx: CalcContext): { readonly state: MapState; readonly lost: readonly string[] } {
  const allLost: string[] = [];
  const repair = (unit: MapUnit): MapUnit => {
    const { build, lost } = readBuild(unit.build, ctx);
    allLost.push(...lost);
    return lost.length === 0 ? unit : { ...unit, build };
  };
  return { state: { ...state, teams: { blue: state.teams.blue.map(repair), red: state.teams.red.map(repair) } }, lost: allLost };
}

/** Lee el paso y las posiciones guardadas; lo que no valga, desde el principio. */
export function parsePreparation(json: string | null): Preparation {
  let saved: unknown;
  try {
    saved = JSON.parse(json ?? 'null');
  } catch {
    saved = null;
  }
  const { step, order } = (typeof saved === 'object' && saved !== null ? saved : {}) as Partial<Preparation>;
  const valid = TEAM_SIDES.every((side) => {
    const list: unknown = order?.[side];
    return Array.isArray(list) && list.length === TEAM_SIZE && inOrder.every((i) => list.includes(i));
  });
  return { step: MAP_STEPS.find((s) => s === step) ?? 'teams', order: valid ? order! : MENU_ORDER };
}
