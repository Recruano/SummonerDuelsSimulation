/** "Mis héroes": las builds sueltas guardadas, para ponerlas en un equipo o en la calculadora. */
import type { CalcContext } from '../calculator/model';
import { HeroSummary } from './HeroSummary';
import type { HeroPlace } from './HeroTools';
import { SavedList } from './SavedList';
import { heroShelf } from './savedHeroes';
import type { SavedHeroes } from './useShelf';
import { t } from '../i18n';

/** Un sitio donde se puede poner un héroe. */
export interface HeroTarget extends HeroPlace {
  /** "Poner en…" */
  readonly name: string;
  /** Color del botón: el de su equipo. */
  readonly tone?: string;
}

interface Props {
  readonly ctx: CalcContext;
  readonly library: SavedHeroes;
  readonly targets: readonly HeroTarget[];
}

export function SavedHeroesCard({ ctx, library, targets }: Props) {
  const changed = targets.find((t) => t.undo);
  return (
    <SavedList
      id="saved-heroes"
      title={t('My Heroes', 'Mis héroes')}
      empty={t('There are none yet. Use “Save Hero” while editing any of them and it will appear here, to use in another team or in the calculator.', 'Aún no hay ninguno. Con «Guardar héroe», al editar cualquiera, aparecerá aquí para usarlo en otro equipo o en la calculadora.')}
      nameLabel={t('Hero name', 'Nombre del héroe')}
      library={library}
      shelf={heroShelf}
      body={(hero) => (
        <div class="saved-hero">
          <HeroSummary build={hero.build} ctx={ctx} compact />
        </div>
      )}
      targets={(hero) =>
        targets.map(({ name, tone = '', onPut }) => (
          <button key={name} type="button" class={`secondary to-side ${tone}`} onClick={() => onPut(hero)}>
            {t(`Use as ${name}`, `Poner en ${name}`)}
          </button>
        ))
      }
      share={({ name, build }) => ({ kind: 'hero', hero: { name, build } })}
      undo={changed?.undo ? { text: changed.undo.text, onUndo: changed.onUndo } : null}
    />
  );
}
