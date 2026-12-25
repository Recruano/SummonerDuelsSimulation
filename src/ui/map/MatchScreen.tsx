/**
 * La partida sobre el tablero: marcador, acciones de la unidad elegida,
 * pronóstico, ajustes a mano, deshacer y registro. Las reglas son del motor
 * (src/engine/map/match.ts); aquí solo se eligen los pasos.
 */
import { useMemo, useState } from 'preact/hooks';
import {
  MATCH_TURNS,
  TEAM_SIDES,
  alwaysFirst,
  assistStyleOf,
  attackSquares,
  cantoLeft,
  cantoMoves,
  cantoSings,
  captureCount,
  captureZone,
  dangerArea,
  distance,
  duoProblem,
  livingHeroes,
  matchBoard,
  matchHero,
  matchUnit,
  matchUnits,
  nextFirst,
  sideScore,
  styleOf,
  tileAt,
  unitStats,
  type MatchStep,
  type Square,
  type TeamSide,
} from '../../engine';
import { ResultView } from '../calculator/ResultView';
import { COMBAT_STAT_KEYS } from '../calculator/model';
import { ConfirmButton } from '../components/ConfirmButton';
import { STAT_LABEL } from '../calculator/BuildFields';
import { AdjustForm } from './AdjustForm';
import { VeinForm } from './VeinForm';
import { BoardView, SIDE_NAME, type BoardToken } from './BoardView';
import { Forecast } from './Forecast';
import {
  ASSIST_KINDS,
  ASSIST_KIND_NAME,
  addStep,
  assistStep,
  assistTargets,
  eventLine,
  forecast,
  knownAssist,
  outcomeOf,
  pendingNotes,
  problemWith,
  reachOf,
  reachable,
  squareToAttack,
  standSquares,
  stateOf,
  undo,
  type AssistKind,
  type MatchContext,
  type MatchRun,
  type Preview,
} from './matchModel';
import { mapOf } from './model';
import { OverlayCard, Terrains, useOverlays } from './overlays';
import { buttonText, statusText, styleName } from '../dataText';
import { engineText, errorText } from '../engineText';
import { readStorage, writeStorage } from '../storage';
import { capital, t } from '../i18n';

interface Props {
  readonly ctx: MatchContext;
  readonly run: MatchRun;
  /** Pasos guardados que no se pudieron repetir al abrir la página. */
  readonly lost: number;
  readonly onChange: (run: MatchRun) => void;
  readonly onLeave: () => void;
}

/** Lo que se está preparando; nada pasa en la partida hasta confirmar. */
interface Choice {
  readonly unit: string;
  readonly to: Square | null;
  readonly target: string | null;
  readonly wall: Square | null;
  /** Ataca con su Style. */
  readonly style: boolean;
  /** A mano: no se comprueba ni el movimiento, ni el Style, ni la asistencia. */
  readonly free: boolean;
  /** A mano: la acción queda abierta para un Canto o una Cadenza que el motor no conoce. */
  readonly follow: boolean;
}

const pickOf = (unit: string): Choice => ({ unit, to: null, target: null, wall: null, style: false, free: false, follow: false });
const NO_SQUARES: ReadonlySet<Square> = new Set();

