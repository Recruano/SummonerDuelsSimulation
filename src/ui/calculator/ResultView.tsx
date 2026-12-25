/**
 * Resultado del combate por secciones: orden de los ataques, stats, Specials, cada golpe y lo
 * de después, con el origen de cada número. Las cuentas y sus textos salen de explain.ts.
 */
import type { ComponentChildren } from 'preact';
import type { AfterCombatGroup, AfterCombatMove, GroupEffect, StatValues, TeamSide } from '../../engine';
import { UnitToken } from '../components/UnitToken';
import { COMBAT_STAT_KEYS, type CalcOutcome } from './model';
import { STAT_LABEL } from './BuildFields';
import { explain, hasName, mark, nameParts, otherSide, SIDES, signed, type Fact, type Hit, type Lookups, type Outcome, type Row, type Side, type StatRow } from './explain';
import { t } from '../i18n';

/** De qué equipo es cada uno, para darle su color. En la calculadora no hay equipos. */
export type Teams = Readonly<Record<Side, TeamSide>>;
const tone = (side: Side, teams: Teams | undefined): string => (teams?.[side] ?? (side === 'attacker' ? 'blue' : 'red'));

/** Las dos unidades, una al lado de la otra: HP, golpes y Special. */
export function Versus({ outcome, teams }: { readonly outcome: Outcome; readonly teams?: Teams | undefined }) {
  const { result } = outcome;
  return (
    <div class="versus">
      {SIDES.map((side) => {
        const { unit } = outcome[side];
        const r = result[side];
        const hits = result.combat.strikes.filter((s) => s.side === side).map((s) => s.damage);
        return (
          <div key={side} class={`fighter ${tone(side, teams)}`}>
            <p class="role">{side === 'attacker' ? t('Attacker', 'Atacante') : t('Defender', 'Defensor')}</p>
            <UnitToken unit={unit} maxHp={r.maxHp} hp={r.hpFinal} hpBefore={r.hpStart} size={72} />
            <h3>{unit.name}</h3>
            <p class="muted small">{unit.title}</p>
            <dl>
              <div>
                <dt>HP</dt>
                <dd>
                  {r.hpStart} → <strong>{r.hpFinal}</strong>
                  {r.hpFinal === 0 && <span class="ko"> KO</span>}
                </dd>
              </div>
              <div>
                <dt>{t('Hits', 'Golpes')}</dt>
                <dd>{hits.length > 0 ? <strong>{hits.join(' + ')}</strong> : <span class="muted">{t('no attack', 'no ataca')}</span>}</dd>
              </div>
              <div>
                <dt>Special</dt>
                <dd>{r.specialCountStart === null ? '—' : `${r.specialCountStart} → ${r.specialCountEnd}`}</dd>
              </div>
            </dl>
          </div>
        );
      })}
    </div>
  );
}

/** Una sección con su título, que se puede plegar. */
export function Section({ title, children }: { readonly title: string; readonly children: ComponentChildren }) {
  return (
    <details class="section" open>
      <summary>
        <h3>{title}</h3>
      </summary>
      {children}
    </details>
  );
}

/** Un texto con los nombres de skills y estados en blanco y lo demás en gris. Sin nombres, tal cual. */
function Named({ text }: { readonly text: string }) {
  if (!hasName(text)) return <>{text}</>;
  return <span class="named">{nameParts(text).map((p, i) => (p.name ? <b key={i}>{p.text}</b> : p.text))}</span>;
}

function FactList({ facts }: { readonly facts: readonly Fact[] }) {
  return (
    <dl class="fact-list">
      {facts.map((f, i) => (
        <div key={i}>
          {/* Sin valor, solo dice de qué son los nombres de debajo. */}
          <dt class={!f.value && f.why.some(hasName) ? 'muted' : undefined}>
            <Named text={f.label} />
          </dt>
          {f.value && <dd>{f.value}</dd>}
          {f.why.map((w, j) => (
            <dd key={j} class="why">
              <Named text={w} />
            </dd>
          ))}
        </div>
      ))}
    </dl>
  );
}

/** Lo mismo de las dos unidades, en dos columnas. Sin nada que decir de ninguna, no sale. */
function Pair({ title, names, teams, of }: { readonly title: string; readonly names: Readonly<Record<Side, string>>; readonly teams: Teams | undefined; readonly of: (side: Side) => readonly Fact[] }) {
  const facts = { attacker: of('attacker'), defender: of('defender') };
  if (facts.attacker.length + facts.defender.length === 0) return null;
  return (
    <Section title={title}>
      <div class="pair">
        {SIDES.map((side) => (
          <div key={side} class={`half ${tone(side, teams)}`}>
            <h4>{names[side]}</h4>
            {facts[side].length > 0 ? <FactList facts={facts[side]} /> : <p class="muted small">{t('Nothing', 'Nada')}</p>}
          </div>
        ))}
      </div>
    </Section>
  );
}

