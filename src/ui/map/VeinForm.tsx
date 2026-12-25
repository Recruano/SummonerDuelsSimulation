/** Poner o quitar Divine Veins a mano: las de las skills que aún no están escritas. */
import { useState } from 'preact/hooks';
import { ALL_SQUARES, TEAM_SIDES, tileAt, type MatchStep, type Square, type TeamSide } from '../../engine';
import { NumberField } from '../components/NumberField';
import { SIDE_NAME } from './BoardView';
import { veinStep, type MatchContext, type MatchRun } from './matchModel';
import { t } from '../i18n';

interface Props {
  readonly ctx: MatchContext;
  readonly run: MatchRun;
  readonly act: (step: MatchStep) => void;
}

export function VeinForm({ ctx, run, act }: Props) {
  const veins = ctx.calc.game.statuses.filter((s) => s.kind === 'vein');
  const [status, setStatus] = useState(veins[0]!.id);
  const [side, setSide] = useState<TeamSide>('blue');
  const [center, setCenter] = useState<Square>('d5');
  const [radius, setRadius] = useState(2);
  const value = (e: Event) => (e.target as HTMLSelectElement).value;
  const squares = ALL_SQUARES.filter((s) => tileAt(run.match.board, s).terrain !== 'outside').sort();
  return (
    <details class="more">
      <summary>Divine Veins</summary>
      <div class="row">
        <label class="field" for="vein-kind">
          <span>{t('Which one', 'Cuál')}</span>
          <select id="vein-kind" value={status} onChange={(e) => setStatus(value(e))}>
            {veins.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </label>
        <label class="field" for="vein-side">
          <span>{t('Team that places it', 'Equipo que la pone')}</span>
          <select id="vein-side" value={side} onChange={(e) => setSide(value(e) as TeamSide)}>
            {TEAM_SIDES.map((s) => (
              <option key={s} value={s}>
                {SIDE_NAME[s]}
              </option>
            ))}
          </select>
        </label>
        <label class="field" for="vein-square">
          <span>{t('Center space', 'Casilla del centro')}</span>
          <select id="vein-square" value={center} onChange={(e) => setCenter(value(e) as Square)}>
            {squares.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <NumberField id="vein-radius" label={t('Up to how many spaces away', 'Hasta a cuántas casillas')} min={0} max={5} value={radius} onChange={(v) => setRadius(v ?? 0)} />
      </div>
      <div class="row">
        <button type="button" class="secondary" onClick={() => act(veinStep(run.match, center, radius, { status, side }))}>
          {t('Place', 'Poner')}
        </button>
        <button type="button" class="secondary" onClick={() => act(veinStep(run.match, center, radius, null))}>
          {t('Remove from those spaces', 'Quitar de esas casillas')}
        </button>
      </div>
    </details>
  );
}
