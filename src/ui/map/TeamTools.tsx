/** El nombre de un equipo y sus botones: guardarlo en "Mis equipos", cargar otro y vaciarlo. Cargar y vaciar se pueden deshacer. */
import { useState } from 'preact/hooks';
import { TEAM_SIZE, type TeamSide } from '../../engine';
import type { CalcContext } from '../calculator/model';
import type { HeroPlace } from '../teams/HeroTools';
import { NameForm } from '../teams/NameForm';
import { SharePanel } from '../teams/SharePanel';
import { linkStatus, suggestedName, teamShelf, type LinkStatus, type SavedTeam, type TeamLinks } from '../teams/savedTeams';
import type { Outcome, Saved, StoredLink } from '../teams/shelf';
import { SAVE_ERROR, type SavedHeroes, type SavedTeams } from '../teams/useShelf';
import { SIDE_NAME } from './BoardView';
import { teamOf } from './duel';
import { missingIn, type MapState, type UnitRef } from './model';
import { capital, t, table } from '../i18n';

/** Los equipos guardados y su relación con los dos que hay puestos (lo lleva MapScreen). */
export interface PlacedTeams {
  readonly library: SavedTeams;
  readonly links: TeamLinks;
  readonly onLink: (side: TeamSide, link: StoredLink) => void;
  readonly onLoad: (side: TeamSide, team: SavedTeam) => void;
  readonly onClear: (side: TeamSide) => void;
  /** Lo último que cambió un equipo entero, en palabras; `onUndo` vuelve al de antes. */
  readonly undo: Readonly<Record<TeamSide, { readonly text: string } | null>>;
  readonly onUndo: (side: TeamSide) => void;
  /** Lo mismo, de los dos equipos, el mapa y las reglas a la vez. */
  readonly undoDuel: { readonly text: string } | null;
  readonly onUndoDuel: () => void;
  /** Abre un enlace o un código pegado. Si no se puede leer, dice por qué. */
  readonly onOpen: (text: string) => Promise<string | null>;
}

/** Los héroes guardados y los puestos donde se pueden poner. */
export interface PlacedHeroes {
  readonly library: SavedHeroes;
  readonly at: (ref: UnitRef) => HeroPlace;
  /** El último puesto en el que se puso uno. */
  readonly last: UnitRef | null;
}

interface Props {
  readonly side: TeamSide;
  readonly state: MapState;
  readonly ctx: CalcContext;
  readonly placed: PlacedTeams;
}

/** Un equipo que no está guardado no lleva texto. */
const STATUS = table<Exclude<LinkStatus['status'], 'none'>>({
  saved: 'saved',
  changed: 'with unsaved changes',
  outdated: 'the saved one was changed afterwards',
}, {
  saved: 'guardado',
  changed: 'con cambios sin guardar',
  outdated: 'el guardado se cambió después',
});

export function TeamTools({ side, state, ctx, placed }: Props) {
  const { library, links, undo } = placed;
  const { items: teams, change } = library;
  const [open, setOpen] = useState<'name' | 'load' | 'share' | null>(null);
  const [message, setMessage] = useState<{ readonly text: string; readonly isError: boolean } | null>(null);
  const team = teamOf(state, side);
  const isEmpty = missingIn(state, side) === TEAM_SIZE;
  const link = links[side];
  const current = linkStatus(link, team, teams, ctx);
  const linked = current.status === 'none' ? null : current.saved;

  const show = (panel: typeof open) => {
    setOpen(panel);
    setMessage(null);
  };
  const saved = <T extends Saved>(outcome: Outcome<T>, text: (value: T) => string | null) => {
    if (outcome.ok) placed.onLink(side, outcome.value.link);
    const said = outcome.ok ? text(outcome.value) : SAVE_ERROR[outcome.error];
    setMessage(said ? { text: said, isError: !outcome.ok } : null);
    // Si no se pudo guardar, el nombre escrito se queda para volver a intentarlo.
    if (outcome.ok) setOpen(null);
  };

  return (
    <div class="team-tools">
      <div class="row">
        <strong>{t(`${capital(SIDE_NAME[side])} team`, `Equipo ${SIDE_NAME[side]}`)}</strong>
        {!isEmpty && current.status !== 'none' && (
          <span class="small muted">
            {t(`“${current.saved.name}”, `, `«${current.saved.name}», `)}
            {STATUS[current.status]}
          </span>
        )}
      </div>
      <div class="row">
        {current.status === 'changed' && (
          <button
            type="button"
            onClick={() =>
              saved(
                change((entries) => teamShelf.saveChanges(entries, { ...link!, name: current.saved.name }, team, ctx)),
                ({ aside, name }) => (aside ? t(`“${current.saved.name}” had been changed in another tab: your version is saved separately, as “${name}”.`, `«${current.saved.name}» se había cambiado desde otra pestaña: lo tuyo está guardado aparte, como «${name}».`) : null),
              )
            }
          >
            {t('Save changes', 'Guardar cambios')}
          </button>
        )}
        {!isEmpty && current.status !== 'saved' && (
          <button type="button" class="secondary" aria-expanded={open === 'name'} onClick={() => show(open === 'name' ? null : 'name')}>
            {linked ? t('Save as another', 'Guardar como otro') : t('Save', 'Guardar')}
          </button>
        )}
        {teams.length > 0 && (
          <button type="button" class="secondary" aria-expanded={open === 'load'} onClick={() => show(open === 'load' ? null : 'load')}>
            {t('Load', 'Cargar')}
          </button>
        )}
        {!isEmpty && (
          <button type="button" class="secondary" aria-expanded={open === 'share'} onClick={() => show(open === 'share' ? null : 'share')}>
            {t('Share', 'Compartir')}
          </button>
        )}
        {!isEmpty && (
          <button
            type="button"
            class="secondary"
            onClick={() => {
              show(null);
              placed.onClear(side);
            }}
          >
            {t('Empty', 'Vaciar')}
          </button>
        )}
      </div>
      {open === 'name' && !isEmpty && (
        <NameForm
          id={`${side}-team-name`}
          label={t('Team name', 'Nombre del equipo')}
          initial={teamShelf.freeName(linked?.name ?? suggestedName(team, ctx), teams.map((t) => t.name))}
          onSave={(name) => saved(change((entries) => teamShelf.add(entries, name, team, ctx)), () => null)}
          onCancel={() => show(null)}
        />
      )}
      {open === 'load' && teams.length > 0 && (
        <ul class="load-list" aria-label={t(`Load into the ${SIDE_NAME[side]} team`, `Cargar en el equipo ${SIDE_NAME[side]}`)}>
          {teams.map((saved) => (
            <li key={saved.id}>
              <button
                type="button"
                class="secondary"
                onClick={() => {
                  show(null);
                  placed.onLoad(side, saved);
                }}
              >
                <strong>{saved.name}</strong>
                <span class="small muted">{saved.units.map((b) => (b ? ctx.game.unitsById.get(b.unitId)!.name : t('empty', 'vacío'))).join(', ')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open === 'share' && !isEmpty && <SharePanel id={`${side}-share`} share={{ kind: 'team', team: { ...team, name: linked?.name ?? '' } }} />}
      {undo[side] && (
        <p class="small muted" role="status">
          {undo[side].text}{' '}
          <button type="button" class="link" onClick={() => placed.onUndo(side)}>
            {t('Undo', 'Deshacer')}
          </button>
        </p>
      )}
      {message && (
        <p class={message.isError ? 'small error' : 'small'} role={message.isError ? 'alert' : 'status'}>
          {message.text}
        </p>
      )}
    </div>
  );
}
