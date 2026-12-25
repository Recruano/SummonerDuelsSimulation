/** "Mis equipos", sin DOM: la lista (ver shelf.ts) y de cuál viene cada uno de los dos que hay puestos. Se prueba en tests/ui/teams.test.ts. */
import { TEAM_SIDES, TEAM_SIZE, type TeamSide } from '../../engine';
import type { CalcContext } from '../calculator/model';
import { missingIn, type MapState, type TeamChoice } from '../map/model';
import { hasHeroes, isObj, readTeam, sameTeam, type TeamContent } from './readTeam';
import { createShelf, type Stored, type StoredLink } from './shelf';
import { t } from '../i18n';

export const teamShelf = createShelf<TeamContent, TeamChoice>({
  key: 'feh-pvp-sim:equipos',
  brokenKey: 'feh-pvp-sim:equipos-ilegibles',
  field: 'teams',
  unnamed: () => t('Unnamed team', 'Equipo sin nombre'),
  read: readTeam,
  content: ({ units, supports }) => ({ units, supports }),
  isEmpty: (team) => !hasHeroes(team),
});

export type SavedTeam = Stored<TeamContent>;

/** El nombre que se propone al guardar por primera vez. */
export function suggestedName(team: TeamChoice, ctx: CalcContext): string {
  const first = team.units.find((build) => build !== null);
  const hero = first && ctx.game.unitsById.get(first.unitId)?.name;
  return hero ? t(`${hero}’s team`, `Equipo de ${hero}`) : t('New team', 'Equipo nuevo');
}

// ── El equipo puesto en un lado ──────────────────────────────────────────

/**
 * 'none': no viene de ninguno guardado (o se borró). 'saved': está guardado tal cual.
 * 'changed': tiene cambios sin guardar. 'outdated': el guardado cambió después, desde
 * el otro lado o desde otra pestaña.
 */
export type LinkStatus = { readonly status: 'none' } | { readonly status: 'saved' | 'changed' | 'outdated'; readonly saved: SavedTeam };

export function linkStatus(link: StoredLink | null, onScreen: TeamChoice, teams: readonly SavedTeam[], ctx: CalcContext): LinkStatus {
  const saved = link && teams.find((t) => t.id === link.id);
  if (!saved) return { status: 'none' };
  if (sameTeam(saved, onScreen, ctx)) return { status: 'saved', saved };
  return { status: saved.rev === link.rev ? 'changed' : 'outdated', saved };
}

export type TeamLinks = Readonly<Record<TeamSide, StoredLink | null>>;

/** Lee de qué equipos vienen los dos que hay puestos. Se guarda junto a ellos, para que siempre cuadren. */
export function parseLinks(json: string | null): TeamLinks {
  let saved: unknown;
  try {
    saved = JSON.parse(json ?? 'null');
  } catch {
    saved = null;
  }
  const links = isObj(saved) && isObj(saved.links) ? saved.links : {};
  const of = (side: TeamSide): StoredLink | null => {
    const link = links[side];
    return isObj(link) && typeof link.id === 'string' && Number.isInteger(link.rev) ? { id: link.id, rev: link.rev as number } : null;
  };
  return { blue: of('blue'), red: of('red') };
}

/** Un lado que se queda sin héroes ya no viene de ningún equipo: lo que se ponga después es otro. */
export function dropEmptyLinks(links: TeamLinks, state: MapState): TeamLinks {
  const gone = TEAM_SIDES.filter((side) => links[side] && missingIn(state, side) === TEAM_SIZE);
  return gone.length === 0 ? links : { ...links, ...Object.fromEntries(gone.map((side) => [side, null])) };
}
