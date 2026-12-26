/** La fila «Sequence»: cada daño y cada curación, en orden y con el color de quien los hace. */
import { SequenceIcon } from '../components/icons';
import { type Lookups, type Outcome, type Side } from './explain';
import { sequenceTexts } from './sequenceSteps';
import { t } from '../i18n';

interface Props {
  readonly outcome: Outcome;
  readonly lookups: Lookups;
  readonly colorOf: (side: Side) => string;
}

export function Sequence({ outcome, lookups, colorOf }: Props) {
  return (
    <ol class="sequence" aria-label={t('Sequence', 'Secuencia')}>
      {sequenceTexts(outcome, lookups).map(({ step, text }, i) => (
        <li key={i} class={colorOf(step.side)} title={text} aria-label={text}>
          <span class="step">
            {step.icon && <SequenceIcon kind={step.icon} />}
            <strong>{step.damage ?? '–'}</strong>
          </span>
          {step.heal > 0 && <span class="healed">({step.heal})</span>}
        </li>
      ))}
    </ol>
  );
}
