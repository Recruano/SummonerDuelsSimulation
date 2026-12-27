/** Calculadora 1 contra 1: dos paneles, reglas y resultado. El estado se guarda en el navegador. */
import { useEffect, useMemo, useState } from 'preact/hooks';
import { NumberField } from '../components/NumberField';
import { unitSearchOptions } from '../components/unitOptions';
import { setting } from '../setting';
import { readStorage, writeStorage } from '../storage';
import type { HeroPlace } from '../teams/HeroTools';
import { withoutLost } from '../teams/Lost';
import { HeroTransfer } from '../teams/HeroTransfer';
import { SavedHeroesCard } from '../teams/SavedHeroesCard';
import type { NamedHero } from '../teams/savedHeroes';
import { useSavedHeroes } from '../teams/useShelf';
import { Clash } from './Clash';
import { ComparePanel } from './ComparePanel';
import { emptyObserved, parseObserved, swapObserved, type Observed } from './compare';
import type { Lookups } from './explain';
import { HideDescriptions } from './HideDescriptions';
import { ResultView } from './ResultView';
import { EmptySide, SidePanel } from './SidePanel';
import { TURN_STARTS, type TurnStart } from './phases';
import { gainsWithAlly, playCalc, turnGains } from './turnStart';
import {
  CALC_ROLES,
  MAX_COMBAT_DISTANCE,
  MAX_SPACES_MOVED,
  ROLE_NAME,
  emptyCalc,
  isReadyCalc,
  parseState,
  putBuild,
  resolveSide,
  withRules,
  type CalcContext,
  type CalcOutcome,
  type CalcRole,
  type CalcState,
  type ResolvedSide,
  type SideState,
} from './model';
import { errorText } from '../engineText';
import { t, table } from '../i18n';

const STORAGE_KEY = 'feh-pvp-sim:calculadora';
const OBSERVED_KEY = 'feh-pvp-sim:comparar';

function loadSaved(ctx: CalcContext): CalcState {
  return parseState(readStorage(STORAGE_KEY), ctx);
}

function tryResolve(side: SideState | null, noSupport: boolean, ctx: CalcContext): ResolvedSide | string {
  try {
    return side ? resolveSide(withRules(side, { noSupport }), ctx) : '';
  } catch (e) {
    return errorText(e);
  }
}

/** Un héroe que llega de otra pantalla (un enlace) para ponerlo en un lado. */
export interface SentHero {
  readonly role: CalcRole;
  readonly hero: NamedHero;
}

/** Lo que había en un lado antes de poner un héroe guardado. */
type Previous = { readonly side: SideState | null; readonly text: string } | null;
const NO_UNDO: Readonly<Record<CalcRole, Previous>> = { attacker: null, defender: null };

interface Props {
  readonly ctx: CalcContext;
  readonly sent: SentHero | null;
  /** Ya está puesto. */
  readonly onTaken: () => void;
}

