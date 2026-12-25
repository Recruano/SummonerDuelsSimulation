/** Lo que trae un enlace: se enseña, y no cambia nada hasta que se elige qué hacer con ello. */
import { useEffect, useMemo, useState } from 'preact/hooks';
import { TEAM_SIDES, TEAM_SIZE, type MapData, type TeamSide } from '../../engine';
import { STAT_LABEL } from '../calculator/BuildFields';
import { CALC_ROLES, ROLE_NAME, type CalcContext, type CalcRole } from '../calculator/model';
import { EmptyToken } from '../components/UnitToken';
import { SIDE_NAME } from '../map/BoardView';
import { MapThumbnail } from '../map/MapGallery';
import { ELEMENT_NAME } from '../map/SeasonAndSupport';
import { refId, unitAt, type MapState, type UnitRef } from '../map/model';
import { HeroSummary } from './HeroSummary';
import { Lost } from './Lost';
import { hasHeroes } from './readTeam';
import { heroShelf, type NamedHero } from './savedHeroes';
import { teamShelf } from './savedTeams';
import { readCode, type ReadError, type ReadResult, type Received, type ReceivedDuel, type ReceivedTeam } from './share';
import type { StoredLink } from './shelf';
import { SAVE_ERROR, type SavedHeroes, type SavedTeams } from './useShelf';
import { t, table } from '../i18n';

export const READ_ERROR = table<ReadError>({
  unreadable: 'It cannot be read: it is cut off, it changed along the way or it is not from this page. Ask them to send you the whole thing again.',
  newer: 'It was made with a newer version of this page. Reload the page and open it again.',
  'no-heroes': 'None of its Heroes exist on this page.',
  unsupported: 'This browser is too old to open it. Please update it.',
}, {
  unreadable: 'No se puede leer: está cortado, ha cambiado por el camino o no es de esta página. Pide que te lo manden otra vez entero.',
  newer: 'Se hizo con una versión más nueva de esta página. Recárgala y vuelve a abrirlo.',
  'no-heroes': 'Ninguno de sus héroes existe en esta página.',
  unsupported: 'Este navegador es demasiado antiguo para abrirlo. Actualízalo.',
});

const TITLE = table<Received['kind']>(
  { team: 'A shared team', hero: 'A shared Hero', duel: 'A shared duel' },
  { team: 'Un equipo compartido', hero: 'Un héroe compartido', duel: 'Un duelo compartido' },
);

interface Props {
  readonly ctx: CalcContext;
  readonly maps: readonly MapData[];
  readonly code: string;
  readonly library: SavedTeams;
  readonly heroes: SavedHeroes;
  /** Los dos equipos que hay puestos. */
  readonly state: MapState;
  /** Hay un duelo empezado: sigue con sus equipos. */
  readonly playing: boolean;
  readonly onTeam: (side: TeamSide, team: ReceivedTeam, link: StoredLink | null) => void;
  readonly onHero: (ref: UnitRef, hero: NamedHero) => void;
  readonly onCalculator: (role: CalcRole, hero: NamedHero) => void;
  readonly onDuel: (duel: ReceivedDuel, links: Readonly<Record<TeamSide, StoredLink | null>>) => void;
  readonly onClose: () => void;
}

export function SharedScreen({ ctx, maps, code, library, heroes, state, playing, onTeam, onHero, onCalculator, onDuel, onClose }: Props) {
  const [read, setRead] = useState<ReadResult | null>(null);
  useEffect(() => {
    let current = true;
    setRead(null);
    readCode(code, ctx, maps).then((result) => current && setRead(result));
    return () => {
      current = false;
    };
  }, [code, ctx, maps]);

  const linkOf = (team: ReceivedTeam): StoredLink | null => {
    const same = teamShelf.findSame(library.items, team);
    return same ? { id: same.id, rev: same.rev } : null;
  };
  const received = read?.ok ? read.value : null;
  const teamCard = (team: ReceivedTeam, id: string) => <SharedTeam id={id} team={team} ctx={ctx} library={library} onPut={(side) => onTeam(side, team, linkOf(team))} />;

  return (
    <div class="shared-screen">
      <h2>{received ? TITLE[received.kind] : t('A shared link', 'Un enlace compartido')}</h2>
      {!read && <p class="muted">{t('Reading the link…', 'Leyendo el enlace…')}</p>}
      {read && !read.ok && (
        <p class="error" role="alert">
          {t(`${READ_ERROR[read.error]} Nothing you had has changed.`, `${READ_ERROR[read.error]} No ha cambiado nada de lo que tenías.`)}
        </p>
      )}
      {received && (
        <p class="muted">
          {t(<>Nothing changes until you choose.{playing ? ' You have a duel in progress: it will stay as it is, and you will see what you place here under “1. Teams” when you leave it.' : ''}</>, <>No cambia nada hasta que elijas.
          {playing && ' Tienes un duelo a medias: seguirá igual, y lo que pongas aquí lo verás en «1. Equipos» cuando salgas de él.'}</>)}
        </p>
      )}
      {received?.kind === 'team' && teamCard(received.team, 'shared-team')}
      {received?.kind === 'hero' && <SharedHero hero={received.hero} ctx={ctx} library={heroes} state={state} onTeam={(ref) => onHero(ref, received.hero)} onCalculator={(role) => onCalculator(role, received.hero)} />}
      {received?.kind === 'duel' && (
        <>
          <DuelCard duel={received} maps={maps} onPut={() => onDuel(received, { blue: linkOf(received.teams.blue), red: linkOf(received.teams.red) })} />
          {TEAM_SIDES.map((side) => (
            <div key={side} class={`team ${side}`}>
              {teamCard(received.teams[side], `shared-${side}`)}
            </div>
          ))}
        </>
      )}
      {read && (
        <button type="button" class="secondary" onClick={onClose}>
          {read.ok ? t('Close without using anything', 'Cerrar sin poner nada') : t('Back to the map', 'Volver al mapa')}
        </button>
      )}
    </div>
  );
}

