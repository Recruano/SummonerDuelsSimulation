/** Tablero libre: poner a los dos equipos en cualquier casilla y ver hasta dónde llega cada uno. */
import { useMemo, useRef, useState } from 'preact/hooks';
import {
  TEAM_SIDES,
  attackSquares,
  dangerArea,
  moveSquares,
  movementOf,
  weaponRange,
  type Square,
} from '../../engine';
import type { CalcContext } from '../calculator/model';
import { ConfirmButton } from '../components/ConfirmButton';
import { SearchSelect } from '../components/SearchSelect';
import { UnitPicker } from '../components/UnitPicker';
import { moveName } from '../components/icons';
import { unitSearchOptions } from '../components/unitOptions';
import { HeroTools } from '../teams/HeroTools';
import { BoardView, SIDE_NAME } from './BoardView';
import { MapGallery } from './MapGallery';
import { TeamTools, type PlacedHeroes, type PlacedTeams } from './TeamTools';
import { placedTokens, type Resolve } from './boardTokens';
import {
  boardOf,
  boardUnits,
  emptyMapState,
  isReady,
  mapOf,
  moveUnit,
  occupant,
  placeUnit,
  plainBuild,
  refId,
  replaceUnit,
  sameRef,
  setMovement,
  toStarts,
  unitAt,
  type ManualMovement,
  type MapContext,
  type MapState,
  type ReadyState,
  type UnitRef,
} from './model';
import { OverlayCard, Terrains, useOverlays } from './overlays';
import { capital, t } from '../i18n';

interface Props {
  readonly ctx: CalcContext;
  readonly mapCtx: MapContext;
  readonly state: MapState;
  readonly resolve: Resolve;
  readonly onChange: (state: MapState) => void;
  readonly placed: PlacedTeams;
  readonly heroes: PlacedHeroes;
  readonly onStart: (state: ReadyState) => void;
}

const NO_SQUARES: ReadonlySet<Square> = new Set();

