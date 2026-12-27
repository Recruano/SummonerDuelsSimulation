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
  /** Recibe los valores sin los que quedan en 0 (con `auto`, un 0 escrito también cuenta). */
  readonly onChange: (values: StatValues) => void;
  readonly placeholder?: string;
  readonly max?: number;
  /** Los que pone el inicio del turno: se ven en las casillas vacías, y lo escrito manda sobre ellos. */
  readonly auto?: StatValues;
}

export function StatRow({ id, label, values, onChange, placeholder = '0', max = 99, auto }: Props) {
  return (
    <div class="row" role="group" aria-label={label}>
      <span class="row-label">{label}</span>
      {FIELDS.map(([k, name]) => (
        <NumberField
          key={k}
          id={`${id}-${k}`}
          label={name}
          value={(auto ? values[k] : values[k] || null) ?? null}
          min={0}
          max={max}
          placeholder={auto?.[k] ? `${auto[k]}` : placeholder}
          auto={Boolean(auto?.[k])}
          onChange={(v) => {
            const { [k]: _old, ...rest } = values;
            onChange(v || (auto && v === 0) ? { ...rest, [k]: v } : rest);
          }}
        />
      ))}
    </div>
  );
}
