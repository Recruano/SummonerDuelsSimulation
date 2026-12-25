/** Pide el nombre de un equipo o de un héroe: Enter lo guarda y Escape lo deja. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { MAX_NAME_LENGTH } from './shelf';
import { t } from '../i18n';

interface Props {
  readonly id: string;
  readonly label: string;
  readonly initial: string;
  readonly onSave: (name: string) => void;
  readonly onCancel: () => void;
}

export function NameForm({ id, label, initial, onSave, onCancel }: Props) {
  const [name, setName] = useState(initial);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.select(), []);
  return (
    <form
      class="row name-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(name);
      }}
      onKeyDown={(e) => e.key === 'Escape' && onCancel()}
    >
      <label class="field wide" for={id}>
        <span>{label}</span>
        <input id={id} ref={input} type="text" autocomplete="off" maxLength={MAX_NAME_LENGTH} value={name} onInput={(e) => setName(e.currentTarget.value)} />
      </label>
      <button type="submit" disabled={name.trim() === ''}>
        {t('Save', 'Guardar')}
      </button>
      <button type="button" class="secondary" onClick={onCancel}>
        {t('Cancel', 'Cancelar')}
      </button>
    </form>
  );
}