export function Calculator({ ctx, sent, onTaken }: Props) {
  const [state, setState] = useState<CalcState>(() => loadSaved(ctx));
  const [observed, setObserved] = useState<Observed>(() => parseObserved(readStorage(OBSERVED_KEY)));

  useEffect(() => void writeStorage(STORAGE_KEY, state), [state]);
  useEffect(() => void writeStorage(OBSERVED_KEY, observed), [observed]);

  const heroes = useSavedHeroes(ctx);
  const [undo, setUndo] = useState(NO_UNDO);
  /** El de antes queda a mano, así que deshacer también se puede deshacer. */
  const putSide = (role: CalcRole, side: SideState | null, text: string) => {
    setUndo({ ...undo, [role]: { side: state[role], text } });
    setState({ ...state, [role]: side });
  };
  const placeOf = (role: CalcRole): HeroPlace => ({
    onPut: ({ name, build, lost }) => putSide(role, putBuild(state[role], build), t(`Placed “${name}”${withoutLost(lost)}.`, `Has puesto «${name}»${withoutLost(lost)}.`)),
    undo: undo[role],
    onUndo: () => undo[role] && putSide(role, undo[role].side, t('Restored what was there before.', 'Ha vuelto lo de antes.')),
  });
  useEffect(() => {
    if (!sent) return;
    placeOf(sent.role).onPut(sent.hero);
    onTaken();
  }, [sent]);

  const unitOptions = useMemo(() => unitSearchOptions(ctx.game.units), [ctx]);

  const ready = isReadyCalc(state) ? state : null;
  /** Si se empieza el turno, el combate lleva más de lo que hay escrito: lo que se ve y se copia sale de aquí. */
  const played = useMemo(() => ready && playCalc(ready, ctx), [ready, ctx]);
  const outcome = played?.outcome;
  const turnStart = useMemo(() => {
    if (!ready?.turnStart || !played?.outcome.ok) return null;
    const of = (role: CalcRole) => ({ started: played.state[role], gains: turnGains(ready[role], played.state[role]), withAlly: gainsWithAlly(ready, played.state, role, ctx) });
    return { attacker: of('attacker'), defender: of('defender') };
  }, [ready, played, ctx]);
  const lookups: Lookups = {
    statusName: (id) => ctx.game.statusesById.get(id)?.name ?? id,
    skillName: (id) => ctx.game.skillsById.get(id)?.name ?? id,
  };
  const { noSupport } = state;
  const resolved = {
    attacker: useMemo(() => tryResolve(state.attacker, noSupport, ctx), [state.attacker, noSupport, ctx]),
    defender: useMemo(() => tryResolve(state.defender, noSupport, ctx), [state.defender, noSupport, ctx]),
  };

  return (
    <div class="calculator">
      <HideDescriptions />
      <div class="card calc-setup">
        <section aria-labelledby="setup-rules">
          <h2 id="setup-rules">{t('Rules', 'Reglas')}</h2>
          <label class="check" title={t('Summoner Duels rules: Def/Res +7 for the Range 1 unit against a Range 2 unit', 'Reglas de Summoner Duels: Def/Res +7 para la unidad de rango 1 contra una de rango 2')}>
            <input
              type="checkbox"
              checked={state.summonerDuels}
              onChange={(e) => setState({ ...state, summonerDuels: (e.target as HTMLInputElement).checked })}
            />
            Summoner Duels +7 Def/Res range 2
          </label>
          <label class="check" title={t('No merges, no Summoner Support and no flaws', 'Sin merges, sin Summoner Support y sin desventajas')}>
            <input type="checkbox" checked={noSupport} onChange={() => setState({ ...state, noSupport: !noSupport })} />
            Lv.40, No Support
          </label>
        </section>
        <section aria-labelledby="setup-combat">
          <h2 id="setup-combat">{t('This combat', 'Este combate')}</h2>
          <div class="setup-fields">
            <NumberField id="turn" label={t('Turn', 'Turno')} value={state.turn} min={1} max={99} onChange={(v) => setState({ ...state, turn: v ?? 1 })} />
            <NumberField
              id="spaces"
              label={t('Spaces moved (attacker)', 'Casillas movidas (atacante)')}
              value={state.spacesMoved}
              min={0}
              max={MAX_SPACES_MOVED}
              onChange={(v) => setState({ ...state, spacesMoved: v ?? 0 })}
            />
            <NumberField
              id="distance"
              label={t('Distance (Style, Cadenza)', 'Distancia (Style, Cadenza)')}
              title={t('Only if it is not the weapon’s range', 'Solo si no es la del arma')}
              placeholder="auto"
              value={state.distance}
              min={1}
              max={MAX_COMBAT_DISTANCE}
              onChange={(v) => setState({ ...state, distance: v })}
            />
          </div>
          <div class="turn-starts" role="group" aria-label={t('Bonuses and penalties at the start of the turn', 'Bonus y penalizaciones al empezar el turno')}>
            {TURN_STARTS.map((start) => (
              <button key={start} type="button" class="secondary" title={TURN_START_TITLE[start]} aria-pressed={state.turnStart === start} onClick={() => setState({ ...state, turnStart: state.turnStart === start ? null : start })}>
                {TURN_START_NAME[start]}
              </button>
            ))}
          </div>
        </section>
        <div class="setup-actions">
          <button
            type="button"
            onClick={() => {
              setState({ ...state, attacker: state.defender, defender: state.attacker });
              setObserved(swapObserved(observed));
              setUndo({ attacker: undo.defender, defender: undo.attacker });
            }}
          >
            {t('⇄ Swap attacker and defender', '⇄ Intercambiar atacante y defensor')}
          </button>
          <button
            type="button"
            class="secondary"
            onClick={() => {
              setState(emptyCalc());
              setObserved(emptyObserved());
              setUndo(NO_UNDO);
            }}
          >
            {t('Start over', 'Empezar de nuevo')}
          </button>
        </div>
      </div>

      {/* Juntos: la barra acompaña a las builds y se queda ahí al llegar al resultado, que dice lo mismo. */}
      <div class="calc-builds">
        {outcome?.ok && <QuickResult outcome={outcome} {...lookups} />}
        <div class="sides">
          {CALC_ROLES.map((role) => {
            const side = state[role];
            const onChange = (next: SideState) => setState({ ...state, [role]: next });
            const common = { role, onChange, ctx, unitOptions, heroes, place: placeOf(role) };
            return side ? <SidePanel key={role} {...common} side={side} resolved={resolved[role]} turnStart={turnStart?.[role] ?? null} /> : <EmptySide key={role} {...common} />;
          })}
        </div>
      </div>

      {played && outcome ? (
        <>
          <ResultView outcome={outcome} {...lookups} />
          <ComparePanel ctx={ctx} state={played.state} outcome={outcome} observed={observed} onChange={setObserved} />
        </>
      ) : (
        <p class="muted">{t('Choose both units to see the combat.', 'Elige las dos unidades para ver el combate.')}</p>
      )}

      <SavedHeroesCard ctx={ctx} library={heroes} targets={CALC_ROLES.map((role) => ({ ...placeOf(role), name: ROLE_NAME[role].toLowerCase() }))} />
      <HeroTransfer
        ctx={ctx}
        library={heroes}
        onPut={(role, hero) => {
          placeOf(role).onPut(hero);
          // Los dos lados están arriba del todo: se va al que acaba de cambiar, cuando ya está pintado.
          setTimeout(() => document.getElementById(`${role}-title`)?.scrollIntoView({ block: 'center' }));
        }}
      />
    </div>
  );
}

