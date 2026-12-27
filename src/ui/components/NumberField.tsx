/** Campo numérico con etiqueta. Vacío = null ("no se sabe" o "el valor por defecto"). */
import { t } from '../i18n';

export interface NumberFieldProps {
  readonly id: string;
  readonly label: string;
  readonly value: number | null;
  readonly min: number;
  readonly max?: number;
  readonly placeholder?: string;
  readonly title?: string;
  /** El `placeholder` lo puso el inicio del turno: cuenta mientras no se escriba otro. */
  readonly auto?: boolean;
  readonly onChange: (value: number | null) => void;
}

export function NumberField({ id, label, value, min, max, placeholder, title, auto = false, onChange }: NumberFieldProps) {
  return (
    <label class="field" for={id} title={auto ? t('From the start of the turn. Write a number to change it.', 'Del inicio del turno. Escribe un número para cambiarlo.') : title}>
      <span>{label}</span>
      <input
        id={id}
        type="number"
        class={auto ? 'auto' : undefined}
        inputMode="numeric"
        min={min}
        max={max}
        placeholder={placeholder}
        value={value ?? ''}
        onInput={(e) => {
          const raw = (e.target as HTMLInputElement).value;
          if (raw === '') return onChange(null);
          const n = Math.trunc(Number(raw));
          if (Number.isFinite(n)) onChange(Math.max(min, max === undefined ? n : Math.min(max, n)));
        }}
      />
    </label>
  );
}
