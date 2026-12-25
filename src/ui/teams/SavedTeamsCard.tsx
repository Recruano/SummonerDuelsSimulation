/** "Mis equipos": los equipos guardados, para ponerlos en un lado. */
import { useState } from 'preact/hooks';
import { TEAM_SIDES, type TeamSide } from '../../engine';
import type { CalcContext } from '../calculator/model';
import { EmptyToken, UnitToken } from '../components/UnitToken';
import { SIDE_NAME } from '../map/BoardView';
import type { PlacedTeams } from '../map/TeamTools';
import { SavedList } from './SavedList';
import { hasHeroes } from './readTeam';
import { teamShelf } from './savedTeams';
import { capital, t } from '../i18n';

interface Props {
  readonly ctx: CalcContext;
  readonly placed: PlacedTeams;
}

export function SavedTeamsCard({ ctx, placed }: Props) {
  const { library, links, undo, onUndo } = placed;
  /** El último lado que se cambió desde aquí. */
  const [changedSide, setChangedSide] = useState<TeamSide | null>(null);
  const lastUndo = changedSide && undo[changedSide];

  return (
    <SavedList
      id="saved-teams"
      title={t('My Teams', 'Mis equipos')}
      empty={t('There are none yet. Use “Save” on either team and it will appear here.', 'Aún no hay ninguno. Con «Guardar», en cualquiera de los dos equipos, aparecerá aquí.')}
      nameLabel={t('Team name', 'Nombre del equipo')}
      library={library}
      shelf={teamShelf}
      badges={(team) => TEAM_SIDES.map((side) => links[side]?.id === team.id && <span key={side} class={`badge ${side}`}>{t(`in ${SIDE_NAME[side]}`, `en ${SIDE_NAME[side]}`)}</span>)}
      body={(team) => (
        <ul class="saved-units">
          {team.units.map((build, i) => {
            const unit = build && ctx.game.unitsById.get(build.unitId);
            return (
              <li key={i}>
                {unit ? <UnitToken unit={unit} size={44} /> : <EmptyToken size={44} />}
                <span class="name">{unit ? unit.name : t('Empty', 'Vacío')}</span>
              </li>
            );
          })}
        </ul>
      )}
      targets={(team) =>
        TEAM_SIDES.map((side) => (
          <button
            key={side}
            type="button"
            class={`secondary to-side ${side}`}
            onClick={() => {
              placed.onLoad(side, team);
              setChangedSide(side);
            }}
          >
            {t(`Use as ${SIDE_NAME[side]}`, `Poner en ${SIDE_NAME[side]}`)}
          </button>
        ))
      }
      share={(team) => (hasHeroes(team) ? { kind: 'team', team: { name: team.name, units: team.units, supports: team.supports } } : null)}
      undo={changedSide && lastUndo && { text: t(`${capital(SIDE_NAME[changedSide])} team · ${lastUndo.text}`, `Equipo ${SIDE_NAME[changedSide]} · ${lastUndo.text}`), onUndo: () => onUndo(changedSide) }}
    />
  );
}
