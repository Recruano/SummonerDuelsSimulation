/**
 * Sellos Squad Ace. En el juego se llaman con letras (Squad Ace CZ 3), que no dicen qué
 * suben: aquí llevan sus stats al lado. Cada uno tiene dos o tres niveles; la lista enseña
 * el más alto y los demás se eligen aparte (BuildFields).
 */
import type { SkillData, Stats } from '../../engine';
import type { CalcContext, SkillOption } from './model';
import { statGroups } from './statGroups';

interface Named {
  readonly name: string;
  readonly wikiPage: string;
  readonly statModifiers?: Partial<Stats>;
}

const PREFIX = 'Squad Ace ';
const isSquadAce = (s: Pick<Named, 'wikiPage'>): boolean => s.wikiPage.startsWith(PREFIX);

const renamed = <S extends Named>(s: S): S => (isSquadAce(s) ? { ...s, name: `${s.name} (${statGroups(s.statModifiers ?? {}, '+').join(' ')})` } : s);

/** Los datos de la página, con los stats de esos sellos en su nombre. */
export function withSquadAceNames(ctx: CalcContext): CalcContext {
  const skills: readonly SkillData[] = ctx.game.skills.map(renamed);
  return {
    ...ctx,
    game: { ...ctx.game, skills, skillsById: new Map(skills.map((s) => [s.id, s])) },
    catalog: new Map([...ctx.catalog].map(([id, c]) => [id, renamed(c)])),
  };
}

/** Los ids acaban en su nivel: squad-ace-cz-3. */
const levelOf = (id: string): number => Number(id.slice(id.lastIndexOf('-') + 1));

/** Los niveles de ese sello, del más alto al más bajo; vacío si no es un Squad Ace. */
export function squadAceLevels(id: string | null, ctx: CalcContext): { readonly id: string; readonly level: number }[] {
  const seal = id === null ? undefined : ctx.game.skillsById.get(id);
  if (!seal || !isSquadAce(seal)) return [];
  return ctx.game.skills
    .filter((s) => s.wikiPage === seal.wikiPage)
    .map((s) => ({ id: s.id, level: levelOf(s.id) }))
    .sort((a, b) => b.level - a.level);
}

/** La lista de sellos con solo el nivel más alto de cada uno. Se encuentra también por sus otros niveles (CZ 2) y por las iniciales de sus stats (HSD). */
export function topSquadAces(options: readonly SkillOption[], ctx: CalcContext): (SkillOption & { readonly keywords?: string })[] {
  const top = new Map<string, number>();
  const pageOf = (o: SkillOption) => ctx.game.skillsById.get(o.id)?.wikiPage ?? '';
  for (const o of options) {
    const page = pageOf(o);
    if (page.startsWith(PREFIX)) top.set(page, Math.max(top.get(page) ?? 0, levelOf(o.id)));
  }
  return options.flatMap((o) => {
    const highest = top.get(pageOf(o));
    if (highest === undefined) return [o];
    if (levelOf(o.id) !== highest) return [];
    const stats = ctx.game.skillsById.get(o.id)?.statModifiers ?? {};
    const initials = (['hp', 'atk', 'spd', 'def', 'res'] as const).filter((stat) => stats[stat]).map((stat) => stat[0]);
    return [{ ...o, keywords: [initials.join(''), ...Array.from({ length: highest }, (_, i) => i + 1)].join(' ') }];
  });
}
