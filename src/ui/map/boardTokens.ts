/** Fichas del tablero fuera de la partida, con los HP de cada build. */
import { useMemo } from 'preact/hooks';
import { TEAM_SIDES, type UnitBuild } from '../../engine';
import { resolveSide, sideFromBuild, type CalcContext, type ResolvedSide } from '../calculator/model';
import { errorText } from '../engineText';
import type { BoardToken } from './BoardView';
import { duelTeams, refId, type MapContext, type MapState } from './model';

/** Una build con sus stats y skills, o el error que lo impide. */
export type Resolve = (build: UnitBuild, isCaptain: boolean) => ResolvedSide | string;

/** Una build no cambia al mover ni al elegir: se resuelve una sola vez. */
export function useResolve(ctx: CalcContext): Resolve {
  return useMemo(() => {
    const known = { captain: new WeakMap<UnitBuild, ResolvedSide | string>(), other: new WeakMap<UnitBuild, ResolvedSide | string>() };
    return (build, isCaptain) => {
      const cache = isCaptain ? known.captain : known.other;
      let resolved = cache.get(build);
      if (resolved === undefined) {
        try {
          resolved = resolveSide(sideFromBuild(build, isCaptain), ctx);
        } catch (e) {
          resolved = errorText(e);
        }
        cache.set(build, resolved);
      }
      return resolved;
    };
  }, [ctx]);
}

export function placedTokens(state: MapState, ctx: MapContext, resolve: Resolve): BoardToken[] {
  const builds = duelTeams(state, ctx);
  return TEAM_SIDES.flatMap((side) =>
    state.teams[side].flatMap(({ square }, index) => {
      const build = builds[side][index];
      if (!build) return [];
      const resolved = resolve(build, index === 0);
      const hp = typeof resolved === 'string' ? 0 : resolved.visible.hp;
      return [{ key: refId({ side, index }), side, square, unit: ctx.unitsById.get(build.unitId)!, hp, maxHp: Math.max(1, hp), isCaptain: index === 0 }];
    }),
  );
}
