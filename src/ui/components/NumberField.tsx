/** Campo numérico con etiqueta. Vacío = null ("no se sabe" o "el valor por defecto"). */
export interface NumberFieldProps {
  readonly id: string;
  readonly label: string;
  readonly value: number | null;
  readonly min: number;
  readonly max?: number;
  readonly placeholder?: string;
  readonly title?: string;
  readonly onChange: (value: number | null) => void;
}

export function NumberField({ id, label, value, min, max, placeholder, title, onChange }: NumberFieldProps) {
  return (
    <label class="field" for={id} title={title}>
      <span>{label}</span>
      <input
        id={id}
        type="number"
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
