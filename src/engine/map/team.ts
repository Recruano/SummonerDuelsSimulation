/**
 * Reglas de todo el equipo: quién empieza el turno y cómo se cuenta la zona de
 * captura, con las Captain Skills que las cambian. Reglas y fuentes en
 * docs/mecanicas/summoner-duels.md §3 y §4.
 */
import { TEAM_SIDES, type TeamSide } from './board';
import { propertiesOf } from './effects';
import { propertiesAt } from './mobility';
import { CAPTURE_LEAD, captureZone, livingHeroes, matchUnit, type Match, type MatchState } from './state';

export interface CaptureCount {
  readonly count: Readonly<Record<TeamSide, number>>;
  /** Quien se lleva los puntos si el turno acabara ahora; null si nadie. */
  readonly side: TeamSide | null;
}

/** Héroes de cada equipo en la zona de captura; con Turmoil, el capitán cuenta como dos. */
export function captureCount(match: Match, state: MatchState): CaptureCount {
  const zone = captureZone(state);
  const inside = (side: TeamSide) =>
    livingHeroes(match, state, side)
      .filter((h) => zone.has(matchUnit(state, h.id).square!))
      .reduce((sum, h) => sum + (propertiesOf(propertiesAt(match, state, h.id), 'counts-twice').length > 0 ? 2 : 1), 0);
  const count = { blue: inside('blue'), red: inside('red') };
  const lead = count.blue - count.red;
  return { count, side: Math.abs(lead) < CAPTURE_LEAD ? null : lead > 0 ? 'blue' : 'red' };
}

/** El equipo que mueve primero siempre (Quick Draw); null si ninguno o los dos. */
export function alwaysFirst(match: Match, state: MatchState): TeamSide | null {
  // TODO(verificar): si sigue valiendo cuando el capitán ya cayó (aquí no, como las demás Captain Skills).
  const sides = TEAM_SIDES.filter((side) => livingHeroes(match, state, side).some((h) => propertiesOf(propertiesAt(match, state, h.id), 'moves-first').length > 0));
  return sides.length === 1 ? sides[0]! : null;
}

/** Quién empezará el turno siguiente: el que acabe con más acciones sin usar; si empatan, el mismo. */
export function nextFirst(match: Match, state: MatchState): TeamSide {
  const fixed = alwaysFirst(match, state);
  if (fixed) return fixed;
  const { blue, red } = state.sides;
  if (blue.actionsLeft === red.actionsLeft) return state.first;
  return blue.actionsLeft > red.actionsLeft ? 'blue' : 'red';
}
