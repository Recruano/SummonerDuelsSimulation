/** El orden de los ataques: primero, quién ataca y cuándo; debajo, por qué, con las dos unidades alineadas. */
import { Named, tone, type Teams } from './Clash';
import { SIDES, type AttackStep, type OrderCell, type OrderRow, type Reason, type Side } from './explain';
import { t } from '../i18n';

function Step({ step, n, name, color }: { readonly step: AttackStep; readonly n: number; readonly name: string; readonly color: string }) {
  const { label, hits, landed } = step;
  const twice = hits > 1 ? ` ×${hits}` : '';
  const partly = landed > 0 && landed < hits ? t(` (only ${landed} lands)`, ` (solo llega ${landed})`) : '';
  return (
    <li class={`${color}${landed === 0 ? ' missed' : ''}`}>
      <span class="turn">{n}</span>
      <span>
        <strong>{name}</strong>
        <small>
          {label}
          {twice}
          {partly}
        </small>
      </span>
    </li>
  );
}

function Why({ reason: { text, cancelledBy } }: { readonly reason: Reason }) {
  if (cancelledBy === undefined) return <p><Named text={text} /></p>;
  return (
    <p>
      <s><Named text={text} /></s>
      <span class="cancel">↳ {t('Cancelled by', 'Lo anula')} <Named text={cancelledBy} /></span>
    </p>
  );
}

function Cell({ cell, color }: { readonly cell: OrderCell | null; readonly color: string }) {
  if (!cell) return <td class={`${color} empty`}>—</td>;
  return (
    <td class={color}>
      <strong class={`answer ${cell.tone}`}>{cell.value}</strong>
      {cell.why.map((reason, i) => (
        <Why key={i} reason={reason} />
      ))}
    </td>
  );
}

interface Props {
  readonly steps: readonly AttackStep[];
  readonly rows: readonly OrderRow[];
  /** Quién cayó antes de que pasara todo. */
  readonly fallen: Side | null;
  readonly names: Readonly<Record<Side, string>>;
  readonly teams: Teams | undefined;
}

export function AttackOrder({ steps, rows, fallen, names, teams }: Props) {
  return (
    <div class="attack-order">
      <ol class="attack-steps">
        {steps.map((step, i) => (
          <Step key={i} step={step} n={i + 1} name={names[step.side]} color={tone(step.side, teams)} />
        ))}
      </ol>
      {fallen && <p class="muted small">{t(`${names[fallen]} falls: the crossed-out attacks do not happen.`, `${names[fallen]} cae: los ataques tachados no llegan a pasar.`)}</p>}
      <table>
        <thead>
          <tr>
            <td />
            {SIDES.map((side) => (
              <th key={side} scope="col" class={tone(side, teams)}>{names[side]}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, label, hint, cells }) => (
            <tr key={key}>
              <th scope="row" title={hint}>{label}</th>
              {SIDES.map((side) => (
                <Cell key={side} cell={cells[side]} color={tone(side, teams)} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
