/**
 * Pestaña Mapa: como en el juego, primero los equipos (TeamsScreen), después las
 * posiciones (PositionsScreen) y entonces el duelo (MatchScreen). Aparte, el
 * tablero libre (FreeBoard). Todo se guarda en el navegador.
 */
import { useEffect, useMemo, useState } from 'preact/hooks';
import { loadMaps } from '../../data/maps';
import { TEAM_SIDES, type TeamSide } from '../../engine';
import { HideDescriptions } from '../calculator/HideDescriptions';
import type { CalcContext, CalcRole } from '../calculator/model';
import { readStorage, writeStorage } from '../storage';
import { Lost, withoutLost } from '../teams/Lost';
import { READ_ERROR, SharedScreen } from '../teams/SharedScreen';
import type { Read, TeamContent } from '../teams/readTeam';
import type { NamedHero } from '../teams/savedHeroes';
import { dropEmptyLinks, parseLinks, type TeamLinks } from '../teams/savedTeams';
import { codeInText, hashOf, readCode } from '../teams/share';
import type { StoredLink } from '../teams/shelf';
import { useSavedHeroes, useSavedTeams } from '../teams/useShelf';
import { FreeBoard } from './FreeBoard';
import { MatchScreen } from './MatchScreen';
import { PositionsScreen } from './PositionsScreen';
import type { PlacedHeroes, PlacedTeams } from './TeamTools';
import { TeamsScreen } from './TeamsScreen';
import { useResolve } from './boardTokens';
import { MENU_ORDER, parsePreparation, repairBuilds, swapStarts, teamOf, type MapStep, type Preparation, type StartOrder } from './duel';
import { loadRun, startRun, toSaved, type MatchContext, type MatchRun } from './matchModel';
import { EMPTY_TEAM, chooseTeam, isReady, mapOf, newMapState, parseMapState, replaceUnit, restoreSlot, sameRef, setBuild, slotContent, swapInMenu, toStarts, type MapState, type ReadyState, type Slot, type SlotContent, type TeamChoice, type UnitRef } from './model';
import { t, table } from '../i18n';

const STORAGE_KEY = 'feh-pvp-sim:mapa';
const STEP_KEY = 'feh-pvp-sim:duelo';
const MATCH_KEY = 'feh-pvp-sim:partida';

/** El equipo que había en un lado antes de cargar otro o de vaciarlo. */
interface Previous {
  readonly team: TeamChoice;
  readonly link: StoredLink | null;
  readonly order: readonly number[];
  /** Lo que se hizo, en palabras. */
  readonly text: string;
}

/** Lo que había puesto antes de poner un duelo entero. */
interface PreviousDuel {
  readonly state: MapState;
  readonly links: TeamLinks;
  readonly order: StartOrder;
  readonly text: string;
}

/** Lo que había en un puesto antes de poner en él un héroe guardado. */
interface PreviousHero {
  readonly ref: UnitRef;
  readonly slot: SlotContent;
  readonly text: string;
}

/** Guarda un valor cada vez que cambia. Dice si el navegador pudo. */
function useAutosave(key: string, value: unknown): boolean {
  const [works, setWorks] = useState(true);
  useEffect(() => setWorks(writeStorage(key, value)), [value]);
  return works;
}

interface Props {
  readonly ctx: CalcContext;
  /** El código del enlace que se ha abierto. */
  readonly shared: string | null;
  /** Lleva un héroe a la calculadora. */
  readonly onCalculator: (role: CalcRole, hero: NamedHero) => void;
}

