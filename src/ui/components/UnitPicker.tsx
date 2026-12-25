/** Buscador de unidades para un hueco que todavía no tiene a nadie. */
import { SearchSelect, type SearchOption } from './SearchSelect';
import { t } from '../i18n';

interface Props {
  readonly id: string;
  readonly options: readonly SearchOption[];
  readonly onPick: (unitId: string) => void;
}

export function UnitPicker({ id, options, onPick }: Props) {
  return (
    <label class="field wide" for={id}>
      <span>{t('Unit', 'Unidad')}</span>
      <SearchSelect id={id} options={options} value={null} placeholder={t('Type its name…', 'Escribe su nombre…')} onChange={(unitId) => unitId && onPick(unitId)} />
    </label>
  );
}