/** Los tres botones: otro toque en el que está puesto lo quita. */
const TURN_START_NAME = table<TurnStart>(
  { duel: 'Start turn (Summoner Duels)', player: 'Start player phase', enemy: 'Start enemy phase' },
  { duel: 'Iniciar turno (Summoner Duels)', player: 'Iniciar fase jugador', enemy: 'Iniciar fase enemiga' },
);
const TURN_START_TITLE = table<TurnStart>(
  {
    duel: 'Both teams start their turn at the same time',
    player: 'The player attacks. The defender only has what it got in its last enemy phase: nothing on turn 1',
    enemy: 'The enemy attacks. The defender is the player’s, and keeps what it got in the player phase',
  },
  {
    duel: 'Los dos equipos empiezan el turno a la vez',
    player: 'Ataca el jugador. Quien defiende solo tiene lo que recibió en la fase enemiga anterior: en el turno 1, nada',
    enemy: 'Ataca el enemigo. Quien defiende es del jugador, y conserva lo que recibió en la fase del jugador',
  },
);

/** Si el resumen se queda en su sitio; si no, acompaña al bajar por la página. */
const resultsPinned = setting('feh-pvp-sim:resumen-fijo', false);

/** El resumen, a la vista mientras se cambian las builds. */
function QuickResult({ outcome, ...lookups }: { readonly outcome: Extract<CalcOutcome, { ok: true }> } & Lookups) {
  const pinned = resultsPinned.use();
  return (
    <div class={`quick-result${pinned ? '' : ' follows'}`}>
      <div role="status" aria-label={t('Quick result', 'Resultado rápido')}>
        <Clash outcome={outcome} {...lookups}>
          <button type="button" class="link" onClick={() => document.getElementById('result-title')?.scrollIntoView({ block: 'start' })}>
            {t('See the result', 'Ver el resultado')}
          </button>
        </Clash>
      </div>
      <label class="check pin" title={t('They stay here when you scroll down', 'Se quedan aquí al bajar por la página')}>
        <input type="checkbox" checked={pinned} onChange={() => resultsPinned.set(!pinned)} />
        {t('Pin results', 'Fijar resultados')}
      </label>
    </div>
  );
}