export function MatchScreen({ ctx, run, lost, onChange, onLeave }: Props) {
  const [picked, setPick] = useState<Choice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shown, toggle] = useOverlays();

  const { match } = run;
  const state = stateOf(run);
  const { open } = state;
  const map = mapOf(run.setup, ctx.maps);
  const board = useMemo(() => matchBoard(match, state), [match, state.walls]);
  const units = useMemo(() => matchUnits(match, state), [match, state]);
  /** El tablero que ve un equipo: el hielo del rival es para él un muro. */
  const boardOf = (side: TeamSide) => matchBoard(match, state, side);

  // Con una acción a medias, la unidad elegida es siempre la suya.
  const pick = open && picked?.unit !== open.unit ? pickOf(open.unit) : picked && matchUnit(state, picked.unit).square ? picked : null;
  const hero = pick && matchHero(match, pick.unit);
  const unit = pick && matchUnit(state, pick.unit);
  const canMove = !open && hero !== null && unit !== null && state.phase === hero.side && !unit.acted;
  const from = unit?.square ?? null;
  const at = pick?.to ?? from;
  const reach = pick ? reachOf(match, state, pick.unit, pick.style, pick.free) : { from: 1, to: 1 };
  const preview = pick?.target && hero ? previewOf(run, pick) : null;

  /** Con algunos Styles ataca sin moverse. */
  const still = pick !== null && canMove && pick.style && styleOf(match, state, pick.unit)?.style.still;
  const squares = !pick ? NO_SQUARES : still ? new Set([from!]) : open ? (open.byHand && open.canto === null ? standSquares(match, state, pick.unit) : cantoMoves(match, state)) : reachable(run, pick.unit, pick.free && canMove);
  const allies = new Set(units.filter((u) => u.side === hero?.side).map((u) => u.square));
  const attack = !pick || !hero?.hasWeapon
    ? NO_SQUARES
    : open
      ? new Set(open.cadenza.map((id) => matchUnit(state, id).square!))
      : new Set([...attackSquares(boardOf(hero.side), pick.to ? [pick.to] : squares, reach.from, reach.to, reach.rowsColumns)].filter((s) => !allies.has(s)));

  const tokens: BoardToken[] = units.map((u) => {
    const h = matchHero(match, u.id);
    const live = matchUnit(state, u.id);
    return {
      key: u.id,
      side: u.side,
      square: u.id === pick?.unit && at ? at : u.square,
      unit: h.unit,
      hp: live.hp,
      maxHp: h.maxHp,
      isCaptain: h.isCaptain,
      acted: live.acted && u.id !== open?.unit,
    };
  });

  const act = (step: MatchStep) => {
    try {
      onChange(addStep(run, step));
      // Después de un ajuste lo normal es seguir con la misma unidad.
      if (step.type !== 'adjust') setPick(null);
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  };
  const goBack = () => {
    onChange(undo(run));
    setPick(null);
    setError(null);
  };
  const change = (patch: Partial<Choice>) => pick && setPick({ ...pick, ...patch });

  const onSquare = (square: Square) => {
    setError(null);
    const there = units.find((u) => u.square === square);
    if (open && pick) {
      // Canto a una casilla libre, o Cadenza contra un rival.
      if (there && there.side !== hero!.side) return open.byHand || open.cadenza.includes(there.id) ? change({ target: there.id, to: null }) : undefined;
      if (there && there.id !== open.unit) return;
      return change({ to: squares.has(square) ? square : null, target: null });
    }
    if (canMove && pick) {
      const foe = there && there.side !== hero!.side;
      if ((foe || (!there && tileAt(boardOf(hero!.side), square).hits)) && hero!.hasWeapon) {
        const to = squareToAttack(from!, squares, square, reach, pick.to);
        if (to) return change(foe ? { to, target: there.id, wall: null } : { to, target: null, wall: square });
      }
      if (squares.has(square)) return change({ to: square, target: null, wall: null });
    }
    setPick(there && there.id !== pick?.unit ? pickOf(there.id) : null);
  };

  const danger = {
    ...(shown.has('blueDanger') ? { blue: dangerArea(boardOf('blue'), units, 'blue') } : {}),
    ...(shown.has('redDanger') ? { red: dangerArea(boardOf('red'), units, 'red') } : {}),
  };

  return (
    <div class="map-screen">
      <div class="map-board">
        <h2>
          {map.name}{' '}
          <span class="small muted">
            {map.wikiId}
            {run.setup.noSupport && ' · Lv.40, No Support'}
          </span>
        </h2>
        <ScoreBar run={run} />
        <BoardView
          map={map}
          board={board}
          tokens={tokens}
          selected={pick?.unit ?? null}
          move={squares}
          attack={attack}
          danger={danger}
          {...(preview?.ok && preview.event.area ? { strike: preview.event.area.squares } : {})}
          veins={state.veins}
          capture={captureZone(state)}
          plates={{ turn: state.turn, phase: state.phase, actionsLeft: { blue: state.sides.blue.actionsLeft, red: state.sides.red.actionsLeft } }}
          showCapture={shown.has('capture')}
          showStarts={shown.has('starts')}
          showCoordinates={shown.has('coordinates')}
          onSquare={onSquare}
          onCancel={() => setPick(null)}
        />
        <div class="row">
          <button type="button" class="secondary" disabled={run.entries.length === 0} onClick={goBack}>
            {t('Undo', 'Deshacer')}
          </button>
          {state.phase && (
            <button type="button" class="secondary" disabled={open !== null} onClick={() => act({ type: 'end-turn' })}>
              {t(`End the ${SIDE_NAME[state.phase]} team’s turn`, `Terminar el turno del equipo ${SIDE_NAME[state.phase]}`)}
            </button>
          )}
        </div>
        <Terrains />
      </div>

      <div class="map-panel">
        {lost > 0 && (
          <p class="warnings" role="note">
            {t(`The saved match can no longer be fully replayed with the current rules: its last ${lost} steps are missing.`, `La partida guardada ya no se puede repetir entera con las reglas actuales: faltan sus últimos ${lost} pasos.`)}
          </p>
        )}
        {error && (
          <p class="error" role="alert">
            {error}
          </p>
        )}
        {state.status === 'turn-over' && <TurnOver run={run} onNext={() => act({ type: 'next-turn' })} />}
        {state.status === 'finished' && <Finished run={run} onLeave={onLeave} />}

        <section class="card" aria-labelledby="match-unit">
          <h2 id="match-unit">{open ? t('End the action', 'Terminar la acción') : t('Selected unit', 'Unidad elegida')}</h2>
          {!pick || !hero || !unit ? (
            <p class="muted">{state.phase ? t(`Tap a Hero on the ${SIDE_NAME[state.phase]} team that has not acted.`, `Toca a un héroe del equipo ${SIDE_NAME[state.phase]} que no haya actuado.`) : t('None.', 'Ninguna.')}</p>
          ) : (
            <>
              <UnitFacts ctx={ctx} run={run} id={pick.unit} />
              {open ? (
                <OpenActionPanel key={pick.unit} ctx={ctx} run={run} pick={pick} preview={preview} act={act} change={change} />
              ) : canMove ? (
                <ActionPanel key={pick.unit} ctx={ctx} run={run} pick={pick} preview={preview} act={act} change={change} />
              ) : (
                <p class="small muted">
                  {state.phase === null ? t('The turn is over.', 'El turno ya acabó.') : unit.acted ? t('Already acted this turn.', 'Ya actuó en este turno.') : t(`${capital(SIDE_NAME[state.phase])}’s turn`, `Turno del ${SIDE_NAME[state.phase]}`)}
                </p>
              )}
              {hero.unit.duo && <DuoButton run={run} id={pick.unit} act={act} />}
              {state.status !== 'finished' && <AdjustForm key={`${pick.unit}-${run.entries.length}`} ctx={ctx} run={run} id={pick.unit} act={act} />}
            </>
          )}
        </section>

        <Log ctx={ctx} run={run} />
        <OverlayCard shown={shown} toggle={toggle} />
        <section class="card" aria-labelledby="match-about">
          <h2 id="match-about">{t('This match', 'Esta partida')}</h2>
          <VeinForm ctx={ctx} run={run} act={act} />
          <div class="row">
            <ConfirmButton label={t('Leave it and go back to preparing the duel', 'Dejarla y volver a preparar el duelo')} question={t('Are you sure? This match will be deleted', '¿Seguro? Se borra esta partida')} onConfirm={onLeave} />
          </div>
        </section>
      </div>
    </div>
  );
}