export function MapScreen({ ctx, shared, onCalculator }: Props) {
  const matchCtx = useMemo<MatchContext>(() => ({ calc: ctx, maps: { maps: loadMaps(), unitsById: ctx.game.unitsById } }), [ctx]);
  const mapCtx = matchCtx.maps;
  const [saved] = useState(() => loadRun(readStorage(MATCH_KEY), matchCtx));
  const [run, setRun] = useState<MatchRun | null>(saved?.run ?? null);
  const [first] = useState(() => repairBuilds(parseMapState(readStorage(STORAGE_KEY), mapCtx), ctx));
  const [lost, setLost] = useState(first.lost);
  const [state, setState] = useState<MapState>(first.state);
  const [allLinks, setLinks] = useState(() => parseLinks(readStorage(STORAGE_KEY)));
  const [undo, setUndo] = useState<Readonly<Record<TeamSide, Previous | null>>>({ blue: null, red: null });
  const [undoDuel, setUndoDuel] = useState<PreviousDuel | null>(null);
  const [undoHero, setUndoHero] = useState<PreviousHero | null>(null);
  const [prep, setPrep] = useState<Preparation>(() => parsePreparation(readStorage(STEP_KEY)));
  const library = useSavedTeams(ctx);
  const heroLibrary = useSavedHeroes(ctx);
  const resolve = useResolve(ctx);
  const links = dropEmptyLinks(allLinks, state);
  // Aquí y no en un efecto: el efecto puede llegar después del siguiente clic y pisar lo que puso.
  if (links !== allLinks) setLinks(links);
  const autosaved = [
    useAutosave(MATCH_KEY, useMemo(() => run && toSaved(run), [run])),
    useAutosave(STORAGE_KEY, useMemo(() => ({ ...state, links }), [state, links])),
    useAutosave(STEP_KEY, prep),
  ].every(Boolean);

  const goTo = (step: MapStep) => {
    setPrep({ ...prep, step });
    scrollTo(0, 0);
  };
  const start = (setup: ReadyState) => {
    setRun(startRun(setup, matchCtx));
    scrollTo(0, 0); // El botón está debajo del tablero; el marcador, arriba.
  };
  /** Con otro equipo u otro orden en el menú, cada uno vuelve a la casilla de su número. */
  const resetOrder = (side: TeamSide) => setPrep({ ...prep, order: { ...prep.order, [side]: MENU_ORDER[side] } });
  /** Cambia el equipo entero. El de antes queda a mano, así que deshacer también se puede deshacer. */
  const putTeam = (side: TeamSide, { team, link, order, text }: Previous, step = prep.step) => {
    setUndo({ ...undo, [side]: { team: teamOf(state, side), link: links[side], order: prep.order[side], text } });
    setUndoHero(null);
    setState(chooseTeam(state, side, team, mapCtx));
    setLinks({ ...links, [side]: link });
    setPrep({ step, order: { ...prep.order, [side]: order } });
  };
  const loadTeam = (side: TeamSide, team: Read<TeamContent> & { readonly name: string }, link: StoredLink | null, step?: MapStep) =>
    putTeam(side, { team, link, order: MENU_ORDER[side], text: t(`Placed “${team.name}”${withoutLost(team.lost)}.`, `Has puesto «${team.name}»${withoutLost(team.lost)}.`) }, step);
  /** Cambia los dos equipos, el mapa y las reglas. También se puede deshacer y rehacer. */
  const putDuel = (next: PreviousDuel) => {
    setUndoDuel({ state, links, order: prep.order, text: next.text });
    setUndo({ blue: null, red: null });
    setUndoHero(null);
    setState(next.state);
    setLinks(next.links);
    setPrep({ step: 'teams', order: next.order });
  };
  /** Cambia el héroe de un puesto. Como con los equipos, deshacer también se puede deshacer. */
  const putHero = (ref: UnitRef, slot: SlotContent, text: string) => {
    setUndoHero({ ref, slot: slotContent(state, ref), text });
    setState(restoreSlot(state, ref, slot, mapCtx));
  };
  const heroes: PlacedHeroes = {
    library: heroLibrary,
    last: undoHero?.ref ?? null,
    at: (ref) => ({
      onPut: ({ name, build, lost: gone }) => putHero(ref, { build, pair: undefined }, t(`Placed “${name}”${withoutLost(gone)}.`, `Has puesto «${name}»${withoutLost(gone)}.`)),
      undo: sameRef(undoHero?.ref ?? null, ref) ? undoHero : null,
      onUndo: () => undoHero && putHero(ref, undoHero.slot, t('Restored what was there before.', 'Ha vuelto lo de antes.')),
    }),
  };
  /** Cierra el enlace sin dejarlo en el historial: volver atrás no lo abre otra vez. */
  const closeShared = () => {
    location.replace('#mapa');
    scrollTo(0, 0);
  };
  const placed: PlacedTeams = {
    library,
    links,
    undo,
    undoDuel,
    onUndoDuel: () => undoDuel && putDuel({ ...undoDuel, text: t('Restored what was there before.', 'Ha vuelto lo de antes.') }),
    onOpen: async (text) => {
      const code = codeInText(text);
      const read = await readCode(code, ctx, mapCtx.maps);
      if (!read.ok) return READ_ERROR[read.error];
      location.hash = hashOf(code);
      scrollTo(0, 0);
      return null;
    },
    onLink: (side, link) => setLinks({ ...links, [side]: link }),
    onLoad: (side, team) => loadTeam(side, team, { id: team.id, rev: team.rev }),
    onClear: (side) => putTeam(side, { team: EMPTY_TEAM, link: null, order: MENU_ORDER[side], text: t('You emptied it.', 'Lo has vaciado.') }),
    onUndo: (side) => {
      const previous = undo[side];
      if (previous) putTeam(side, { ...previous, text: t('Restored the previous one.', 'Ha vuelto el de antes.') });
    },
  };

  const ready = isReady(state) ? state : null;
  // Sin los 10 héroes no hay posiciones que elegir.
  const step = prep.step === 'positions' && !ready ? 'teams' : prep.step;

  const notSaving = !autosaved && (
    <p class="error" role="alert">
      {t('Your browser is not saving what you do on the map: it does not allow saving on this page (some private modes) or it has run out of space. It will be lost when you close the page.', 'El navegador no está guardando lo que haces en el mapa: no deja guardar en esta página (algunos modos privados) o no le queda sitio. Al cerrarla se perderá.')}
    </p>
  );

  if (shared !== null) {
    return (
      <>
        {notSaving}
        <SharedScreen
          ctx={ctx}
          maps={mapCtx.maps}
          code={shared}
          library={library}
          heroes={heroLibrary}
          state={state}
          playing={run !== null}
          onHero={(ref, hero) => {
            heroes.at(ref).onPut(hero);
            setPrep({ ...prep, step: 'teams' });
            closeShared();
          }}
          onCalculator={onCalculator}
          onTeam={(side, team, link) => {
            loadTeam(side, team, link, 'teams');
            closeShared();
          }}
          onDuel={(duel, duelLinks) => {
            const map = mapCtx.maps.find((m) => m.id === duel.mapId) ?? mapOf(state, mapCtx);
            const { season, noSupport, teams } = duel;
            const gone = [...duel.lost, ...TEAM_SIDES.flatMap((side) => teams[side].lost)];
            putDuel({
              state: { ...newMapState<Slot>(map, teams.blue, teams.red), season, noSupport },
              links: duelLinks,
              order: MENU_ORDER,
              text: t(`Placed the duel “${teams.blue.name}” vs. “${teams.red.name}”${withoutLost(gone)}.`, `Has puesto el duelo de «${teams.blue.name}» contra «${teams.red.name}»${withoutLost(gone)}.`),
            });
            closeShared();
          }}
          onClose={closeShared}
        />
      </>
    );
  }

  return (
    <>
      <StepBar current={run ? 'duel' : step} ready={ready !== null} onGo={goTo} />
      {notSaving}
      {lost.length > 0 && (
        <div class="row lost">
          <Lost title={t('These parts of the teams you had in place are no longer valid and were removed:', 'De los equipos que tenías puestos se ha quitado lo que ya no vale:')} items={lost} />
          <button type="button" class="secondary" onClick={() => setLost([])}>
            {t('Got it', 'Entendido')}
          </button>
        </div>
      )}
      {run ? (
        <MatchScreen ctx={matchCtx} run={run} lost={saved?.lost ?? 0} onChange={setRun} onLeave={() => setRun(null)} />
      ) : step === 'positions' && ready ? (
        <PositionsScreen
          ctx={ctx}
          mapCtx={mapCtx}
          state={ready}
          order={prep.order}
          resolve={resolve}
          onSwap={(side, a, b) => setPrep({ ...prep, order: swapStarts(prep.order, side, a, b) })}
          onReset={resetOrder}
          onStart={start}
        />
      ) : step === 'board' ? (
        <FreeBoard ctx={ctx} mapCtx={mapCtx} state={state} resolve={resolve} placed={placed} heroes={heroes} onChange={setState} onStart={start} />
      ) : (
        <>
          <HideDescriptions />
          <TeamsScreen
            ctx={ctx}
            mapCtx={mapCtx}
            state={state}
            resolve={resolve}
            onBuild={(ref, build) => setState(setBuild(state, ref, build, mapCtx))}
            onRemove={(ref) => {
              setUndoHero(null);
              setState(replaceUnit(state, ref, null, mapCtx));
            }}
            placed={placed}
            heroes={heroes}
            onSwap={(side, a, b) => {
              // Lo de antes era de un puesto, y en él ya hay otro.
              setUndoHero(null);
              setState(swapInMenu(state, side, a, b));
              resetOrder(side);
            }}
            onChange={setState}
            onMap={(map) => setState(toStarts(state, map))}
            onNext={() => goTo('positions')}
          />
        </>
      )}
    </>
  );
}

