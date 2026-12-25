/** "Mis héroes", sin DOM: builds sueltas, para usarlas en cualquier equipo o en la calculadora (ver shelf.ts). Se prueba en tests/ui/heroes.test.ts. */
import type { UnitBuild } from '../../engine';
import type { CalcContext } from '../calculator/model';
import { readHero, type HeroContent, type Read } from './readTeam';
import { createShelf, type Stored } from './shelf';
import { t } from '../i18n';

export const heroShelf = createShelf<HeroContent>({
  key: 'feh-pvp-sim:heroes',
  brokenKey: 'feh-pvp-sim:heroes-ilegibles',
  field: 'heroes',
  unnamed: () => t('Unnamed Hero', 'Héroe sin nombre'),
  read: readHero,
  content: ({ build }) => ({ build }),
});

export type SavedHero = Stored<HeroContent>;

/** Un héroe ya comprobado y con nombre: guardado o recibido en un enlace. */
export type NamedHero = Read<HeroContent> & { readonly name: string };

/** El nombre que se propone al guardarlo. */
export const suggestedHeroName = (build: UnitBuild, ctx: CalcContext): string => ctx.game.unitsById.get(build.unitId)!.name;
