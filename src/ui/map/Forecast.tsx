/** Pronóstico de un ataque: las dos unidades lado a lado, lo que pone el mapa y, si se pide, de dónde sale cada número. */
import { useState } from 'preact/hooks';
import { matchHero } from '../../engine';
import { ResultView, Section, Versus } from '../calculator/ResultView';
import { areaNotes, helpers, othersNotes, type MatchContext, type MatchRun, type Preview } from './matchModel';
import { t } from '../i18n';

export function Forecast({ ctx, run, preview }: { readonly ctx: MatchContext; readonly run: MatchRun; readonly preview: Preview }) {
  const [open, setOpen] = useState(false);
  if (!preview.ok && preview.snared) {
    return (
      <p class="warnings" role="alert">
        {preview.error}.
      </p>
    );
  }
  if (!preview.ok || !preview.outcome.ok) {
    return (
      <p class="error" role="alert">
        {t(`Not possible: ${preview.ok ? (preview.outcome.ok ? '' : preview.outcome.error) : preview.error}`, `No se puede: ${preview.ok ? (preview.outcome.ok ? '' : preview.outcome.error) : preview.error}`)}
      </p>
    );
  }
  const { event, moves, next } = preview;
  const { attacker, defender, result } = preview.outcome;
  const { statusesById, skillsById } = ctx.calc.game;
  const nameOf = (id: string) => matchHero(run.match, id).unit.name;
  const warnings = attacker.warnings.length + defender.warnings.length;
  const before = [
    event.protected ? t(`Savior: ${nameOf(event.defender)} fights in place of ${nameOf(event.protected)}.`, `Savior: ${nameOf(event.defender)} combate en lugar de ${nameOf(event.protected)}.`) : '',
    result.aoeDamage !== null && !(event.protected && result.aoeDamage === 0) ? t(`Area-of-effect Special before combat: ${result.aoeDamage} damage to ${defender.unit.name}.`, `Special de área antes del combate: ${result.aoeDamage} de daño a ${defender.unit.name}.`) : '',
    ...areaNotes(run, event).map((t) => `${t}.`),
  ].filter(Boolean);
  const after = [
    ...moves.map((m) => t(`${nameOf(m.unit)} ends up on ${m.to}.`, `${nameOf(m.unit)} acaba en ${m.to}.`)),
    ...othersNotes(run, event).map((t) => `${t}.`),
    ...next.map((t) => `${t}.`),
  ];
  const groups = [
    { title: t('Before combat', 'Antes del combate'), notes: before },
    ...(['attacker', 'defender'] as const).map((side) => ({
      title: t(`Helping ${nameOf(event[side])}`, `Ayudan a ${nameOf(event[side])}`),
      notes: helpers(run, event, side, ctx).map((h) => `${h.name}: ${h.why.join(', ')}`),
    })),
    { title: t('After the attack', 'Después del ataque'), notes: after },
  ].filter((g) => g.notes.length > 0);
  const teams = { attacker: matchHero(run.match, event.attacker).side, defender: matchHero(run.match, event.defender).side };
  return (
    <>
      <h3 class="forecast-title">{t('Forecast', 'Pronóstico')}</h3>
      <Versus outcome={preview.outcome} teams={teams} />
      {groups.map((g) => (
        <Section key={g.title} title={g.title}>
          <ul class="notes small">
            {g.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </Section>
      ))}
      {warnings > 0 && <p class="small muted">{t('The engine is missing part of some skill: view the combat information.', 'Alguna skill está incompleta en el motor: mira la información de combate.')}</p>}
      <div class="row forecast-info">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? t('Hide combat information', 'Ocultar información de combate') : t('View combat information', 'Ver información de combate')}
        </button>
      </div>
      {open && (
        <ResultView
          id="match-forecast"
          title={t('Details', 'Detalle')}
          outcome={preview.outcome}
          noVersus
          teams={teams}
          unitName={nameOf}
          statusName={(s) => statusesById.get(s)?.name ?? s}
          skillName={(s) => skillsById.get(s)?.name ?? s}
        />
      )}
    </>
  );
}
