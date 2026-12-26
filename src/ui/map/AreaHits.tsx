/** A quién más alcanza un Special de área: uno por fila, con su daño y los HP que le quedan. */
import type { AreaHit } from './matchModel';
import { t } from '../i18n';

export function AreaHits({ hits }: { readonly hits: readonly AreaHit[] }) {
  if (hits.length === 0) return null;
  return (
    <table class="area-hits">
      <thead>
        <tr>
          <th scope="col">{t('Area Special also hits', 'El Special de área también alcanza a')}</th>
          <th scope="col">{t('Damage', 'Daño')}</th>
          <th scope="col">{t('HP left', 'HP que le quedan')}</th>
        </tr>
      </thead>
      <tbody>
        {hits.map(({ name, side, damage, hp }) => (
          <tr key={`${side}-${name}`} class={side}>
            <th scope="row">{name}</th>
            <td>{damage}</td>
            <td>
              <strong>{hp}</strong>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
