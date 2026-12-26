/** Pronóstico de un ataque: las dos unidades lado a lado, lo que pone el mapa y, si se pide, de dónde sale cada número. */
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { matchHero } from '../../engine';
import { Clash } from '../calculator/Clash';
import { ResultView, Section } from '../calculator/ResultView';
import { AreaHits } from './AreaHits';
import { areaHits, helpers, othersNotes, type MatchContext, type MatchRun, type Preview } from './matchModel';
import { t } from '../i18n';

/** `children`: los botones, justo debajo del resultado. */
export function Forecast({ ctx, run, preview, children }: { readonly ctx: MatchContext; readonly run: MatchRun; readonly preview: Preview; readonly children?: ComponentChildren }) {
  const [open, setOpen] = useState(false);
  if (!preview.ok && preview.snared) {
    return (
      <>
        <p class="warnings" role="alert">
          {preview.error}.
        </p>
        {children}
      </>
    );
  }
  if (!preview.ok || !preview.outcome.ok) {
    return (
      <>
        <p class="error" role="alert">
          {t(`Not possible: ${preview.ok ? (preview.outcome.ok ? '' : preview.outcome.error) : preview.error}`, `No se puede: ${preview.ok ? (preview.outcome.ok ? '' : preview.outcome.error) : preview.error}`)}
        </p>
        {children}
      </>
    );
  }
  const { event, moves, next } = preview;
  const { attacker, defender } = preview.outcome;
  const { statusesById, skillsById } = ctx.calc.game;
  const nameOf = (id: string) => matchHero(run.match, id).unit.name;
  const warnings = attacker.warnings.length + defender.warnings.length;
  // Contra quién se pelea y a quién alcanza el área cambian la decisión: siempre a la vista.
  const savior = event.protected && t(`Savior: ${nameOf(event.defender)} fights in place of ${nameOf(event.protected)}.`, `Savior: ${nameOf(event.defender)} combate en lugar de ${nameOf(event.protected)}.`);
  const after = [
    ...moves.map((m) => t(`${nameOf(m.unit)} ends up on ${m.to}.`, `${nameOf(m.unit)} acaba en ${m.to}.`)),
    ...othersNotes(run, event).map((t) => `${t}.`),
    ...next.map((t) => `${t}.`),
  ];
  const lookups = {
    statusName: (id: string) => statusesById.get(id)?.name ?? id,
    skillName: (id: string) => skillsById.get(id)?.name ?? id,
    unitName: nameOf,
  };
  const groups = [
    ...(['attacker', 'defender'] as const).map((side) => ({
      title: t(`Helping ${nameOf(event[side])}`, `Ayudan a ${nameOf(event[side])}`),
      notes: helpers(run, event, side, ctx).map((h) => <><strong>{h.name}</strong> <span class="muted">{h.why.join(', ')}</span></>),
    })),
    { title: t('After the attack', 'Después del ataque'), notes: after },
  ].filter((g) => g.notes.length > 0);
  const teams = { attacker: matchHero(run.match, event.attacker).side, defender: matchHero(run.match, event.defender).side };
  return (
    <>
      <h3 class="forecast-title">{t('Forecast', 'Pronóstico')}</h3>
      <Clash full outcome={preview.outcome} teams={teams} {...lookups} />
      <AreaHits hits={areaHits(run, event)} />
      {savior && <p class="small">{savior}</p>}
      {children}
      {warnings > 0 && <p class="small muted">{t('The engine is missing part of some skill: view the combat information.', 'Alguna skill está incompleta en el motor: mira la información de combate.')}</p>}
      <div class="row forecast-info">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? t('Hide combat information', 'Ocultar información de combate') : t('View combat information', 'Ver información de combate')}
        </button>
      </div>
      {open && groups.map((g) => (
        <Section key={g.title} title={g.title}>
          <ul class="notes small">
            {g.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </Section>
      ))}
      {open && (
        <ResultView
          id="match-forecast"
          title={t('Details', 'Detalle')}
          outcome={preview.outcome}
          noVersus
          teams={teams}
          {...lookups}
        />
      )}
    </>
  );
}