function StatsTable({ name, rows, tone: color }: { readonly name: string; readonly rows: readonly StatRow[]; readonly tone: string }) {
  return (
    <table class={`origin-stats ${color}`}>
      <thead>
        <tr>
          <th scope="col">{name}</th>
          {COMBAT_STAT_KEYS.map((k) => (
            <th key={k} scope="col">{STAT_LABEL[k]}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i} class={row.kind}>
            <th scope="row">
              <Named text={row.label} />
            </th>
            {row.values.map((v, j) => (
              <td key={j} class={v.startsWith('+') ? 'up' : v.startsWith('−') ? 'down' : undefined}>{v}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Una cuenta, línea a línea: la skill o el bonus que lo da y, debajo, qué hace. */
function Sum({ rows, label }: { readonly rows: readonly Row[]; readonly label: string }) {
  return (
    <table class="sum" aria-label={label}>
      <tbody>
        {rows.map((row, i) => {
          const [first, second] = row.by && row.kind !== 'stat' ? [row.by, row.label] : [row.label, row.by];
          return (
            <tr key={i} class={row.kind}>
              <th scope="row">
                <Named text={first} />
                {second && (
                  <small>
                    <Named text={second} />
                  </small>
                )}
              </th>
              <td>{row.value}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Un golpe, sea de quien sea: plegado, quién ataca y cuánto daño hace; abierto, la cuenta entera. */
function HitCard({ hit, n, color }: { readonly hit: Hit; readonly n: number; readonly color: string }) {
  const damage = t(`${hit.damage} damage`, `${hit.damage} de daño`);
  return (
    <li class={`hit ${color}`}>
      <details open>
        <summary>
          <h4>
            <span>
              {n}. {hit.title}
            </span>
            <strong>{damage}</strong>
          </h4>
        </summary>
        {hit.tags.length > 0 && (
          <p class="tags">
            {hit.tags.map((tag, i) => (
              <span key={i}>
                <Named text={tag} />
              </span>
            ))}
          </p>
        )}
        <Sum rows={hit.rows} label={`${n}. ${hit.title}: ${damage}`} />
        <FactList facts={hit.changes} />
      </details>
    </li>
  );
}

const statText = (values: StatValues, sign: '+' | '−'): string =>
  COMBAT_STAT_KEYS.flatMap((k) => (values[k] ? [`${STAT_LABEL[k]} ${sign}${values[k]}`] : [])).join(', ');

const MOVE_TEXT: Readonly<Record<AfterCombatMove, (unit: string, foe: string) => string>> = {
  retreat: (unit) => t(`${unit} moves back 1 space`, `${unit} retrocede 1 casilla`),
  'drag-back': (unit, foe) => t(`${unit} moves back 1 space and drags ${foe} along`, `${unit} retrocede 1 casilla y arrastra a ${foe}`),
  swap: (unit, foe) => t(`${unit} and ${foe} swap places`, `${unit} y ${foe} se cambian de sitio`),
  push: (unit, foe) => t(`${unit} pushes ${foe} 1 space away`, `${unit} empuja 1 casilla a ${foe}`),
  'swap-partner': (unit) => t(`${unit} and its support partner swap places`, `${unit} y su pareja de apoyo se cambian de sitio`),
};

/** A quién llega, sin decir quién es: eso solo lo sabe el mapa. */
function groupText(g: AfterCombatGroup, unit: string, foe: string): string {
  const who = g.who === 'allies' ? t(`Allies of ${unit}`, `Aliados de ${unit}`) : t(`Foes of ${unit}`, `Rivales de ${unit}`);
  if (g.specialArea) return t(`${who} in the area of its Special`, `${who} en la zona de su Special`);
  if (g.owner) return t(`The ally of ${unit} that grants it that effect`, `El aliado de ${unit} que le da ese efecto`);
  if (g.within === undefined) return who;
  return t(`${who} within ${g.within} ${g.within === 1 ? 'space' : 'spaces'} of ${g.around === 'unit' ? unit : foe}`, `${who} a ${g.within} ${g.within === 1 ? 'casilla' : 'casillas'} o menos de ${g.around === 'unit' ? unit : foe}`);
}

function groupChange(e: GroupEffect, statusName: (id: string) => string): string {
  switch (e.type) {
    case 'damage':
      return `−${e.amount} HP`;
    case 'heal':
      return `+${e.amount} HP`;
    case 'inflict-status':
      return mark(statusName(e.status));
    case 'remove-status':
      return t(`lose ${mark(statusName(e.status))}`, `pierden ${mark(statusName(e.status))}`);
    case 'special-count':
      return t(`Special cooldown count ${signed(e.change)}`, `contador de Special ${signed(e.change)}`);
    case 'stat-bonus':
      return statText(e.stats, '+');
    case 'stat-penalty':
      return statText(e.stats, '−');
  }
}

interface ResultProps extends Lookups {
  readonly outcome: CalcOutcome;
  readonly title?: string;
  /** Id de su título: distinto si hay más de uno en la página. */
  readonly id?: string;
  readonly teams?: Teams;
  /** Las dos unidades ya se enseñan justo encima. */
  readonly noVersus?: boolean;
}

export function ResultView({ outcome, statusName = (id) => id, skillName, unitName, title = t('Result', 'Resultado'), id = 'result-title', teams, noVersus = false }: ResultProps) {
  if (!outcome.ok) {
    return (
      <section class="card result" aria-labelledby={id}>
        <h2 id={id}>{title}</h2>
        <p class="error" role="alert">{t(`It cannot be simulated: ${outcome.error}`, `No se puede simular: ${outcome.error}`)}</p>
      </section>
    );
  }
  const { result, attacker, defender } = outcome;
  const e = explain(outcome, { statusName, ...(skillName && { skillName }), ...(unitName && { unitName }) });
  const { names } = e;
  const warnings = [
    ...attacker.warnings.map((w) => t(`Attacker: ${w}`, `Atacante: ${w}`)),
    ...defender.warnings.map((w) => t(`Defender: ${w}`, `Defensor: ${w}`)),
  ];
  // Lo que no es de los dos que combaten: en la calculadora no se sabe a quién llega.
  const around = new Map<string, string[]>();
  for (const { from, effect } of result.groupEffects) {
    const who = groupText(effect.target, names[from], names[otherSide(from)]);
    around.set(who, [...(around.get(who) ?? []), groupChange(effect, statusName)]);
  }
  const moves = result.moves.map(({ from, move }) => MOVE_TEXT[move](names[from], names[otherSide(from)]));
  const area = e.areaRows();
  const pair = { names, teams };

  return (
    <section class="card result" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>

      {warnings.length > 0 && (
        <div class="warnings" role="note">
          <strong>{t('The result may not match the game:', 'El resultado puede no coincidir con el juego:')}</strong>
          <ul>
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {!noVersus && <Versus outcome={outcome} teams={teams} />}

      <Pair title={t('Attack order', 'Orden de los ataques')} {...pair} of={e.orderOf} />

      <Section title="Stats">
        <div class="origin-tables">
          {SIDES.map((side) => (
            <StatsTable key={side} name={names[side]} rows={e.statsOf(side)} tone={tone(side, teams)} />
          ))}
        </div>
      </Section>

      <Pair title="Special" {...pair} of={e.specialOf} />

      {area.length > 0 && (
        <Section title={t('Before combat: area-of-effect Special', 'Antes del combate: Special de área')}>
          <Sum rows={area} label={t('Area-of-effect Special', 'Special de área')} />
        </Section>
      )}

      <Pair title={t('At the start of combat', 'Al empezar el combate')} {...pair} of={e.beginsOf} />

      <Section title={t('Hit by hit', 'Golpe a golpe')}>
        <ol class="hits">
          {e.hits().map((hit, i) => (
            <HitCard key={i} hit={hit} n={i + 1} color={tone(hit.side, teams)} />
          ))}
        </ol>
      </Section>

      <Pair title={t('After combat', 'Después del combate')} {...pair} of={e.afterOf} />

      {around.size + moves.length > 0 && (
        <Section title={t('After combat: on the map', 'Después del combate: en el mapa')}>
          <FactList
            facts={[
              ...[...around].map(([label, what]) => ({ label, value: '', why: what })),
              ...moves.map((label) => ({ label, value: '', why: [t('If there is room', 'Si hay sitio')] })),
            ]}
          />
        </Section>
      )}

      <Pair title={t('Active in this combat', 'Activo en este combate')} {...pair} of={e.activeOf} />
    </section>
  );
}