// ── Marcador ─────────────────────────────────────────────────────────────

function ScoreBar({ run }: { readonly run: MatchRun }) {
  const { sides, phase } = stateOf(run);
  return (
    <div class="score" role="group" aria-label={t('Score', 'Marcador')}>
      {TEAM_SIDES.map((side) => (
        <div key={side} class={`score-side ${side}${phase === side ? ' now' : ''}`}>
          <span>
            {t(`${capital(SIDE_NAME[side])} team`, `Equipo ${SIDE_NAME[side]}`)}
            {phase === side && <small>{t(' · its turn', ' · le toca')}</small>}
          </span>
          <strong>{sideScore(sides[side])}</strong>
          <small>
            {t(`KOs ${sides[side].ko} · area ${sides[side].capture}`, `derrotas ${sides[side].ko} · zona ${sides[side].capture}`)}
          </small>
        </div>
      ))}
    </div>
  );
}

function TurnOver({ run, onNext }: { readonly run: MatchRun; readonly onNext: () => void }) {
  const state = stateOf(run);
  const { count, side } = captureCount(run.match, state);
  const { blue, red } = state.sides;
  const last = state.turn === MATCH_TURNS;
  return (
    <section class="card" aria-labelledby="match-turn-over">
      <h2 id="match-turn-over">{t(`End of turn ${state.turn}`, `Fin del turno ${state.turn}`)}</h2>
      <p>
        {t(<>In the capture area: blue {count.blue}, red {count.red}.{' '}<strong>{side ? `+2 points for the ${SIDE_NAME[side]} team.` : 'No one scores: it takes 2 more Heroes than the foe.'}</strong></>, <>En la zona de captura: azul {count.blue}, rojo {count.red}.{' '}
        <strong>{side ? `+2 puntos para el equipo ${SIDE_NAME[side]}.` : 'Nadie puntúa: hacen falta 2 héroes más que el rival.'}</strong></>)}
      </p>
      {!last && (
        <p>
          {t(`The ${SIDE_NAME[nextFirst(run.match, state)]} team goes first${alwaysFirst(run.match, state) ? ': its captain has Quick Draw.' : blue.actionsLeft === red.actionsLeft ? ': both have the same number of actions left, so the order does not change.' : ': it has more actions left.'}`, `Empieza el equipo ${SIDE_NAME[nextFirst(run.match, state)]}${alwaysFirst(run.match, state) ? ': su capitán tiene Quick Draw.' : blue.actionsLeft === red.actionsLeft ? ': a los dos les sobran las mismas acciones y no cambia el orden.' : ': le sobran más acciones.'}`)}
        </p>
      )}
      <button type="button" onClick={onNext}>
        {last ? t('See who wins', 'Ver quién gana') : t(`Start turn ${state.turn + 1}`, `Empezar el turno ${state.turn + 1}`)}
      </button>
    </section>
  );
}

