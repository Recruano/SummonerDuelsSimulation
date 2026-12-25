/**
 * Feedback: se escribe lo que mostró el juego, se compara dato por dato con el
 * motor y se copia un reporte de texto para enviarlo. No se envía nada solo.
 */
import { useMemo, useRef, useState } from 'preact/hooks';
import { STAT_KEYS, type CombatStatKey, type StatKey } from '../../engine';
import { copyText, today } from '../browser';
import { NumberField } from '../components/NumberField';
import {
  compareObserved,
  emptyObserved,
  hasObservations,
  type Observed,
  type ObservedSide,
} from './compare';
import { COMBAT_STAT_KEYS, type CalcContext, type CalcOutcome, type ReadyCalc } from './model';
import { reportText } from './report';
import { STAT_LABEL } from './BuildFields';
import { t } from '../i18n';

type Side = 'attacker' | 'defender';

export interface ComparePanelProps {
  readonly ctx: CalcContext;
  readonly state: ReadyCalc;
  readonly outcome: CalcOutcome;
  readonly observed: Observed;
  readonly onChange: (observed: Observed) => void;
}

function setValue<K extends string>(map: Readonly<Partial<Record<K, number>>>, k: K, v: number | null): Partial<Record<K, number>> {
  const out: Partial<Record<K, number>> = { ...map };
  if (v === null) delete out[k];
  else out[k] = v;
  return out;
}

function SideInputs({ side, title, obs, onChange }: { side: Side; title: string; obs: ObservedSide; onChange: (o: ObservedSide) => void }) {
  const p = `obs-${side}-`;
  return (
    <fieldset class="group">
      <legend>{title}</legend>
      <div class="row">
        <span class="row-label">{t('Status screen (the unit’s stats)', 'Ficha (pantalla de stats de la unidad)')}</span>
        {STAT_KEYS.map((k: StatKey) => (
          <NumberField
            key={k}
            id={`${p}stat-${k}`}
            label={STAT_LABEL[k]}
            value={obs.stats[k] ?? null}
            min={0}
            max={999}
            onChange={(v) => onChange({ ...obs, stats: setValue(obs.stats, k, v) })}
          />
        ))}
      </div>
      <div class="row">
        <span class="row-label">{t('In combat: the row in the forecast (“Atk +6”, “Def −5”; 0 if it does not change)', 'En combate: la fila del pronóstico («Atk +6», «Def −5»; 0 si no cambia)')}</span>
        {COMBAT_STAT_KEYS.map((k: CombatStatKey) => (
          <NumberField
            key={k}
            id={`${p}change-${k}`}
            label={STAT_LABEL[k]}
            value={obs.combatChanges[k] ?? null}
            min={-99}
            max={99}
            onChange={(v) => onChange({ ...obs, combatChanges: setValue(obs.combatChanges, k, v) })}
          />
        ))}
      </div>
      <div class="row">
        <label class="field wide" for={`${p}hits`}>
          <span>{t('Hits (damage of each one: “32 ×2” or “32, 40”; “0” if it deals none)', 'Golpes (daño de cada uno: «32 ×2» o «32, 40»; «0» si no hace daño)')}</span>
          <input
            id={`${p}hits`}
            type="text"
            autocomplete="off"
            value={obs.hits}
            placeholder="32 ×2"
            onInput={(e) => onChange({ ...obs, hits: (e.target as HTMLInputElement).value })}
          />
        </label>
      </div>
      <div class="row">
        <NumberField
          id={`${p}hp-after`}
          label={t('HP after the last hit (the one in the forecast)', 'HP al terminar los golpes (el del pronóstico)')}
          value={obs.hpAfterCombat}
          min={0}
          max={999}
          onChange={(v) => onChange({ ...obs, hpAfterCombat: v })}
        />
        <NumberField
          id={`${p}hp-final`}
          label={t('Final HP (including what happens after combat)', 'HP final (con lo de después del combate)')}
          value={obs.hpFinal}
          min={0}
          max={999}
          onChange={(v) => onChange({ ...obs, hpFinal: v })}
        />
      </div>
    </fieldset>
  );
}

/** El botón «Feedback»: la sección solo aparece al pulsarlo. Cerrarla no borra lo escrito. */
export function ComparePanel(props: ComparePanelProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div class="toolbar">
        <button type="button" class="secondary" aria-expanded={open} aria-controls="compare-panel" onClick={() => setOpen(!open)}>
          Feedback
        </button>
      </div>
      {open && <CompareForm {...props} />}
    </>
  );
}

