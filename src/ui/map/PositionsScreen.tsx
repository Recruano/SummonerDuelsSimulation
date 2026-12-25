/**
 * Segunda pantalla del duelo: como en el juego, antes del primer turno cada equipo cambia
 * de sitio a sus héroes entre sus 5 casillas. Empieza cuando los dos están listos.
 */
import { useMemo, useState } from 'preact/hooks';
import { TEAM_SIDES, attackSquares, dangerArea, moveSquares, type Square, type TeamSide } from '../../engine';
import type { CalcContext } from '../calculator/model';
import { BoardView, SIDE_NAME } from './BoardView';
import { placedTokens, type Resolve } from './boardTokens';
import { MENU_ORDER, duelSetup, type StartOrder } from './duel';
import { boardOf, boardUnits, mapOf, occupant, refId, sameRef, type MapContext, type ReadyState, type UnitRef } from './model';
import { OverlayCard, Terrains, useOverlays } from './overlays';
import { capital, t } from '../i18n';

interface Props {
  readonly ctx: CalcContext;
  readonly mapCtx: MapContext;
  readonly state: ReadyState;
  readonly order: StartOrder;
  readonly resolve: Resolve;
  readonly onSwap: (side: TeamSide, a: number, b: number) => void;
  readonly onReset: (side: TeamSide) => void;
  readonly onStart: (setup: ReadyState) => void;
}

const NO_SQUARES: ReadonlySet<Square> = new Set();

export function PositionsScreen({ ctx, mapCtx, state, order, resolve, onSwap, onReset, onStart }: Props) {
  const [selected, setSelected] = useState<UnitRef | null>(null);
  const [ready, setReady] = useState<Readonly<Record<TeamSide, boolean>>>({ blue: false, red: false });
  const [shown, toggle] = useOverlays();

  const setup = useMemo(() => duelSetup(state, order, mapCtx), [state, order, mapCtx]);
  const map = mapOf(setup, mapCtx);
  const board = boardOf(map);
  const units = useMemo(() => boardUnits(setup, mapCtx), [setup, mapCtx]);

  const active = selected ? units.find((u) => u.id === refId(selected)) : undefined;
  const move = active ? moveSquares(board, active, units) : NO_SQUARES;
  const allies = new Set(units.filter((u) => u.side === active?.side).map((u) => u.square));
  const attack = active ? new Set([...attackSquares(board, move, active.range)].filter((s) => !allies.has(s))) : NO_SQUARES;
  const danger = {
    ...(shown.has('blueDanger') ? { blue: dangerArea(board, units, 'blue') } : {}),
    ...(shown.has('redDanger') ? { red: dangerArea(board, units, 'red') } : {}),
  };

  const tap = (ref: UnitRef | null) => {
    if (ref && selected && ref.side === selected.side && !sameRef(ref, selected) && !ready[ref.side]) {
      onSwap(ref.side, selected.index, ref.index);
      setSelected(null);
    } else setSelected(sameRef(ref, selected) ? null : ref);
  };
  const finish = (side: TeamSide) => {
    const next = { ...ready, [side]: !ready[side] };
    setSelected(null);
    if (next.blue && next.red) onStart(setup);
    else setReady(next);
  };

  return (
    <div class="map-screen">
      <div class="map-board">
        <h2>
          {map.name} <span class="small muted">{map.wikiId}</span>
        </h2>
        <BoardView
          map={map}
          board={board}
          tokens={placedTokens(setup, mapCtx, resolve)}
          selected={selected && refId(selected)}
          move={move}
          attack={attack}
          danger={danger}
          showCapture={shown.has('capture')}
          showStarts={shown.has('starts')}
          showCoordinates={shown.has('coordinates')}
          onSquare={(square) => tap(occupant(setup, square))}
          onCancel={() => setSelected(null)}
        />
        <Terrains />
      </div>

      <div class="map-panel">
        <section class="card" aria-labelledby="positions">
          <h2 id="positions">{t('Positions', 'Posiciones')}</h2>
          <p class="small muted">{t('Tap a Hero and then another one on the same team: they swap places. The duel starts when both teams are ready.', 'Toca a un héroe y después a otro de su equipo: se cambian el sitio. El duelo empieza cuando los dos equipos están listos.')}</p>
          {TEAM_SIDES.map((side) => {
            /** Los héroes por número de casilla. */
            const bySquare = order[side].map((_, square) => order[side].indexOf(square));
            return (
              <div key={side} class={`team ${side}`}>
                <h3>
                  {t(`${capital(SIDE_NAME[side])} team`, `Equipo ${SIDE_NAME[side]}`)}
                  {ready[side] && <span class="muted">{t(' · ready', ' · listo')}</span>}
                </h3>
                <div class="team-units">
                  {bySquare.map((index, square) => {
                    const ref = { side, index };
                    return (
                      <button key={square} type="button" class="secondary" aria-pressed={sameRef(ref, selected)} onClick={() => tap(ref)}>
                        {square + 1} · {index === 0 ? '♛ ' : ''}
                        {ctx.game.unitsById.get(state.teams[side][index]!.build.unitId)?.name}
                      </button>
                    );
                  })}
                </div>
                <div class="row">
                  <button type="button" class={ready[side] ? 'secondary' : ''} aria-pressed={ready[side]} onClick={() => finish(side)}>
                    {ready[side] ? t('Keep changing', 'Seguir cambiando') : t(`${capital(SIDE_NAME[side])} team ready`, `Equipo ${SIDE_NAME[side]} listo`)}
                  </button>
                  {!ready[side] && order[side].some((n, i) => n !== MENU_ORDER[side][i]) && (
                    <button type="button" class="secondary" onClick={() => onReset(side)}>
                      {t('Back to the menu order', 'Volver al orden del menú')}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </section>
        <OverlayCard shown={shown} toggle={toggle} />
      </div>
    </div>
  );
}