function DuelCard({ duel, maps, onPut }: { readonly duel: ReceivedDuel; readonly maps: readonly MapData[]; readonly onPut: () => void }) {
  const map = maps.find((m) => m.id === duel.mapId);
  return (
    <section class="card" aria-label={t('The duel', 'El duelo')}>
      <div class="shared-duel">
        {map && <MapThumbnail map={map} />}
        <div>
          <p>
            {t(<>Map: <strong>{map ? map.name : 'the one you have in place'}</strong><br />Season: {duel.season.map((e) => ELEMENT_NAME[e]).join(' and ') || 'none'}<br />{duel.noSupport ? 'With' : 'Without'} “Lv.40, No Support”</>, <>Mapa: <strong>{map ? map.name : 'el que tienes puesto'}</strong>
            <br />
            Temporada: {duel.season.map((e) => ELEMENT_NAME[e]).join(' y ') || 'ninguna'}
            <br />
            {duel.noSupport ? 'Con' : 'Sin'} «Lv.40, No Support»</>)}
          </p>
          <button type="button" onClick={onPut}>
            {t('Use the whole duel', 'Poner el duelo entero')}
          </button>
          <p class="small muted">{t('It replaces both teams, the map and the rules you have in place. You can undo it. You can also take just one of the teams.', 'Cambia los dos equipos, el mapa y las reglas que tienes puestos. Se puede deshacer. También puedes coger solo uno de los equipos.')}</p>
        </div>
      </div>
      {duel.lost.length > 0 && <Lost title={t('These parts of the duel are no longer valid and were removed:', 'Del duelo se ha quitado lo que ya no vale:')} items={duel.lost} />}
    </section>
  );
}

interface SharedTeamProps {
  readonly id: string;
  readonly team: ReceivedTeam;
  readonly ctx: CalcContext;
  readonly library: SavedTeams;
  readonly onPut: (side: TeamSide) => void;
}

function SharedTeam({ id, team, ctx, library, onPut }: SharedTeamProps) {
  const [problem, setProblem] = useState<string | null>(null);
  const same = useMemo(() => teamShelf.findSame(library.items, team), [library.items, team]);
  const nameAt = (index: number) => ctx.game.unitsById.get(team.units[index]!.unitId)!.name;
  const save = () => {
    const outcome = library.change((entries) => teamShelf.add(entries, team.name, team, ctx));
    setProblem(outcome.ok ? null : SAVE_ERROR[outcome.error]);
  };
  return (
    <section class="card" aria-labelledby={id}>
      <h3 id={id}>{team.name}</h3>
      {hasHeroes(team) && (
        <div class="row">
          {same ? (
            <span role="status">{t(`It is in “My Teams”, as “${same.name}”.`, `Está en «Mis equipos», como «${same.name}».`)}</span>
          ) : (
            <button type="button" onClick={save}>
              {t('Save to “My Teams”', 'Guardar en «Mis equipos»')}
            </button>
          )}
          {TEAM_SIDES.map((side) => (
            <button key={side} type="button" class={`secondary to-side ${side}`} onClick={() => onPut(side)}>
              {t(`Use as ${SIDE_NAME[side]}`, `Poner en ${SIDE_NAME[side]}`)}
            </button>
          ))}
        </div>
      )}
      {problem && (
        <p class="error" role="alert">
          {problem}
        </p>
      )}
      {team.lost.length > 0 && <Lost title={t('These parts are no longer valid and were removed:', 'Se ha quitado lo que ya no vale:')} items={team.lost} />}
      <ol class="shared-units">
        {team.units.map((build, i) => (
          <li key={i}>{build ? <HeroSummary build={build} isCaptain={i === 0} ctx={ctx} /> : <EmptyUnit />}</li>
        ))}
      </ol>
      {team.supports.map(({ heroes: [a, b], rank, bouquet }) => (
        <p key={a} class="small">
          {t(<>Ally Support {rank}: {nameAt(a)} and {nameAt(b)}{bouquet ? ` (${bouquet.map((stat) => STAT_LABEL[stat]).join(' and ')} +2)` : ''}</>, <>Ally Support {rank}: {nameAt(a)} y {nameAt(b)}
          {bouquet && ` (${bouquet.map((stat) => STAT_LABEL[stat]).join(' y ')} +2)`}</>)}
        </p>
      ))}
    </section>
  );
}