function CompareForm({ ctx, state, outcome, observed, onChange }: ComparePanelProps) {
  const [copied, setCopied] = useState<'ok' | 'error' | null>(null);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const ok = outcome.ok ? outcome : null;
  const names = ok
    ? { attacker: ok.attacker.unit.name, defender: ok.defender.unit.name }
    : { attacker: t('Attacker', 'Atacante'), defender: t('Defender', 'Defensor') };
  const comparison = useMemo(() => (ok ? compareObserved(observed, ok) : null), [observed, ok]);
  /** Con un comentario basta: no hace falta ningún número. */
  const wroteSomething = hasObservations(observed) || observed.description.trim() !== '';
  const report = wroteSomething && ok ? reportText(state, observed, ok, today(), ctx) : '';
  const mismatches = comparison?.rows.filter((r) => !r.match).length ?? 0;
  const unimplemented = ok ? ok.attacker.warnings.length + ok.defender.warnings.length > 0 : false;

  /** Copia el reporte; si el portapapeles no deja, lo selecciona en el recuadro. */
  const copy = async () => {
    const done = await copyText(report, () => {
      if (detailsRef.current) detailsRef.current.open = true;
      return textRef.current;
    });
    setCopied(done ? 'ok' : 'error');
    setTimeout(() => setCopied(null), 4000);
  };

  return (
    <section class="card compare" id="compare-panel" aria-labelledby="compare-title">
      <h2 id="compare-title">{t('Compare with the game', 'Comparar con el juego')}</h2>
      <p class="muted">
        {t('Does something not match the game? Explain it in the comment or write what you saw in this same combat; anything left empty is not compared. Then copy the report and send it as text to whoever maintains the simulator. Nothing is sent by itself.', '¿Algo no sale como en el juego? Explícalo en el comentario o escribe lo que viste en este mismo combate; lo que dejes vacío no se compara. Después copia el reporte y envíalo como texto a quien mantiene el simulador. Nada se envía solo.')}
      </p>

      <div class="row">
        <fieldset class="inline">
          <legend class="muted small">{t('What you saw', 'Qué viste')}</legend>
          {(['forecast', 'result'] as const).map((s) => (
            <label class="check" key={s}>
              <input type="radio" name="obs-source" checked={observed.source === s} onChange={() => onChange({ ...observed, source: s })} />
              {s === 'forecast' ? t('Forecast screen', 'Pantalla de pronóstico') : t('What happened (result)', 'Lo que pasó (resultado)')}
            </label>
          ))}
        </fieldset>
        <label class="field wide" for="obs-description">
          <span>{t('Comment (optional)', 'Comentario (opcional)')}</span>
          <input
            id="obs-description"
            type="text"
            value={observed.description}
            placeholder={t('What does not match the game', 'Qué no sale como en el juego')}
            onInput={(e) => onChange({ ...observed, description: (e.target as HTMLInputElement).value })}
          />
        </label>
        <NumberField
          id="obs-aoe"
          label={t('Damage from the area-of-effect Special', 'Daño del Special de área')}
          value={observed.aoeDamage}
          min={0}
          max={999}
          onChange={(v) => onChange({ ...observed, aoeDamage: v })}
        />
      </div>

      <div class="sides">
        <SideInputs side="attacker" title={t(`Attacker: ${names.attacker}`, `Atacante: ${names.attacker}`)} obs={observed.attacker} onChange={(attacker) => onChange({ ...observed, attacker })} />
        <SideInputs side="defender" title={t(`Defender: ${names.defender}`, `Defensor: ${names.defender}`)} obs={observed.defender} onChange={(defender) => onChange({ ...observed, defender })} />
      </div>

      {!ok && <p class="error">{t('You need a combat that can be simulated first.', 'Primero hace falta un combate que se pueda simular.')}</p>}

      {comparison && comparison.errors.length > 0 && (
        <ul class="error">
          {comparison.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}

      {comparison && comparison.rows.length > 0 && (
        <>
          <p class={`verdict ${mismatches === 0 ? 'good' : 'bad'}`} role="status">
            {mismatches === 0
              ? t(`All ${comparison.rows.length} values match.`, `Coinciden los ${comparison.rows.length} datos.`)
              : t(`${mismatches} of ${comparison.rows.length} values do not match.`, `No coinciden ${mismatches} de ${comparison.rows.length} datos.`)}
            {mismatches > 0 && unimplemented && t(' Some skills are not implemented: the difference may come from there (see the notes in the result).', ' Hay skills sin implementar: la diferencia puede venir de ahí (ver los avisos del resultado).')}
          </p>
          <table class="compare-table">
            <thead>
              <tr>
                <th scope="col">{t('Unit', 'Unidad')}</th>
                <th scope="col">{t('Value', 'Dato')}</th>
                <th scope="col">{t('Game', 'Juego')}</th>
                <th scope="col">{t('Engine', 'Motor')}</th>
                <th scope="col">
                  <span class="visually-hidden">{t('Matches', 'Coincide')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {comparison.rows.map((r, i) => (
                <tr key={i} class={r.match ? 'match' : 'mismatch'}>
                  <td>{r.side ? names[r.side] : '—'}</td>
                  <td>{r.label}</td>
                  <td>{r.game}</td>
                  <td>{r.engine}</td>
                  <td aria-label={r.match ? t('matches', 'coincide') : t('does not match', 'no coincide')}>{r.match ? '✓' : '✗'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p class="muted small">{t('★ = hit in which the engine triggers the Special.', '★ = golpe en que se activa el Special en el motor.')}</p>
        </>
      )}

      <div class="toolbar">
        <button type="button" disabled={report === ''} onClick={copy}>
          {t('Copy report', 'Copiar reporte')}
        </button>
        <button type="button" class="secondary" disabled={!wroteSomething} onClick={() => onChange(emptyObserved())}>
          {t('Clear what you saw', 'Borrar lo observado')}
        </button>
        <span role="status" class="small">
          {copied === 'ok' && t('Copied. Paste it in any message.', 'Copiado. Pégalo en cualquier mensaje.')}
          {copied === 'error' && t('It could not be copied automatically: it is already selected in the box below (Ctrl+C).', 'No se pudo copiar solo: ya está seleccionado en el recuadro de abajo (Ctrl+C).')}
        </span>
      </div>
      {report !== '' && (
        <details class="case-json" ref={detailsRef}>
          <summary>{t('See the report', 'Ver el reporte')}</summary>
          <textarea ref={textRef} readOnly rows={14} value={report} onFocus={(e) => (e.target as HTMLTextAreaElement).select()} />
        </details>
      )}
    </section>
  );
}