const DUEL_STEPS = ['teams', 'positions', 'duel'] as const;
const STEP_NAME = table<(typeof DUEL_STEPS)[number]>(
  { teams: '1. Teams', positions: '2. Positions', duel: '3. Duel' },
  { teams: '1. Equipos', positions: '2. Posiciones', duel: '3. Duelo' },
);

/** Los tres pasos hasta el duelo y, aparte, el tablero libre. Durante un duelo solo dice dónde estás. */
function StepBar({ current, ready, onGo }: { readonly current: MapStep | 'duel'; readonly ready: boolean; readonly onGo: (step: MapStep) => void }) {
  const playing = current === 'duel';
  const closed = (id: MapStep | 'duel') => (id === 'duel' ? !playing : playing || (id === 'positions' && !ready));
  return (
    <nav class="steps" aria-label={t('Duel steps', 'Pasos del duelo')}>
      {DUEL_STEPS.map((id) => (
        <button
          key={id}
          type="button"
          class="secondary"
          aria-current={current === id ? 'step' : undefined}
          disabled={closed(id)}
          title={playing || !closed(id) ? undefined : id === 'duel' ? t('It starts when both teams are ready', 'Empieza cuando los dos equipos están listos') : t('First choose the 10 Heroes', 'Primero elige a los 10 héroes')}
          onClick={() => id !== 'duel' && onGo(id)}
        >
          {STEP_NAME[id]}
        </button>
      ))}
      <button type="button" class="secondary aside" aria-current={current === 'board' ? 'step' : undefined} disabled={playing} onClick={() => onGo('board')}>
        {t('Free board', 'Tablero libre')}
      </button>
    </nav>
  );
}
