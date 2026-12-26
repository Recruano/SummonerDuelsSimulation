/** La casilla que quita o pone lo que hace cada skill en el editor de builds: en la calculadora y en los equipos. */
import { setting } from '../setting';
import { t } from '../i18n';

export const descriptionsHidden = setting('feh-pvp-sim:descripciones-ocultas', false);

export function HideDescriptions() {
  const hidden = descriptionsHidden.use();
  return (
    <label class="check hide-descriptions">
      <input type="checkbox" checked={hidden} onChange={() => descriptionsHidden.set(!hidden)} />
      {t('Hide skill description', 'Ocultar la descripción de las skills')}
    </label>
  );
}