const EmptyUnit = () => (
  <div class="hero-name muted">
    <EmptyToken size={44} />
    <span>{t('Empty', 'Vacío')}</span>
  </div>
);

const ALL_SLOTS: readonly UnitRef[] = TEAM_SIDES.flatMap((side) => Array.from({ length: TEAM_SIZE }, (_, index) => ({ side, index })));

interface SharedHeroProps {
  readonly hero: NamedHero;
  readonly ctx: CalcContext;
  readonly library: SavedHeroes;
  readonly state: MapState;
  readonly onTeam: (ref: UnitRef) => void;
  readonly onCalculator: (role: CalcRole) => void;
}

function SharedHero({ hero, ctx, library, state, onTeam, onCalculator }: SharedHeroProps) {
  const [problem, setProblem] = useState<string | null>(null);
  // De entrada, un puesto vacío: así no se cambia a nadie.
  const [slot, setSlot] = useState<UnitRef>(() => ALL_SLOTS.find((ref) => !unitAt(state, ref).build) ?? ALL_SLOTS[0]!);
  const same = heroShelf.findSame(library.items, hero);
  const nameAt = (ref: UnitRef) => {
    const { build } = unitAt(state, ref);
    return build ? ctx.game.unitsById.get(build.unitId)!.name : t('empty', 'vacío');
  };
  const save = () => {
    const outcome = library.change((entries) => heroShelf.add(entries, hero.name, hero, ctx));
    setProblem(outcome.ok ? null : SAVE_ERROR[outcome.error]);
  };
  return (
    <section class="card" aria-labelledby="shared-hero">
      <h3 id="shared-hero">{hero.name}</h3>
      <div class="row">
        {same ? (
          <span role="status">{t(`It is in “My Heroes”, as “${same.name}”.`, `Está en «Mis héroes», como «${same.name}».`)}</span>
        ) : (
          <button type="button" onClick={save}>
            {t('Save to “My Heroes”', 'Guardar en «Mis héroes»')}
          </button>
        )}
      </div>
      <div class="row">
        <label class="field" for="shared-hero-slot">
          <span>{t('In a team', 'En un equipo')}</span>
          <select id="shared-hero-slot" value={refId(slot)} onChange={(e) => setSlot(ALL_SLOTS.find((ref) => refId(ref) === (e.target as HTMLSelectElement).value)!)}>
            {ALL_SLOTS.map((ref) => (
              <option key={refId(ref)} value={refId(ref)}>
                {SIDE_NAME[ref.side]} {ref.index + 1}: {nameAt(ref)}
              </option>
            ))}
          </select>
        </label>
        <button type="button" class={`secondary to-side ${slot.side}`} onClick={() => onTeam(slot)}>
          {t(`Use as ${SIDE_NAME[slot.side]} ${slot.index + 1}`, `Poner en ${SIDE_NAME[slot.side]} ${slot.index + 1}`)}
        </button>
      </div>
      <div class="row">
        <span class="row-label">{t('In the calculator', 'En la calculadora')}</span>
        {CALC_ROLES.map((role) => (
          <button key={role} type="button" class="secondary" onClick={() => onCalculator(role)}>
            {t(`Use as ${ROLE_NAME[role].toLowerCase()}`, `Poner en ${ROLE_NAME[role].toLowerCase()}`)}
          </button>
        ))}
      </div>
      {problem && (
        <p class="error" role="alert">
          {problem}
        </p>
      )}
      {hero.lost.length > 0 && <Lost title={t('These parts are no longer valid and were removed:', 'Se ha quitado lo que ya no vale:')} items={hero.lost} />}
      <div class="shared-hero">
        <HeroSummary build={hero.build} ctx={ctx} />
      </div>
    </section>
  );
}
