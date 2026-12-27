/** Un héroe que te mandan: guardarlo en "Mis héroes" y ver su build. */
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { CALC_ROLES, ROLE_NAME, type CalcContext, type CalcRole } from '../calculator/model';
import { HeroSummary } from './HeroSummary';
import { Lost } from './Lost';
import { heroShelf, type NamedHero } from './savedHeroes';
import { SAVE_ERROR, type SavedHeroes } from './useShelf';
import { t } from '../i18n';

interface Props {
  readonly hero: NamedHero;
  readonly ctx: CalcContext;
  readonly library: SavedHeroes;
  /** Los botones de ponerlo en algún sitio. */
  readonly children: ComponentChildren;
}

export function SharedHero({ hero, ctx, library, children }: Props) {
  const [problem, setProblem] = useState<string | null>(null);
  const same = heroShelf.findSame(library.items, hero);
  const save = () => {
    const outcome = library.change((entries) => heroShelf.add(entries, hero.name, hero, ctx));
    setProblem(outcome.ok ? null : SAVE_ERROR[outcome.error]);
  };
  return (
    <section class="card" aria-labelledby="shared-hero">
      <h3 id="shared-hero">{hero.name}</h3>
      <div class="row">
        {same ? (
          <span role="status">{t(`It is in “My Heroes”, as “${same.name}”.`, `Está en «Mis héroes», como «${same.name}».`)}</span>
        ) : (
          <button type="button" onClick={save}>
            {t('Save to “My Heroes”', 'Guardar en «Mis héroes»')}
          </button>
        )}
      </div>
      {children}
      {problem && (
        <p class="error" role="alert">
          {problem}
        </p>
      )}
      {hero.lost.length > 0 && <Lost title={t('These parts are no longer valid and were removed:', 'Se ha quitado lo que ya no vale:')} items={hero.lost} />}
      <div class="shared-hero">
        <HeroSummary build={hero.build} ctx={ctx} />
      </div>
    </section>
  );
}

/** Ponerlo en un lado de la calculadora. */
export const SideButtons = ({ onPick }: { readonly onPick: (role: CalcRole) => void }) => (
  <>
    {CALC_ROLES.map((role) => (
      <button key={role} type="button" class="secondary" onClick={() => onPick(role)}>
        {t(`Use as ${ROLE_NAME[role].toLowerCase()}`, `Poner en ${ROLE_NAME[role].toLowerCase()}`)}
      </button>
    ))}
  </>
);
