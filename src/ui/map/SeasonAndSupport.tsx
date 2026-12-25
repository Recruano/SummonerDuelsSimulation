/** Lo que se elige aparte de las builds: las reglas del duelo y las parejas de apoyo (Ally Support). */
import { ALLY_SUPPORT_RANKS, SEASON_ELEMENTS, type AllySupportPair, type SeasonElement } from '../../engine';
import { BOUQUETS } from '../calculator/SituationFields';
import { pairOf, setPair, type MapContext, type MapState, type UnitRef } from './model';
import { t, table } from '../i18n';

export const ELEMENT_NAME = table<SeasonElement>({ fire: 'Fire', water: 'Water', earth: 'Earth', wind: 'Wind' }, { fire: 'Fuego', water: 'Agua', earth: 'Tierra', wind: 'Viento' });

const value = (e: Event) => (e.target as HTMLSelectElement).value;

/** La temporada y las reglas que en el juego se eligen al buscar rival. */
export function RulesCard({ state, onChange }: { readonly state: MapState; readonly onChange: (state: MapState) => void }) {
  const toggle = (element: SeasonElement) =>
    onChange({ ...state, season: SEASON_ELEMENTS.filter((e) => (e === element ? !state.season.includes(e) : state.season.includes(e))) });
  return (
    <section class="card" aria-labelledby="rules">
      <h2 id="rules">{t('Rules', 'Reglas')}</h2>
      <div class="row">
        <span class="row-label">{t('Season', 'Temporada')}</span>
        {SEASON_ELEMENTS.map((e) => (
          <label key={e} class="check">
            <input type="checkbox" checked={state.season.includes(e)} onChange={() => toggle(e)} />
            {ELEMENT_NAME[e]}
          </label>
        ))}
      </div>
      <p class="small muted">{t('Legendary Heroes of these elements grant stats to their whole team, except to other Legendary Heroes and to Mythic Heroes. In the game there are two elements and they change over time.', 'Los legendarios de estos elementos dan stats a todo su equipo, menos a otros legendarios y a los míticos. En el juego son dos elementos y cambian con el tiempo.')}</p>
      <label class="check" title={t('Both teams play without merges, Summoner Support or flaws. Dragonflowers stay.', 'Los dos equipos juegan sin merges, sin Summoner Support y sin desventajas. Las flores de dragón se quedan.')}>
        <input type="checkbox" checked={state.noSupport} onChange={() => onChange({ ...state, noSupport: !state.noSupport })} />
        Lv.40, No Support
      </label>
    </section>
  );
}

interface SupportProps {
  readonly state: MapState;
  readonly selected: UnitRef;
  readonly ctx: MapContext;
  readonly onChange: (state: MapState) => void;
}

export function SupportFields({ state, selected, ctx, onChange }: SupportProps) {
  const pair = pairOf(state, selected);
  const partner = pair && (pair.heroes[0] === selected.index ? pair.heroes[1] : pair.heroes[0]);
  const change = (patch: Partial<AllySupportPair>) => {
    const next = { heroes: [0, 0] as const, rank: 'S' as const, ...pair, ...patch };
    onChange(setPair(state, selected, next));
  };
  return (
    <fieldset class="group">
      <legend>Ally Support</legend>
      <div class="row">
        <label class="field" for="support-partner">
          <span>{t('Partner', 'Su pareja')}</span>
          <select
            id="support-partner"
            value={partner === undefined ? '' : String(partner)}
            onChange={(e) => {
              const v = value(e);
              if (v === '') onChange(setPair(state, selected, null));
              else change({ heroes: [Math.min(selected.index, Number(v)), Math.max(selected.index, Number(v))] });
            }}
          >
            <option value="">{t('None', 'Ninguna')}</option>
            {state.teams[selected.side].map(
              (u, i) =>
                u.build &&
                i !== selected.index && (
                  <option key={i} value={String(i)}>
                    {i + 1} · {ctx.unitsById.get(u.build.unitId)?.name}
                  </option>
                ),
            )}
          </select>
        </label>
        {pair && (
          <>
            <label class="field" for="support-rank">
              <span>{t('Rank', 'Rango')}</span>
              <select id="support-rank" value={pair.rank} onChange={(e) => change({ rank: value(e) as AllySupportPair['rank'] })}>
                {ALLY_SUPPORT_RANKS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
            <label class="field" for="support-bouquet" title={t('An Entwined Hero in the pair, or the bouquet it leaves, adds another +2 to two stats (within 2 spaces; with S+, at any distance)', 'Un héroe Entwined en la pareja, o el ramo que deja, suma otros +2 en dos stats (a 2 casillas o menos; con S+, a cualquier distancia)')}>
              <span>{t('Bouquet or Entwined', 'Ramo o Entwined')}</span>
              <select
                id="support-bouquet"
                value={(pair.bouquet ?? []).join('/')}
                onChange={(e) => {
                  const { bouquet: _old, ...rest } = pair;
                  const picked = BOUQUETS.find((b) => b.stats.join('/') === value(e));
                  onChange(setPair(state, selected, picked ? { ...rest, bouquet: picked.stats } : rest));
                }}
              >
                <option value="">—</option>
                {BOUQUETS.map((b) => (
                  <option key={b.label} value={b.stats.join('/')}>
                    {b.label} +2
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
      </div>
      <p class="small muted">{t('Grants stats in combat if both are within 2 spaces; with S+, at any distance.', 'Da stats en combate si los dos están a 2 casillas o menos; con S+, a cualquier distancia.')}</p>
    </fieldset>
  );
}
