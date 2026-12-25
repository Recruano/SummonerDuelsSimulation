/** Lo que se quitó de un equipo o de un héroe al leerlo. */
import { t } from '../i18n';

export function Lost({ title, items }: { readonly title: string; readonly items: readonly string[] }) {
  return (
    <div class="warnings">
      {title}
      <ul>
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

/** Lo mismo, para el final de una frase. */
export const withoutLost = (lost: readonly string[]): string => (lost.length > 0 ? t(`, without what is no longer valid: ${lost.join('; ')}`, `, sin lo que ya no vale: ${lost.join('; ')}`) : '');