function Finished({ run, onLeave }: { readonly run: MatchRun; readonly onLeave: () => void }) {
  const { result, sides } = stateOf(run);
  const { winner, reason } = result!;
  return (
    <section class="card" aria-labelledby="match-finished">
      <h2 id="match-finished">{winner ? t(`The ${SIDE_NAME[winner]} team wins`, `Gana el equipo ${SIDE_NAME[winner]}`) : t('Draw', 'Empate')}</h2>
      <p>
        {t(`${reason === 'defeat' ? 'It defeated every foe.' : `All ${MATCH_TURNS} turns are over.`} Score: blue ${sideScore(sides.blue)}, red ${sideScore(sides.red)}.`, `${reason === 'defeat' ? 'Derrotó a todos los rivales.' : `Se acabaron los ${MATCH_TURNS} turnos.`} Marcador: azul ${sideScore(sides.blue)}, rojo ${sideScore(sides.red)}.`)}
      </p>
      <button type="button" onClick={onLeave}>
        {t('Prepare another duel', 'Preparar otro duelo')}
      </button>
    </section>
  );
}

// ── Unidad y acciones ────────────────────────────────────────────────────

function UnitFacts({ ctx, run, id }: { readonly ctx: MatchContext; readonly run: MatchRun; readonly id: string }) {
  const hero = matchHero(run.match, id);
  const u = matchUnit(stateOf(run), id);
  // Los mismos números que la ficha del juego: con Great Talent, bonus y penalizaciones.
  const now = u.square === null ? null : unitStats(run.match, stateOf(run), id);
  const pending = pendingNotes(run, id);
  /** De dónde sale cada stat. La penalización solo se enseña si tiene alguna. */
  const parts = [
    { name: 'Bonus', tone: 'good', sign: '+', values: u.bonuses },
    { name: 'Great Talent', tone: 'talent', sign: '+', values: u.greatTalent },
    ...(COMBAT_STAT_KEYS.some((k) => u.penalties[k]) ? [{ name: t('Penalty', 'Penalización'), tone: 'bad', sign: '−', values: u.penalties }] : []),
  ];
  const statuses = u.statuses.map((s) => ({ id: s, data: ctx.calc.game.statusesById.get(s) }));
  const groups = [
    { name: t('Active bonuses', 'Bonus activos'), tone: 'good', items: statuses.filter((s) => s.data?.kind !== 'penalty') },
    { name: t('Active penalties', 'Penalizaciones activas'), tone: 'bad', items: statuses.filter((s) => s.data?.kind === 'penalty') },
  ].filter((g) => g.items.length > 0);
  return (
    <>
      <p>
        <strong>
          {hero.unit.name}: {hero.unit.title}
        </strong>{' '}
        <span class="muted">
          {t(`(${SIDE_NAME[hero.side]} team${hero.isCaptain ? ', captain' : ''}, on ${u.square})`, `(equipo ${SIDE_NAME[hero.side]}${hero.isCaptain ? ', capitán' : ''}, en ${u.square})`)}
        </span>
        <br />
        {u.hp}/{hero.maxHp} HP
        {hero.maxSpecialCount !== null && ` · Special ${u.specialCount}/${hero.maxSpecialCount}`}
      </p>
      {now && (
        <table class="stats-table unit-stats" aria-label="Stats">
          <thead>
            <tr>
              <td />
              {COMBAT_STAT_KEYS.map((k) => (
                <th key={k} scope="col">{STAT_LABEL[k]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr class="total">
              <th scope="row">Total</th>
              {COMBAT_STAT_KEYS.map((k) => (
                <td key={k}>{now[k]}</td>
              ))}
            </tr>
            {parts.map(({ name, tone, sign, values }) => (
              <tr key={tone}>
                <th scope="row">{name}</th>
                {COMBAT_STAT_KEYS.map((k) => (
                  <td key={k} class={values[k] ? tone : 'muted'}>{values[k] ? `${sign}${values[k]}` : '–'}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {groups.map(({ name, tone, items }) => (
        <div key={tone} class="status-group">
          <h3>{name}</h3>
          <ul class={`unit-statuses ${tone}`}>
            {items.map((s) => (
              <li key={s.id} title={s.data && statusText(s.data)}>{s.data?.name ?? s.id}</li>
            ))}
          </ul>
        </div>
      ))}
      {pending.length > 0 && (
        <details class="more">
          <summary>
            {t(`To do by hand (${pending.length} ${pending.length === 1 ? 'skill' : 'skills'})`, `Por hacer a mano (${pending.length} ${pending.length === 1 ? 'skill' : 'skills'})`)}
          </summary>
          <ul class="small">
            {pending.map(({ name, text }) => (
              <li key={name}>
                <strong>{name}</strong>: {text}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

/** Su botón Duo o Harmonized: lo que hace y, si ahora no se puede usar, por qué. */
function DuoButton({ run, id, act }: { readonly run: MatchRun; readonly id: string; readonly act: (step: MatchStep) => void }) {
  const state = stateOf(run);
  const hero = matchHero(run.match, id);
  if (state.phase !== hero.side || state.open) return null;
  const reason = duoProblem(run.match, state, id);
  const problem = reason && engineText(reason);
  return (
    <fieldset class="group">
      <legend>{t(`${hero.unit.duo === 'harmonized' ? 'Harmonized' : 'Duo'} button`, `Botón ${hero.unit.duo === 'harmonized' ? 'Harmonized' : 'Duo'}`)}</legend>
      <p class="small muted">{hero.button && buttonText(hero.unit.id, hero.button.description)}</p>
      <button type="button" class="secondary" disabled={problem !== null} onClick={() => act({ type: 'duo', unit: id })}>
        {t('Use the button (takes one of the team’s actions)', 'Usar el botón (gasta una acción del equipo)')}
      </button>
      {problem && <p class="small muted">{problem}.</p>}
    </fieldset>
  );
}

/** El paso que confirmaría lo que se está preparando contra un rival. */
function attackStep(run: MatchRun, pick: Choice): Extract<MatchStep, { type: 'attack' | 'cadenza' }> {
  const target = pick.target!;
  const { open } = stateOf(run);
  if (open) return { type: 'cadenza', target, ...(open.byHand && { continues: true }) };
  return { type: 'attack', ...baseOf(run, pick), target, ...(pick.style && { style: true }) };
}

/** Lo que comparten todas las acciones de una unidad. */
function baseOf(run: MatchRun, pick: Choice) {
  const to = pick.to ?? matchUnit(stateOf(run), pick.unit).square!;
  return { unit: pick.unit, to, ...(pick.free && { free: true }), ...(pick.follow && { continues: true }) };
}

const previewOf = (run: MatchRun, pick: Choice): Preview => forecast(run, attackStep(run, pick));

interface ActionProps {
  readonly ctx: MatchContext;
  readonly run: MatchRun;
  readonly pick: Choice;
  /** Pronóstico del ataque elegido, si hay uno. */
  readonly preview: Preview | null;
  readonly act: (step: MatchStep) => void;
  readonly change: (patch: Partial<Choice>) => void;
}

function ActionPanel({ ctx, run, pick, preview, act, change }: ActionProps) {
  const { match } = run;
  const state = stateOf(run);
  const hero = matchHero(match, pick.unit);
  const from = matchUnit(state, pick.unit).square!;
  const base = baseOf(run, pick);
  const { to } = base;
  const found = styleOf(match, state, pick.unit)?.style;
  // Los de asistencia van en la parte de asistir.
  const style = found?.assist ? undefined : found;
  const reach = reachOf(match, state, pick.unit, true, pick.free);

  const styleCheck = hero.hasWeapon && (style || pick.free) && (
    <label class="check" title={t('While using it, its range and what its skills do in that combat change', 'Mientras lo usa cambian su alcance y lo que hacen sus skills en ese combate')}>
      <input type="checkbox" checked={pick.style} onChange={() => change({ style: !pick.style, target: null, wall: null, ...(style?.still && { to: null }) })} />
      {t('Attack with its Style', 'Atacar con su Style')}{style ? `: ${styleName(style.name)}` : ''}{t(' (from ', ' (a ')}{reach.from === reach.to ? reach.to : `${reach.from}-${reach.to}`}{t(' spaces', ' casillas')}{style?.still ? t(', without moving', ', sin moverse') : ''})
    </label>
  );

  if (preview) {
    return (
      <>
        <Forecast ctx={ctx} run={run} preview={preview} />
        <div class="row">
          <button type="button" disabled={!preview.ok && !preview.snared} onClick={() => act(attackStep(run, pick))}>
            {t(`Confirm attack from ${to}`, `Confirmar ataque desde ${to}`)}
          </button>
          <button type="button" class="secondary" onClick={() => change({ target: null })}>
            {t('Cancel', 'Cancelar')}
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <p class="small muted">{t('Tap a blue space to move it or a foe in red to see the forecast.', 'Toca una casilla azul para moverla o a un rival en rojo para ver el pronóstico.')}</p>
      {styleCheck}
      <div class="row">
        {pick.wall ? (
          <button type="button" onClick={() => act({ type: 'break-wall', ...base, wall: pick.wall! })}>
            {t(`${state.veins[pick.wall] && !tileAt(match.board, pick.wall).hits ? 'Break the ice' : 'Hit the wall'} on ${pick.wall} from ${to}`, `${state.veins[pick.wall] && !tileAt(match.board, pick.wall).hits ? 'Romper el hielo' : 'Golpear el muro'} de ${pick.wall} desde ${to}`)}
          </button>
        ) : (
          <button type="button" onClick={() => act({ type: 'move', ...base })}>
            {to === from ? t('Wait here', 'Esperar aquí') : t(`Move to ${to} and finish`, `Mover a ${to} y terminar`)}
          </button>
        )}
      </div>
      <AssistFields run={run} pick={pick} to={to} act={act} />
      <details class="more">
        <summary>{t('Free combat options', 'Opciones de combate libre')}</summary>
        <label class="check" title={t('In case the duel does not let you do something the game allows', 'Por si el duelo no te deja hacer algo que en el juego sí se puede')}>
          <input type="checkbox" checked={pick.free} onChange={() => change({ free: !pick.free, to: null, wall: null, style: false })} />
          {t('Do not check spaces, Style or Assist', 'No comprobar casillas, Style ni asistencia')}
        </label>
        <label class="check" title={t('Afterwards you choose the Canto space or the Cadenza foe by hand', 'Después eliges a mano la casilla de Canto o el rival de Cadenza')}>
          <input type="checkbox" checked={pick.follow} onChange={() => change({ follow: !pick.follow })} />
          {t('Leave the action open for Canto or Cadenza', 'Dejar la acción abierta para Canto o Cadenza')}
        </label>
      </details>
    </>
  );
}

/** Asistir: lo que diga su skill o, si no está escrita, su efecto a mano. */
function AssistFields({ run, pick, to, act }: { readonly run: MatchRun; readonly pick: Choice; readonly to: Square; readonly act: (step: MatchStep) => void }) {
  const [chosen, setAlly] = useState<string | null>(null);
  const [kind, setKind] = useState<AssistKind>('swap');
  const [wantsStyle, setWantsStyle] = useState(false);
  const { match } = run;
  const state = stateOf(run);
  const skill = matchHero(match, pick.unit).skills.find((s) => s.slot === 'assist');
  const byHand = pick.free || (skill !== undefined && !knownAssist(match, pick.unit));
  const style = byHand ? undefined : assistStyleOf(match, state, pick.unit)?.style;
  const styled = style !== undefined && wantsStyle;
  const at = styled && style.still ? matchUnit(state, pick.unit).square! : to;
  const helped = assistTargets(match, state, pick.unit, at, byHand, styled);
  const ally = chosen && helped.includes(chosen) ? chosen : (helped[0] ?? null);
  if (!skill && !byHand) return null;
  const styleCheck = style && (
    <label class="check" title={style.to ? t('It reaches farther than its normal Assist', 'Llega más lejos que su asistencia normal') : t('It changes what its Assist does', 'Cambia lo que hace su asistencia')}>
      <input type="checkbox" checked={wantsStyle} onChange={() => setWantsStyle(!wantsStyle)} />
      {t('Assist with its Style: ', 'Asistir con su Style: ')}{styleName(style.name)}
      {style.to ? t(` (from ${style.from}-${style.to} spaces${style.still ? ', without moving' : ''})`, ` (a ${style.from}-${style.to} casillas${style.still ? ', sin moverse' : ''})`) : ''}
    </label>
  );
  if (!ally) {
    return (
      <>
        {styleCheck}
        <p class="small muted">
          {t(`${skill?.name ?? 'Assist'}: no ally to help from ${at}.`, `${skill?.name ?? 'Asistencia'}: ningún aliado al que ayudar desde ${at}.`)}
        </p>
      </>
    );
  }
  const step = assistStep(state, pick.unit, at, ally, byHand ? kind : null, styled);
  const problem = problemWith(run, step);
  return (
    <fieldset class="group">
      <legend>{t(`Assist${skill ? ` with ${skill.name}` : ''}`, `Asistir${skill ? ` con ${skill.name}` : ''}`)}</legend>
      {styleCheck}
      <div class="row">
        <label class="field">
          <span>{t('Ally', 'Aliado')}</span>
          <select value={ally} onChange={(e) => setAlly((e.target as HTMLSelectElement).value)}>
            {helped.map((id) => (
              <option key={id} value={id}>
                {matchHero(match, id).unit.name}
              </option>
            ))}
          </select>
        </label>
        {byHand && (
          <label class="field" title={t('The engine does not know what this Assist does yet', 'El motor aún no sabe lo que hace esta asistencia')}>
            <span>{t('Effect, by hand', 'Efecto, a mano')}</span>
            <select value={kind} onChange={(e) => setKind((e.target as HTMLSelectElement).value as AssistKind)}>
              {ASSIST_KINDS.map((k) => (
                <option key={k} value={k}>
                  {ASSIST_KIND_NAME[k]}
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="button" class="secondary" disabled={problem !== null} onClick={() => act(step)}>
          {t(`Assist from ${at}`, `Asistir desde ${at}`)}
        </button>
      </div>
      {problem && <p class="small muted">{problem}.</p>}
    </fieldset>
  );
}

/** Después de atacar o asistir: Canto, Cadenza o terminar. */
function OpenActionPanel({ ctx, run, pick, preview, act, change }: ActionProps) {
  const [moved, setMoved] = useState('');
  const { match } = run;
  const state = stateOf(run);
  const open = state.open!;
  const from = matchUnit(state, pick.unit).square!;
  const nameOf = (id: string) => matchHero(match, id).unit.name;
  if (preview) {
    return (
      <>
        <p class="small muted">{t(`Cadenza, from ${distance(from, matchUnit(state, pick.target!).square!)} spaces away.`, `Cadenza, a ${distance(from, matchUnit(state, pick.target!).square!)} casillas.`)}</p>
        <Forecast ctx={ctx} run={run} preview={preview} />
        <div class="row">
          <button type="button" disabled={!preview.ok} onClick={() => act(attackStep(run, pick))}>
            {t('Confirm Cadenza', 'Confirmar Cadenza')}
          </button>
          <button type="button" class="secondary" onClick={() => change({ target: null })}>
            {t('Cancel', 'Cancelar')}
          </button>
        </div>
      </>
    );
  }
  const canto = cantoLeft(match, state);
  const to = pick.to ?? from;
  // Canto con Reposition o con Sing: a quién puede mover, o dar otra acción, desde esa casilla.
  const sings = cantoSings(match, state, pick.unit);
  const movable = livingHeroes(match, state, matchHero(match, pick.unit).side)
    .filter((h) => h.id !== pick.unit && canto !== null)
    .filter((h) => problemWith(run, { type: 'canto', to, assist: h.id }) === null);
  const assist = movable.some((h) => h.id === moved) ? { assist: moved } : {};
  return (
    <>
      <ul class="small muted">
        {open.cadenza.length > 0 && <li>{t(`Cadenza: tap ${open.cadenza.map(nameOf).join(' or ')}.`, `Cadenza: toca a ${open.cadenza.map(nameOf).join(' o a ')}.`)}</li>}
        {canto !== null && <li>{t(`Canto${canto > 0 ? ` (${canto})` : ''}: tap a blue space.`, `Canto${canto > 0 ? ` (${canto})` : ''}: toca una casilla azul.`)}</li>}
        {canto === null && open.byHand && <li>{t('By hand: tap the Canto space or the Cadenza foe. Nothing is checked.', 'A mano: toca la casilla de Canto o al rival de Cadenza. No se comprueba nada.')}</li>}
        {open.again.length > 0 && <li>{t('It gets another action when it finishes.', 'Al terminar recibe otra acción.')}</li>}
      </ul>
      {movable.length > 0 && (
        <label class="field">
          <span>{t(`${sings ? 'Grant another action to an ally' : 'Move an ally'} when reaching ${to}`, `${sings ? 'Dar otra acción a un aliado' : 'Mover a un aliado'} al llegar a ${to}`)}</span>
          <select value={moved} onChange={(e) => setMoved((e.target as HTMLSelectElement).value)}>
            <option value="">{t('No one', 'A nadie')}</option>
            {movable.map((h) => (
              <option key={h.id} value={h.id}>
                {h.unit.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <div class="row">
        {(to !== from || assist.assist) && (
          <button type="button" onClick={() => act({ type: 'canto', to, ...assist })}>
            {to === from ? t('Canto without moving', 'Canto sin moverse') : t(`Canto to ${to}`, `Canto a ${to}`)}
          </button>
        )}
        <button type="button" class={to !== from ? 'secondary' : ''} onClick={() => act({ type: 'done' })}>
          {t('End here', 'Terminar aquí')}
        </button>
      </div>
    </>
  );
}

// ── Registro ─────────────────────────────────────────────────────────────

/** Si el registro está cerrado; se recuerda. */
const LOG_KEY = 'feh-pvp-sim:registro-cerrado';

function Log({ ctx, run }: { readonly ctx: MatchContext; readonly run: MatchRun }) {
  const [closed, setClosed] = useState(() => readStorage(LOG_KEY) === 'true');
  /** Combate abierto: "paso-evento". */
  const [openId, setOpenId] = useState<string | null>(null);
  const { statusesById, skillsById } = ctx.calc.game;
  const happened = [run.match.opening, ...run.entries.map((e) => e.events)];
  return (
    <details
      class="card log-card"
      open={!closed}
      onToggle={(e) => {
        const now = !(e.currentTarget as HTMLDetailsElement).open;
        if (now === closed) return;
        setClosed(now);
        writeStorage(LOG_KEY, now);
      }}
    >
      <summary>
        <h2>{t('Log', 'Registro')}</h2>
      </summary>
      {happened.every((events) => events.length === 0) ? (
        <p class="muted">{t('Nothing has happened yet.', 'Todavía no ha pasado nada.')}</p>
      ) : (
        <ol class="match-log">
          {happened
            .flatMap((events, i) => events.map((event, j) => ({ event, id: `${i}-${j}` })))
            .reverse()
            .map(({ event, id }) => {
              const line = eventLine(run, event, ctx);
              if (!line) return null;
              return (
                <li key={id} class={line.side ?? undefined}>
                  {line.details ? (
                    <details>
                      <summary>{line.text}</summary>
                      <ul class="small">
                        {line.details.map((text) => (
                          <li key={text}>{text}</li>
                        ))}
                      </ul>
                    </details>
                  ) : (
                    line.text
                  )}
                  {event.type === 'combat' && (
                    <>
                      {' '}
                      <button type="button" class="link" aria-expanded={openId === id} onClick={() => setOpenId(openId === id ? null : id)}>
                        {openId === id ? t('Close', 'Cerrar') : t('See it hit by hit', 'Ver golpe a golpe')}
                      </button>
                      {openId === id && (
                        <ResultView
                          id="match-battle"
                          title={t(`${matchHero(run.match, event.attacker).unit.name} vs. ${matchHero(run.match, event.defender).unit.name}`, `${matchHero(run.match, event.attacker).unit.name} contra ${matchHero(run.match, event.defender).unit.name}`)}
                          outcome={outcomeOf(run, event)}
                          teams={{ attacker: matchHero(run.match, event.attacker).side, defender: matchHero(run.match, event.defender).side }}
                          unitName={(u) => matchHero(run.match, u).unit.name}
                          statusName={(s) => statusesById.get(s)?.name ?? s}
                          skillName={(s) => skillsById.get(s)?.name ?? s}
                        />
                      )}
                    </>
                  )}
                </li>
              );
            })}
        </ol>
      )}
    </details>
  );
}