export function FreeBoard({ ctx, mapCtx, state, resolve, placed, heroes, onChange: setState, onStart }: Props) {
  const [selected, setSelected] = useState<UnitRef | null>(null);
  const [placing, setPlacing] = useState(false);
  const [shown, toggle] = useOverlays();
  const boardRef = useRef<HTMLDivElement>(null);

  const map = mapOf(state, mapCtx);
  const board = boardOf(map);
  const units = useMemo(() => boardUnits(state, mapCtx), [state, mapCtx]);
  const unitOptions = useMemo(() => unitSearchOptions(ctx.game.units), [ctx]);
  const active = selected ? units.find((u) => u.id === refId(selected)) : undefined;
  const move = active && !placing ? moveSquares(board, active, units) : NO_SQUARES;
  // Como en el juego, las casillas de los aliados no salen en rojo.
  const allySquares = new Set(units.filter((u) => u.side === active?.side).map((u) => u.square));
  const attack =
    active && !placing ? new Set([...attackSquares(board, move, active.range)].filter((s) => !allySquares.has(s))) : NO_SQUARES;
  const danger = {
    ...(shown.has('blueDanger') ? { blue: dangerArea(board, units, 'blue') } : {}),
    ...(shown.has('redDanger') ? { red: dangerArea(board, units, 'red') } : {}),
  };

  const select = (ref: UnitRef | null) => {
    setSelected(sameRef(ref, selected) ? null : ref);
    if (!ref || sameRef(ref, selected)) setPlacing(false);
  };

  const onSquare = (square: Square) => {
    const other = occupant(state, square);
    if (selected && active && placing) {
      setState(placeUnit(state, selected, square, mapCtx));
      setPlacing(false);
    } else if (other) select(other);
    else if (selected && active) {
      const next = moveUnit(state, selected, square, mapCtx);
      setState(next);
      if (next === state) setSelected(null);
    }
  };

  const current = selected && unitAt(state, selected);
  const currentUnit = current?.build && ctx.game.unitsById.get(current.build.unitId)!;
  const change = (movement: Partial<ManualMovement>) => {
    if (selected && current) setState(setMovement(state, selected, { ...current.movement, ...movement }));
  };

  return (
    <div class="map-screen">
      <div class="map-board" ref={boardRef}>
        <h2>
          {map.name} <span class="small muted">{map.wikiId}</span>
        </h2>
        <BoardView
          map={map}
          board={board}
          tokens={placedTokens(state, mapCtx, resolve)}
          selected={selected && refId(selected)}
          move={move}
          attack={attack}
          danger={danger}
          showCapture={shown.has('capture')}
          showStarts={shown.has('starts')}
          showCoordinates={shown.has('coordinates')}
          onSquare={onSquare}
          onCancel={() => {
            setSelected(null);
            setPlacing(false);
          }}
        />
        <div class="row">
          <button type="button" disabled={!isReady(state)} onClick={() => isReady(state) && onStart(state)}>
            {t('Start match', 'Empezar partida')}
          </button>
          <span class="small muted">
            {isReady(state) ? t('With both teams where they are now, skipping the positions.', 'Con los dos equipos donde están ahora, sin pasar por las posiciones.') : t('Each team needs its 5 Heroes.', 'Hacen falta los 5 héroes de cada equipo.')}
          </span>
        </div>
        <Terrains />
      </div>

      <div class="map-panel">
        <section class="card" aria-labelledby="map-unit">
          <h2 id="map-unit">{t('Selected unit', 'Unidad elegida')}</h2>
          {selected && current && !current.build ? (
            <>
              <p class="muted">
                {t(`${capital(SIDE_NAME[selected.side])} team, slot ${selected.index + 1}, with no Hero.`, `Puesto ${selected.index + 1} del equipo ${SIDE_NAME[selected.side]}, sin héroe.`)}
              </p>
              <UnitPicker key={refId(selected)} id="map-hero-new" options={unitOptions} onPick={(id) => setState(replaceUnit(state, selected, plainBuild(id), mapCtx))} />
            </>
          ) : !selected || !current?.build || !currentUnit || !active ? (
            <p class="muted">{t('None. Tap a unit: in blue, where it can go; in red, what it can attack.', 'Ninguna. Toca una ficha: en azul, adónde llega; en rojo, lo que puede atacar.')}</p>
          ) : (
            <>
              <p>
                <strong>
                  {currentUnit.name}: {currentUnit.title}
                </strong>{' '}
                <span class="muted">
                  {t(`(${SIDE_NAME[selected.side]} team, on ${current.square})`, `(equipo ${SIDE_NAME[selected.side]}, en ${current.square})`)}
                </span>
                <br />
                {moveName(currentUnit.moveType)}{t(' · movement ', ' · movimiento ')}{movementOf(currentUnit.moveType, current.movement)}{t(' · range ', ' · alcance ')}{weaponRange(currentUnit.weaponType)}
              </p>
              <div class="row">
                <label class="field" for="map-bonus">
                  <span>{t('Extra movement', 'Movimiento de más')}</span>
                  <select
                    id="map-bonus"
                    value={String(current.movement.bonus)}
                    onChange={(e) => change({ bonus: Number((e.target as HTMLSelectElement).value) as ManualMovement['bonus'] })}
                  >
                    <option value="0">{t('None', 'Ninguno')}</option>
                    <option value="1">+1 (Mobility Increased)</option>
                    <option value="2">+2 (Gallop)</option>
                  </select>
                </label>
                <label class="check">
                  <input type="checkbox" checked={current.movement.gravity} onChange={() => change({ gravity: !current.movement.gravity })} />
                  Gravity
                </label>
                <label class="check">
                  <input type="checkbox" checked={current.movement.pass} onChange={() => change({ pass: !current.movement.pass })} />
                  Pass
                </label>
              </div>
              <p class="small muted">{t('There are no turns or skills on the free board, so you set this by hand. In the duel, skills and statuses take care of it.', 'En el tablero libre no hay turnos ni skills, así que esto se elige a mano. En el duelo lo ponen las skills y los estados.')}</p>
              <div class="row">
                <button type="button" class={placing ? '' : 'secondary'} aria-pressed={placing} onClick={() => setPlacing(!placing)}>
                  {placing ? t('Tap the space to place it on…', 'Toca la casilla donde ponerla…') : t('Place on any space', 'Colocar en cualquier casilla')}
                </button>
              </div>
              <div class="row">
                <label class="field wide" for="map-hero">
                  <span>{t('Change Hero', 'Cambiar de héroe')}</span>
                  <SearchSelect
                    id="map-hero"
                    options={unitOptions}
                    value={current.build.unitId}
                    onChange={(id) => id && id !== current.build?.unitId && setState(replaceUnit(state, selected, plainBuild(id), mapCtx))}
                  />
                </label>
              </div>
            </>
          )}
          {selected && <HeroTools key={`${refId(selected)}-hero`} id="map-hero-saved" ctx={ctx} library={heroes.library} build={current?.build ?? null} place={heroes.at(selected)} />}
        </section>

        <section class="card" aria-labelledby="map-teams">
          <h2 id="map-teams">{t('Teams', 'Equipos')}</h2>
          {TEAM_SIDES.map((side) => (
            <div key={side} class={`team ${side}`}>
              <TeamTools side={side} state={state} ctx={ctx} placed={placed} />
              <div class="team-units">
                {state.teams[side].map((u, index) => {
                  const ref = { side, index };
                  return (
                    <button key={index} type="button" class="secondary" aria-pressed={sameRef(ref, selected)} onClick={() => select(ref)}>
                      {index === 0 ? '♛ ' : ''}
                      {u.build ? mapCtx.unitsById.get(u.build.unitId)?.name : t(`Choose (${index + 1})`, `Elegir (${index + 1})`)}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <div class="row">
            <button type="button" onClick={() => setState(toStarts(state, map))}>
              {t('Back to the starting spaces', 'Volver a las salidas')}
            </button>
            <ConfirmButton
              label={t('Start over', 'Empezar de nuevo')}
              question={t('Are you sure? Unsaved builds will be lost', '¿Seguro? Se pierden las builds sin guardar')}
              onConfirm={() => {
                setSelected(null);
                setPlacing(false);
                setState(emptyMapState(mapCtx));
              }}
            />
          </div>
        </section>

        <OverlayCard shown={shown} toggle={toggle} />
      </div>

      <MapGallery
        maps={mapCtx.maps}
        current={map}
        onChoose={(m) => {
          setSelected(null);
          setPlacing(false);
          setState(toStarts(state, m));
          boardRef.current?.scrollIntoView();
        }}
      />
    </div>
  );
}
