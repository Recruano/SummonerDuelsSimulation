/** Fila de cuatro campos numéricos: Atk, Spd, Def y Res (bonus, penalizaciones, Great Talent…). */
import type { CombatStatKey } from '../../engine';
import { NumberField } from './NumberField';

const FIELDS: readonly (readonly [CombatStatKey, string])[] = [
  ['atk', 'Atk'],
  ['spd', 'Spd'],
  ['def', 'Def'],
  ['res', 'Res'],
];

export type StatValues = Readonly<Partial<Record<CombatStatKey, number>>>;

interface Props {
  readonly id: string;
  readonly label: string;
  readonly values: StatValues;
  /** Recibe los valores sin los que quedan en 0. */
  readonly onChange: (values: StatValues) => void;
  readonly placeholder?: string;
  readonly max?: number;
}

export function StatRow({ id, label, values, onChange, placeholder = '0', max = 99 }: Props) {
  return (
    <div class="row" role="group" aria-label={label}>
      <span class="row-label">{label}</span>
      {FIELDS.map(([k, name]) => (
        <NumberField
          key={k}
          id={`${id}-${k}`}
          label={name}
          value={values[k] || null}
          min={0}
          max={max}
          placeholder={placeholder}
          onChange={(v) => {
            const { [k]: _old, ...rest } = values;
            onChange(v ? { ...rest, [k]: v } : rest);
          }}
        />
      ))}
    </div>
  );
}
